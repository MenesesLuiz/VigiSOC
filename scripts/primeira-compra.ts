// First test purchase: shows the HTTP 402 offer, then pays it with the KMS wallet (Base Sepolia).
import { ExactEvmScheme } from '@x402/evm/exact/client';
import { decodePaymentResponseHeader, wrapFetchWithPayment, x402Client } from '@x402/fetch';
import { kmsSigner } from '../buyer/src/kms-signer.js';
import { env, paymentKms } from './lib/config.js';

const url = `${env('SELLER_API_URL')}/feed-aberto/reputacao?indicador=203.0.113.10`;

const offer = await fetch(url);
const required = offer.headers.get('PAYMENT-REQUIRED') ?? '';
console.log(`1) sem pagamento: HTTP ${String(offer.status)}`);
console.log(JSON.stringify(JSON.parse(Buffer.from(required, 'base64').toString()), null, 2));

const signer = await kmsSigner(paymentKms(), env('BUYER_KMS_KEY_ID'));
const client = new x402Client();
client.register('eip155:*', new ExactEvmScheme(signer));
const res = await wrapFetchWithPayment(fetch, client)(url);

console.log(`2) pago pela carteira ${signer.address}: HTTP ${String(res.status)}`);
console.log('dado entregue:', await res.json());
const receipt = res.headers.get('PAYMENT-RESPONSE');
if (receipt) console.log('liquidação:', decodePaymentResponseHeader(receipt));
