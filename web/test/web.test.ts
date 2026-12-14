import { describe, expect, it } from 'vitest';
import { numero, trechosDoGasto } from '../src/recibo.js';
import { desafio } from '../src/sessao.js';

describe('sign-in', () => {
  it('derives the PKCE challenge of the RFC 7636 example', async () => {
    expect(await desafio('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe(
      'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    );
  });
});

describe('spending ruler', () => {
  const item = { consulta: 'x', porque: '' };
  const preco = (oferta: string) => (oferta === 'veredito' ? 0.03 : 0.02);

  it('reads both price formats', () => {
    expect([numero('0,03 USDC'), numero('$0.03')]).toEqual([0.03, 0.03]);
  });

  it('draws what was bought, then what the spending cap refused', () => {
    const trechos = trechosDoGasto(
      [
        { ...item, oferta: 'exploracao', status: 'bloqueado', detalhe: 'teto insuficiente: ...' },
        { ...item, oferta: 'veredito', status: 'comprado' },
      ],
      preco,
    );
    expect(trechos).toEqual([
      { nome: 'Veredito ao vivo', valor: 0.03, bloqueado: false },
      { nome: 'Exploração em curso', valor: 0.02, bloqueado: true },
    ]);
  });

  it('leaves out what was refused for lack of time or failed', () => {
    expect(
      trechosDoGasto(
        [
          { ...item, oferta: 'veredito', status: 'bloqueado', detalhe: 'não cabe no prazo: ...' },
          { ...item, oferta: 'exploracao', status: 'falhou' },
        ],
        preco,
      ),
    ).toEqual([]);
  });
});
