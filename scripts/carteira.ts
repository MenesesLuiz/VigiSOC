// Prints the buyer wallet address, to fund it at https://faucet.circle.com (USDC, Base Sepolia).
import { kmsAddress } from '../buyer/src/kms-signer.js';
import { env, paymentKms } from './lib/config.js';

console.log(await kmsAddress(paymentKms(), env('BUYER_KMS_KEY_ID')));
