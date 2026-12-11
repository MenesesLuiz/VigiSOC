import { describe, expect, it, vi } from 'vitest';

describe('seller Lambda entry', () => {
  it('refuses to start without a valid payout address', async () => {
    vi.resetModules();
    vi.stubEnv('SELLER_PAY_TO', 'not-an-address');
    vi.stubEnv('X402_FACILITATOR_URL', 'https://x402.org/facilitator');
    await expect(import('../src/lambda.js')).rejects.toThrow('SELLER_PAY_TO');
  });

  it('exports a handler when configured', async () => {
    vi.resetModules();
    vi.stubEnv('SELLER_PAY_TO', '0x0000000000000000000000000000000000000001');
    vi.stubEnv('X402_FACILITATOR_URL', 'https://x402.org/facilitator');
    const { handler } = await import('../src/lambda.js');
    expect(typeof handler).toBe('function');
  });
});
