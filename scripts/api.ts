// Runs the brief's scenarios through the published buyer API, signed in as an invited user.
// Nothing runs on this machine: the agent, the wallet and the ledger are all on AWS.
// Usage: npm run api -- teto-003      (one scenario from data/cenarios.json)
//        npm run api -- todos
import type { Recibo } from '../buyer/src/agente.js';
import { cenariosPedidos, limparCache, mostrar } from './lib/cenarios.js';
import { env } from './lib/config.js';
import { entrar } from './lib/login.js';

const cenarios = cenariosPedidos();
const token = await entrar();

async function chamar(method: string, caminho: string, corpo?: unknown): Promise<unknown> {
  const res = await fetch(`${env('BUYER_API_URL')}${caminho}`, {
    method,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    ...(corpo !== undefined && { body: JSON.stringify(corpo) }),
  });
  if (!res.ok)
    throw new Error(`${method} ${caminho}: HTTP ${String(res.status)} ${await res.text()}`);
  return res.json();
}

for (const [nome, c] of cenarios) {
  await chamar('PUT', '/config', { tetoUsdc: Number(c.teto), tempoS: c.tempoS });
  if (c.limparCache) await limparCache(c.alerta.indicador);
  mostrar(nome, (await chamar('POST', '/tarefas', c.alerta)) as Recibo, 'API, com login');
}
await chamar('PUT', '/config', { tetoUsdc: 0.05, tempoS: 10 });
