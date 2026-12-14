// KPI comparison: the same labelled alerts under three strategies.
// The agent runs through the published API, signed in as an invited user, and pays in test USDC.
// The label is used only here, to score the answers: it is never sent to the agent.
// Usage: npm run comparacao -- data/alertas-validacao.json saida.json
import { readFileSync, writeFileSync } from 'node:fs';
import type { Recibo } from '../buyer/src/agente.js';
import { limparCache } from './lib/cenarios.js';
import {
  escalarTudo,
  resumir,
  soFeed,
  valorUsdc,
  type AlertaRotulado,
  type Decisao,
} from './lib/comparacao.js';
import { env } from './lib/config.js';
import { entrar } from './lib/login.js';

const [arquivo, saida] = process.argv.slice(2);
if (!arquivo || !saida) {
  throw new Error('Uso: npm run comparacao -- <alertas.json> <saida.json>');
}
const ler = (caminho: string): unknown => JSON.parse(readFileSync(caminho, 'utf8'));
const { alertas } = ler(arquivo) as { alertas: AlertaRotulado[] };
const { destinos } = ler('data/allowlist.json') as { destinos: string[] };

const token = await entrar();
const chamar = async (method: string, caminho: string, corpo: unknown): Promise<unknown> => {
  const res = await fetch(`${env('BUYER_API_URL')}${caminho}`, {
    method,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(corpo),
  });
  if (!res.ok) throw new Error(`${caminho}: HTTP ${String(res.status)} ${await res.text()}`);
  return res.json();
};

// Same start for every run: default caps and no verdict already paid for.
await chamar('PUT', '/config', { tetoUsdc: 0.05, tempoS: 10 });
for (const a of alertas) await limparCache(a.indicador);

const agente: (Decisao & Record<string, unknown>)[] = [];
for (const { id, gabarito, situacao, indicador, descricao, vulnerabilidade } of alertas) {
  const r = (await chamar('POST', '/tarefas', { indicador, descricao, vulnerabilidade })) as Recibo;
  const gasto = valorUsdc(r.gasto);
  const { acao, prioridade, confianca, motivo, inconclusivo } = r.recomendacao;
  const compras = r.compras.map((c) => ({
    oferta: c.oferta,
    status: c.status,
    transacao: c.transacao,
    detalhe: c.detalhe,
  }));
  agente.push({
    ...{ id, gabarito, situacao, acao, gasto, tempoMs: r.tempoMs, caminho: r.caminho },
    ...{ prioridade, confianca, motivo, inconclusivo, tarefaId: r.tarefaId, compras },
  });
  const pago = r.compras.map((c) => `${c.oferta}:${c.status}`).join(' ') || r.caminho;
  console.log(`${id} ${gabarito} (${situacao}) → ${acao}, ${r.gasto}, ${pago}`);
}

const resumo = {
  escalarTudo: resumir(escalarTudo(alertas)),
  soFeed: resumir(soFeed(alertas, destinos)),
  agente: resumir(agente),
};
console.table(resumo);
// One alert per line, so the result can be read and reviewed like a table.
const linhas = agente.map((a) => JSON.stringify(a)).join(',\n');
writeFileSync(
  saida,
  `{"executadoEm": "${new Date().toISOString()}",\n"alertas": "${arquivo}",\n"resumo": ${JSON.stringify(resumo)},\n"agente": [\n${linhas}\n]}\n`,
);
