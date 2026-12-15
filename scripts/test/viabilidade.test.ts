import { describe, expect, it } from 'vitest';
import { mesDoVendedor, vendasDeEquilibrio } from '../lib/viabilidade.js';

describe('seller month', () => {
  // The brief's own example: price 0.01, US$ 5 fixed, US$ 0.002 per sale.
  const exemplo = { fixo: 5, variavel: 0.002 };

  it('matches the example in the brief at both volumes', () => {
    expect(mesDoVendedor(100, 0.01, exemplo).resultado).toBeCloseTo(-4.2);
    expect(mesDoVendedor(10_000, 0.01, exemplo).resultado).toBeCloseTo(66);
  });

  it('breaks even at the price and at the volume it reports', () => {
    const { precoDeEquilibrio } = mesDoVendedor(10_000, 0.01, exemplo);
    expect(mesDoVendedor(10_000, precoDeEquilibrio, exemplo).resultado).toBeCloseTo(0);

    expect(vendasDeEquilibrio(0.01, exemplo)).toBe(625);
    for (const custos of [exemplo, { fixo: 99, variavel: 0.00002 }]) {
      const vendas = vendasDeEquilibrio(0.03, custos);
      expect(mesDoVendedor(vendas, 0.03, custos).resultado).toBeGreaterThanOrEqual(0);
      expect(mesDoVendedor(vendas - 1, 0.03, custos).resultado).toBeLessThan(0);
    }
  });
});
