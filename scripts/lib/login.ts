import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { env } from './config.js';

const VOLTA = 'http://localhost:8976/';

/**
 * Signs in on the Cognito page (authorization code with PKCE) and returns the access token.
 * The password is typed in the browser, and the token stays in memory: nothing is saved.
 */
export async function entrar(): Promise<string> {
  const verifier = randomBytes(32).toString('base64url');
  const state = randomBytes(16).toString('base64url');
  const url = new URL('/oauth2/authorize', env('COGNITO_LOGIN_URL'));
  url.search = new URLSearchParams({
    response_type: 'code',
    client_id: env('COGNITO_CLIENT_ID'),
    redirect_uri: VOLTA,
    scope: 'openid email vigisoc/triagem',
    state,
    code_challenge_method: 'S256',
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
  }).toString();

  const code = await new Promise<string>((resolve, reject) => {
    const server = createServer((req, res) => {
      const volta = new URL(req.url ?? '/', VOLTA).searchParams;
      if (!volta.has('state')) return void res.writeHead(404).end();
      const recebido = volta.get('state') === state ? volta.get('code') : null;
      res.setHeader('content-type', 'text/plain; charset=utf-8');
      res.end(recebido ? 'Login feito. Pode voltar ao terminal.' : 'Login recusado.');
      server.close();
      server.closeAllConnections();
      if (recebido) resolve(recebido);
      else
        reject(new Error(`login recusado: ${volta.get('error_description') ?? 'state inválido'}`));
    }).listen(8976, 'localhost');
    server.on('error', reject);
    console.log(`Entre no navegador. Se ele não abrir, use este endereço:\n${url.href}\n`);
    const [cmd, args] =
      process.platform === 'win32'
        ? ['rundll32', ['url.dll,FileProtocolHandler', url.href]]
        : [process.platform === 'darwin' ? 'open' : 'xdg-open', [url.href]];
    spawn(cmd, args, { stdio: 'ignore' }).on('error', () => undefined);
  });

  const res = await fetch(new URL('/oauth2/token', env('COGNITO_LOGIN_URL')), {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: env('COGNITO_CLIENT_ID'),
      redirect_uri: VOLTA,
      code,
      code_verifier: verifier,
    }),
  });
  if (!res.ok) throw new Error(`troca do código falhou: HTTP ${String(res.status)}`);
  return ((await res.json()) as { access_token: string }).access_token;
}
