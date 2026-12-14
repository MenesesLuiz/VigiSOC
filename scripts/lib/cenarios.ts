import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DeleteCommand, DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { readFileSync } from 'node:fs';
import type { Alerta, Recibo } from '../../buyer/src/agente.js';
import { env } from './config.js';

export interface Cenario {
  teto: string;
  tempoS: number;
  limparCache?: boolean;
  alerta: Alerta;
}

/** Scenarios named on the command line: one name from data/cenarios.json, or `todos`. */
export function cenariosPedidos(): [string, Cenario][] {
  const todos = JSON.parse(readFileSync('data/cenarios.json', 'utf8')) as Record<string, Cenario>;
  const pedido = process.argv[2] ?? '';
  const escolhidos = Object.entries(todos).filter(([n]) => pedido === 'todos' || n === pedido);
  if (escolhidos.length === 0) {
    throw new Error(`Cenário desconhecido. Use: todos | ${Object.keys(todos).join(' | ')}`);
  }
  return escolhidos;
}

/** Operator-only reset so each scenario starts from the same state (the cache is a feature, not a fixture). */
export async function limparCache(indicador: string): Promise<void> {
  const doc = DynamoDBDocumentClient.from(new DynamoDBClient({ region: env('AWS_REGION') }));
  await doc.send(
    new DeleteCommand({
      TableName: env('EXTRATO_TABLE'),
      Key: { pk: `CACHE#${indicador.toLowerCase()}`, sk: 'VEREDITO' },
    }),
  );
}

export function mostrar(nome: string, r: Recibo, origem = 'CLI'): void {
  const rec = r.recomendacao;
  console.log(
    `\n== ${nome}: teto ${r.tetoGasto} e ${String(r.tetoTempoMs / 1000)} s (definidos pela ${origem})`,
  );
  console.log(
    `tarefa ${r.tarefaId} | caminho ${r.caminho} | ${String(r.turnos)} turno(s) | ${String(r.tempoMs)} ms`,
  );
  for (const compra of r.compras) {
    const resultado = compra.transacao
      ? `${compra.valor ?? ''}, tx ${compra.transacao}`
      : (compra.detalhe ?? '');
    console.log(`  ${compra.oferta}(${compra.consulta}) → ${compra.status} (${resultado})`);
    if (compra.porque) console.log(`    porque: ${compra.porque}`);
  }
  const marca = rec.inconclusivo ? ' [inconclusivo]' : '';
  console.log(
    `recomendação: ${rec.acao.toUpperCase()}${marca}, prioridade ${rec.prioridade}, confiança ${String(rec.confianca)}`,
  );
  console.log(`  ${rec.motivo}`);
  console.log(`gasto: ${r.gasto}`);
}
