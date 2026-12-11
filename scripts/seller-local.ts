// Runs the seller on http://localhost:4021, paying out to SELLER_PAY_TO via the test facilitator.
import { serve } from '@hono/node-server';
import { HTTPFacilitatorClient } from '@x402/core/server';
import { createSellerApp } from '../seller/src/app.js';
import { env } from './lib/config.js';

const app = createSellerApp({
  payTo: env('SELLER_PAY_TO') as `0x${string}`,
  facilitator: new HTTPFacilitatorClient({ url: env('X402_FACILITATOR_URL') }),
});
serve({ fetch: app.fetch, port: 4021 }, ({ port }) => {
  console.log(`seller em http://localhost:${String(port)} (catálogo em /ofertas)`);
});
