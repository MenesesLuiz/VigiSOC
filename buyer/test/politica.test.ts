import type { PaymentRequirements } from '@x402/core/types';
import { describe, expect, it } from 'vitest';
import {
  motivoParaNaoAssinar,
  USDC_BASE_SEPOLIA,
  type PagamentoEsperado,
} from '../src/politica.js';

const SELLER = '0x7ABe89533aA5c36d6E658fdd67960F3c4d3b0b58';
const esperado: PagamentoEsperado = { destinatarios: [SELLER], valor: 20000n };
const req = (over: Partial<PaymentRequirements> = {}): PaymentRequirements => ({
  scheme: 'exact',
  network: 'eip155:84532',
  amount: '20000',
  asset: USDC_BASE_SEPOLIA,
  payTo: SELLER,
  maxTimeoutSeconds: 300,
  extra: { name: 'USDC', version: '2' },
  ...over,
});

describe('motivoParaNaoAssinar', () => {
  it('signs exactly what was reserved', () => {
    expect(motivoParaNaoAssinar(req(), esperado)).toBeNull();
    expect(motivoParaNaoAssinar(req({ payTo: SELLER.toLowerCase() }), esperado)).toBeNull();
  });

  it.each([
    ['another scheme', { scheme: 'upto' }, /esquema/],
    ['another network', { network: 'eip155:8453' as const }, /rede/],
    ['another asset', { asset: '0x0000000000000000000000000000000000000001' }, /ativo/],
    ['an asset that is not an address', { asset: 'USDC' }, /ativo/],
    [
      'a swapped recipient',
      { payTo: '0x0000000000000000000000000000000000000bad' },
      /destinatário/,
    ],
    ['a recipient that is not an address', { payTo: 'seller' }, /destinatário/],
    ['a higher amount', { amount: '30000' }, /valor/],
    ['a lower amount', { amount: '10000' }, /valor/],
    ['a malformed amount', { amount: '0.02' }, /valor/],
  ])('refuses %s', (_label, over, motivo) => {
    expect(motivoParaNaoAssinar(req(over as Partial<PaymentRequirements>), esperado)).toMatch(
      motivo,
    );
  });
});
