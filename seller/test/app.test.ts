import type { FacilitatorClient } from '@x402/core/server';
import { describe, expect, it } from 'vitest';
import { createSellerApp, NETWORK, OFERTAS } from '../src/app.js';

const facilitator: FacilitatorClient = {
  getSupported: () =>
    Promise.resolve({
      kinds: [{ x402Version: 2, scheme: 'exact', network: NETWORK }],
      extensions: [],
      signers: {},
    }),
  verify: () => Promise.reject(new Error('not used')),
  settle: () => Promise.reject(new Error('not used')),
};

const app = createSellerApp({
  payTo: '0x0000000000000000000000000000000000000001',
  facilitator,
});

describe('seller', () => {
  it('publishes the catalog for free', async () => {
    const res = await app.request('/ofertas');
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ rede: NETWORK, ofertas: OFERTAS });
  });

  it.each(OFERTAS.map((o) => o.rota))('answers %s with HTTP 402 and its price', async (rota) => {
    const [method, path] = rota.split(' ');
    const res = await app.request(path ?? '', { method: method ?? 'GET' });
    expect(res.status).toBe(402);
    const header = res.headers.get('PAYMENT-REQUIRED');
    expect(header).toBeTruthy();
    const required = JSON.parse(Buffer.from(header ?? '', 'base64').toString()) as {
      accepts: { network: string; payTo: string }[];
    };
    expect(required.accepts[0]).toMatchObject({
      network: NETWORK,
      payTo: '0x0000000000000000000000000000000000000001',
    });
  });
});
