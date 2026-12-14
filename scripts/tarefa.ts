// Runs the brief's scenarios end to end on AWS: caps set by the operator (outside the chat),
// the agent on Bedrock, purchases signed by the KMS wallet on Base Sepolia.
// Usage: npm run tarefa -- compra-util      (one scenario from data/cenarios.json)
//        npm run tarefa -- todos            (all of them, in file order)
import { BedrockRuntimeClient } from '@aws-sdk/client-bedrock-runtime';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DeleteCommand, DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { readFileSync } from 'node:fs';
import {
  bedrockConverse,
  triar,
  type Alerta,
  type OfertaDetalhada,
  type Recibo,
} from '../buyer/src/agente.js';
import { precoAtomico } from '../buyer/src/comprador.js';
import { TETO_PADRAO, TETO_TEMPO_PADRAO_MS } from '../buyer/src/extrato.js';
import { kmsSigner } from '../buyer/src/kms-signer.js';
import { env, extrato, paymentKms } from './lib/config.js';

interface Cenario {
  teto: string;
  tempoS: number;
  limparCache?: boolean;
  alerta: Alerta;
}

const cenarios = JSON.parse(readFileSync('data/cenarios.json', 'utf8')) as Record<string, Cenario>;
const { destinos } = JSON.parse(readFileSync('data/allowlist.json', 'utf8')) as {
  destinos: string[];
};
const pedido = process.argv[2] ?? '';
const nomes = pedido === 'todos' ? Object.keys(cenarios) : [pedido];
if (!nomes.every((n) => n in cenarios)) {
  throw new Error(`Cenário desconhecido. Use: todos | ${Object.keys(cenarios).join(' | ')}`);
}

const sellerUrl = env('SELLER_API_URL');
const { ofertas } = (await (await fetch(`${sellerUrl}/ofertas`)).json()) as {
  ofertas: OfertaDetalhada[];
};
const operador = extrato('operador');
const agente = {
  converse: bedrockConverse(new BedrockRuntimeClient({ region: env('AWS_REGION') })),
  modelId: env('BEDROCK_MODEL_ID'),
  catalogo: ofertas,
  allowlist: destinos,
  comprador: {
    extrato: extrato('pagador'),
    signer: await kmsSigner(paymentKms(), env('BUYER_KMS_KEY_ID')),
    sellerUrl,
    destinatarios: [env('SELLER_PAY_TO') as `0x${string}`],
    catalogo: ofertas,
  },
};

// Assume the payment role before the clock starts: a Lambda would already hold its credentials.
await agente.comprador.extrato.lerTeto();

for (const [nome, c] of Object.entries(cenarios).filter(([n]) => nomes.includes(n))) {
  await operador.definirTeto(precoAtomico(`$${c.teto}`));
  await operador.definirTetoTempo(c.tempoS * 1000);
  if (c.limparCache) await limparCache(c.alerta.indicador);
  mostrar(nome, await triar(agente, c.alerta));
}
// Leave the shared config at its defaults for whoever runs next.
await operador.definirTeto(TETO_PADRAO);
await operador.definirTetoTempo(TETO_TEMPO_PADRAO_MS);

/** Operator-only reset so each scenario starts from the same state (the cache is a feature, not a fixture). */
async function limparCache(indicador: string): Promise<void> {
  const doc = DynamoDBDocumentClient.from(new DynamoDBClient({ region: env('AWS_REGION') }));
  await doc.send(
    new DeleteCommand({
      TableName: env('EXTRATO_TABLE'),
      Key: { pk: `CACHE#${indicador.toLowerCase()}`, sk: 'VEREDITO' },
    }),
  );
}

function mostrar(nome: string, r: Recibo): void {
  const rec = r.recomendacao;
  console.log(
    `\n== ${nome}: teto ${r.tetoGasto} e ${String(r.tetoTempoMs / 1000)} s (definidos pela CLI)`,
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
