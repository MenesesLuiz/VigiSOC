// "Teto insuficiente" scenario from the brief, against the deployed seller and the real ledger:
// the same purchases (0.03 verdict, then 0.02 exploitation) with caps of 0.05 and 0.03.
import { randomUUID } from 'node:crypto';
import { comprar, precoAtomico, type Oferta } from '../buyer/src/comprador.js';
import { usdc } from '../buyer/src/extrato.js';
import { kmsSigner } from '../buyer/src/kms-signer.js';
import { env, extrato, paymentKms } from './lib/config.js';

const sellerUrl = env('SELLER_API_URL');
const { ofertas } = (await (await fetch(`${sellerUrl}/ofertas`)).json()) as { ofertas: Oferta[] };
const pagador = extrato('pagador');
const comprador = {
  extrato: pagador,
  signer: await kmsSigner(paymentKms(), env('BUYER_KMS_KEY_ID')),
  sellerUrl,
  destinatarios: [env('SELLER_PAY_TO') as `0x${string}`],
  catalogo: ofertas,
};
console.log(`carteira do buyer: ${comprador.signer.address}`);

const passos = [
  ['POST /threat-intel/veredito', { body: { indicador: 'cdn-atualiza.example' } }],
  ['GET /vulnerabilidades/exploracao', { query: { id: 'VULN-FICT-001' } }],
] as const;

for (const teto of ['0.05', '0.03']) {
  await extrato('operador').definirTeto(precoAtomico(`$${teto}`));
  const tarefa = randomUUID();
  const aberto = await pagador.abrir(tarefa);
  console.log(`\n== tarefa ${tarefa}: teto ${usdc(aberto)} (definido pela CLI, fora do chat)`);
  for (const [rota, params] of passos) {
    const compra = await comprar(comprador, tarefa, rota, params);
    const detalhe =
      compra.status === 'comprado'
        ? `${usdc(compra.valor)}, tx ${compra.transacao}`
        : compra.motivo;
    console.log(`${rota}: ${compra.status} (${detalhe})`);
  }
}
