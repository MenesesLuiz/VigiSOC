// Runs the brief's scenarios end to end on AWS: caps set by the operator (outside the chat),
// the agent on Bedrock, purchases signed by the KMS wallet on Base Sepolia.
// Usage: npm run tarefa -- compra-util      (one scenario from data/cenarios.json)
//        npm run tarefa -- todos            (all of them, in file order)
import { BedrockRuntimeClient } from '@aws-sdk/client-bedrock-runtime';
import { readFileSync } from 'node:fs';
import { bedrockConverse, triar, type OfertaDetalhada } from '../buyer/src/agente.js';
import { precoAtomico } from '../buyer/src/comprador.js';
import { TETO_PADRAO, TETO_TEMPO_PADRAO_MS } from '../buyer/src/extrato.js';
import { kmsSigner } from '../buyer/src/kms-signer.js';
import { cenariosPedidos, limparCache, mostrar } from './lib/cenarios.js';
import { env, extrato, paymentKms } from './lib/config.js';

const cenarios = cenariosPedidos();
const { destinos } = JSON.parse(readFileSync('data/allowlist.json', 'utf8')) as {
  destinos: string[];
};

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

for (const [nome, c] of cenarios) {
  await operador.definirTeto(precoAtomico(`$${c.teto}`));
  await operador.definirTetoTempo(c.tempoS * 1000);
  if (c.limparCache) await limparCache(c.alerta.indicador);
  mostrar(nome, await triar(agente, c.alerta));
}
// Leave the shared config at its defaults for whoever runs next.
await operador.definirTeto(TETO_PADRAO);
await operador.definirTetoTempo(TETO_TEMPO_PADRAO_MS);
