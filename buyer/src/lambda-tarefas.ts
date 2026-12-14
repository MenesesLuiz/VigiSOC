import { BedrockRuntimeClient } from '@aws-sdk/client-bedrock-runtime';
import { KMSClient } from '@aws-sdk/client-kms';
import { handle } from '@hono/aws-lambda';
import type { Address } from 'viem';
import allowlist from '../../data/allowlist.json' with { type: 'json' };
import { bedrockConverse, triar, type Agente, type OfertaDetalhada } from './agente.js';
import { apiTarefas } from './api.js';
import { kmsSigner } from './kms-signer.js';
import { claimsDoAutorizador, env, extrato } from './lambda-comum.js';

const ledger = extrato();
const bedrock = new BedrockRuntimeClient();
const kms = new KMSClient();

async function montarAgente(): Promise<Agente> {
  const sellerUrl = env('SELLER_API_URL');
  const [signer, resposta] = await Promise.all([
    kmsSigner(kms, env('BUYER_KMS_KEY_ID')),
    fetch(`${sellerUrl}/ofertas`),
  ]);
  if (!resposta.ok) throw new Error(`catálogo indisponível: HTTP ${String(resposta.status)}`);
  const { ofertas } = (await resposta.json()) as { ofertas: OfertaDetalhada[] };
  return {
    converse: bedrockConverse(bedrock),
    modelId: env('BEDROCK_MODEL_ID'),
    catalogo: ofertas,
    allowlist: allowlist.destinos,
    comprador: {
      extrato: ledger,
      signer,
      sellerUrl,
      destinatarios: [env('SELLER_PAY_TO') as Address],
      catalogo: ofertas,
    },
  };
}

// Built once per container, starting during init; a failed attempt is not kept.
let agente: Promise<Agente> | undefined;
const obterAgente = () =>
  (agente ??= montarAgente().catch((error: unknown) => {
    agente = undefined;
    throw error;
  }));
obterAgente().catch(console.error);

export const handler = handle(
  apiTarefas({
    triar: async (alerta, solicitante) => triar(await obterAgente(), alerta, solicitante),
    extrato: ledger,
    claims: claimsDoAutorizador,
  }),
);
