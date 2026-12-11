import type { FacilitatorClient } from '@x402/core/server';
import type { ClientEvmSigner } from '@x402/evm';
import { vi } from 'vitest';
import { createSellerApp, NETWORK, OFERTAS } from '../../seller/src/app.js';
import type { Comprador, Oferta } from '../src/comprador.js';
import { Extrato } from '../src/extrato.js';
import { FakeDynamo } from './fake-dynamo.js';

export const SELLER = '0x7ABe89533aA5c36d6E658fdd67960F3c4d3b0b58' as const;
export const OUTRO = '0x0000000000000000000000000000000000000bad' as const;
export const BUYER = '0x7d43A177BcdCBA00a37F8C2B66974a4cE281e2E6' as const;

export function facilitator(settled = true): FacilitatorClient {
  return {
    getSupported: () =>
      Promise.resolve({
        kinds: [{ x402Version: 2, scheme: 'exact', network: NETWORK }],
        extensions: [],
        signers: {},
      }),
    verify: () => Promise.resolve({ isValid: true, payer: BUYER }),
    settle: () =>
      Promise.resolve(
        settled
          ? { success: true, transaction: '0xtx', network: NETWORK, payer: BUYER }
          : {
              success: false,
              errorReason: 'insufficient_funds',
              transaction: '',
              network: NETWORK,
            },
      ),
  };
}

export interface Cenario {
  teto?: bigint;
  payTo?: `0x${string}`;
  catalogo?: readonly Oferta[];
  settled?: boolean;
  /** Open the task 't' (purchase tests); the agent opens its own task. */
  abrir?: boolean;
}

export async function cenario({
  teto = 50_000n,
  payTo = SELLER,
  catalogo = OFERTAS,
  settled = true,
  abrir = true,
}: Cenario = {}) {
  const extrato = new Extrato(new FakeDynamo(), 'T');
  await extrato.definirTeto(teto);
  if (abrir) await extrato.abrir('t');
  const app = createSellerApp({ payTo, facilitator: facilitator(settled) });
  const signTypedData = vi.fn(() => Promise.resolve(`0x${'11'.repeat(65)}` as const));
  const signer = { address: BUYER, signTypedData } as ClientEvmSigner;
  const c: Comprador = {
    extrato,
    signer,
    sellerUrl: 'http://seller.test',
    destinatarios: [SELLER],
    catalogo,
    fetch: (input, init) =>
      Promise.resolve(app.request(input instanceof Request ? input : String(input), init)),
  };
  return { c, signTypedData };
}
