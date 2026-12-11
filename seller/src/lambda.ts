import { HTTPFacilitatorClient } from '@x402/core/server';
import { handle } from '@hono/aws-lambda';
import { isAddress } from 'viem';
import { createSellerApp } from './app.js';

const payTo = process.env.SELLER_PAY_TO ?? '';
const url = process.env.X402_FACILITATOR_URL ?? '';
if (!isAddress(payTo) || !url)
  throw new Error('SELLER_PAY_TO and X402_FACILITATOR_URL are required');

export const handler = handle(
  createSellerApp({
    payTo,
    facilitator: new HTTPFacilitatorClient({ url }),
    simularLatencia: true,
  }),
);
