import { Hono, type Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { Alerta, OpcoesDaTarefa, Recibo } from './agente.js';
import { usdc, type Extrato } from './extrato.js';

/** Ceilings for what the config route accepts: a typo must not turn into a large budget. */
const TETO_MAXIMO = 1_000_000n; // 1 test USDC
const TEMPO_MAXIMO_S = 25; // the HTTP API gives up at 30 s

/** Claims of the access token, already verified by the API Gateway JWT authorizer. */
type Claims = Record<string, unknown> | undefined;
export type LerClaims = (c: Context) => Claims;

/** Task routes. This app runs with the payment role: it spends, and it cannot change the caps. */
export function apiTarefas(deps: {
  triar: (alerta: Alerta, opcoes: OpcoesDaTarefa) => Promise<Recibo>;
  extrato: Pick<Extrato, 'lerTarefa'>;
  claims: LerClaims;
}): Hono {
  const app = new Hono();
  app.post('/tarefas', async (c) => {
    const solicitante = usuario(deps.claims(c));
    const pedido = await corpo(c);
    const opcoes = { solicitante, semCache: pedido.semCache === true };
    return c.json(await deps.triar(lerAlerta(pedido), opcoes), 201);
  });
  app.get('/tarefas/:id', async (c) => {
    usuario(deps.claims(c));
    const tarefa = await deps.extrato.lerTarefa(c.req.param('id'));
    return tarefa ? c.json(tarefa) : c.json({ erro: 'tarefa não encontrada' }, 404);
  });
  return comErros(app);
}

/** Advanced options. This app runs with a role that writes the caps and has no access to the wallet. */
export function apiConfig(deps: {
  extrato: Pick<Extrato, 'lerTeto' | 'lerTetoTempo' | 'definirTeto' | 'definirTetoTempo'>;
  claims: LerClaims;
}): Hono {
  const { extrato } = deps;
  const atual = async () => {
    const [teto, ms] = await Promise.all([extrato.lerTeto(), extrato.lerTetoTempo()]);
    return { tetoUsdc: Number(teto) / 1_000_000, tempoS: ms / 1000 };
  };
  const app = new Hono();
  app.get('/config', async (c) => {
    usuario(deps.claims(c));
    return c.json(await atual());
  });
  app.put('/config', async (c) => {
    const quem = usuario(deps.claims(c));
    const { tetoUsdc, tempoS } = await corpo(c);
    const teto = typeof tetoUsdc === 'number' ? Math.round(tetoUsdc * 1_000_000) : NaN;
    if (!(teto >= 0 && BigInt(teto) <= TETO_MAXIMO)) {
      throw invalido(`tetoUsdc deve ficar entre 0 e ${usdc(TETO_MAXIMO)}`);
    }
    if (typeof tempoS !== 'number' || !(tempoS >= 1 && tempoS <= TEMPO_MAXIMO_S)) {
      throw invalido(`tempoS deve ficar entre 1 e ${String(TEMPO_MAXIMO_S)}`);
    }
    await Promise.all([
      extrato.definirTeto(BigInt(teto)),
      extrato.definirTetoTempo(Math.round(tempoS * 1000)),
    ]);
    console.log(JSON.stringify({ evento: 'teto_alterado', quem, tetoUsdc, tempoS }));
    return c.json(await atual());
  });
  return comErros(app);
}

/** Second check after the authorizer: no verified access token, no work. */
function usuario(claims: Claims): string {
  if (claims?.token_use !== 'access' || typeof claims.sub !== 'string') {
    throw new HTTPException(401, { message: 'token de acesso obrigatório' });
  }
  return claims.sub;
}

async function corpo(c: Context): Promise<Record<string, unknown>> {
  const dados: unknown = await c.req.json().catch(() => null);
  if (typeof dados !== 'object' || dados === null) throw invalido('corpo JSON obrigatório');
  return dados as Record<string, unknown>;
}

/** Only these three fields reach the agent: extra ones (a "teto", for example) are dropped. */
function lerAlerta({ indicador, descricao, vulnerabilidade }: Record<string, unknown>): Alerta {
  if (typeof indicador !== 'string' || !/^[a-z0-9][a-z0-9.:-]{1,252}$/i.test(indicador.trim())) {
    throw invalido('indicador deve ser um IP ou domínio');
  }
  if (typeof descricao !== 'string' || !descricao.trim() || descricao.length > 1000) {
    throw invalido('descricao obrigatória, com até 1000 caracteres');
  }
  // Domains ignore case; the suppliers' keys do not.
  const base = { indicador: indicador.trim().toLowerCase(), descricao: descricao.trim() };
  if (vulnerabilidade === undefined || vulnerabilidade === '') return base;
  if (typeof vulnerabilidade !== 'string' || !/^[A-Z0-9-]{3,40}$/i.test(vulnerabilidade)) {
    throw invalido('vulnerabilidade deve ser um identificador, como VULN-FICT-001');
  }
  return { ...base, vulnerabilidade };
}

const invalido = (message: string) => new HTTPException(400, { message });

function comErros(app: Hono): Hono {
  app.onError((error, c) => {
    if (error instanceof HTTPException) return c.json({ erro: error.message }, error.status);
    console.error(error);
    return c.json({ erro: 'erro interno' }, 500);
  });
  return app;
}
