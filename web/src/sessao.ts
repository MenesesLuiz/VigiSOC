/** Sign-in on the Cognito page: authorization code with PKCE, as a public client. */
const { COGNITO_LOGIN_URL: LOGIN, COGNITO_CLIENT_ID: CLIENTE } = import.meta.env as Record<
  string,
  string
>;
const volta = () => `${location.origin}/`;

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
const aleatorio = () => base64url(crypto.getRandomValues(new Uint8Array(32)));

export async function desafio(verifier: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64url(new Uint8Array(hash));
}

export async function irParaLogin(): Promise<void> {
  const verifier = aleatorio();
  const state = aleatorio();
  sessionStorage.setItem('login', JSON.stringify({ verifier, state }));
  location.assign(
    `${LOGIN ?? ''}/oauth2/authorize?${new URLSearchParams({
      response_type: 'code',
      client_id: CLIENTE ?? '',
      redirect_uri: volta(),
      scope: 'openid email vigisoc/triagem',
      state,
      lang: 'pt-BR',
      code_challenge_method: 'S256',
      code_challenge: await desafio(verifier),
    }).toString()}`,
  );
}

/**
 * Finishes the sign-in when Cognito sends the user back. Returns the access token, which lives only
 * in this page's memory: closing or reloading the page drops it.
 */
export async function concluirLogin(): Promise<string | null> {
  const params = new URLSearchParams(location.search);
  const guardado = sessionStorage.getItem('login');
  sessionStorage.removeItem('login');
  if (!params.has('state')) return null;
  history.replaceState(null, '', '/'); // the code must not stay in the address bar
  const { verifier, state } = JSON.parse(guardado ?? '{}') as Record<string, string | undefined>;
  const code = params.get('code');
  if (!code || !verifier || params.get('state') !== state) {
    throw new Error('O login não foi concluído. Tente entrar de novo.');
  }
  const res = await fetch(`${LOGIN ?? ''}/oauth2/token`, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: CLIENTE ?? '',
      redirect_uri: volta(),
      code,
      code_verifier: verifier,
    }),
  });
  if (!res.ok) throw new Error('O login não foi concluído. Tente entrar de novo.');
  return ((await res.json()) as { access_token: string }).access_token;
}

export function sair(): void {
  location.assign(
    `${LOGIN ?? ''}/logout?${new URLSearchParams({ client_id: CLIENTE ?? '', logout_uri: volta() }).toString()}`,
  );
}
