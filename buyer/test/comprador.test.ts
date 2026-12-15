import { describe, expect, it } from 'vitest';
import { OFERTAS } from '../../seller/src/app.js';
import { comprar, precoAtomico } from '../src/comprador.js';
import { cenario, OUTRO } from './helpers.js';

const VEREDITO = 'POST /threat-intel/veredito';
const EXPLORACAO = 'GET /vulnerabilidades/exploracao';

describe('comprar', () => {
  it('pays an authorized purchase and confirms it with the transaction', async () => {
    const { c, signTypedData } = await cenario();
    const compra = await comprar(c, 't', VEREDITO, { body: { indicador: 'cdn-atualiza.example' } });
    expect(compra).toMatchObject({ status: 'comprado', valor: 30_000n, transacao: '0xtx' });
    expect(compra.status === 'comprado' && compra.dados).toMatchObject({ veredito: 'malicioso' });
    expect(signTypedData).toHaveBeenCalledOnce();
  });

  it('with a 0.03 cap, blocks the extra 0.02 before any request or signature', async () => {
    const { c, signTypedData } = await cenario({ teto: 30_000n });
    expect((await comprar(c, 't', VEREDITO, { body: { indicador: 'x' } })).status).toBe('comprado');
    const extra = await comprar(c, 't', EXPLORACAO, { query: { id: 'VULN-FICT-001' } });
    expect(extra).toEqual({
      status: 'bloqueado',
      motivo: 'teto insuficiente: disponível 0,00 USDC, compra de 0,02 USDC',
    });
    expect(signTypedData).toHaveBeenCalledOnce();
  });

  it('a zero cap buys nothing', async () => {
    const { c, signTypedData } = await cenario({ teto: 0n });
    expect(await comprar(c, 't', EXPLORACAO)).toMatchObject({
      status: 'bloqueado',
      motivo: /teto zero/,
    });
    expect(signTypedData).not.toHaveBeenCalled();
  });

  it('does not sign when the seller swaps the recipient, and frees the reservation', async () => {
    const { c, signTypedData } = await cenario({ payTo: OUTRO, teto: 20_000n });
    expect(await comprar(c, 't', EXPLORACAO)).toMatchObject({
      status: 'bloqueado',
      motivo: /destinatário/,
    });
    expect(signTypedData).not.toHaveBeenCalled();
    // The freed 0.02 can still be used.
    const { c: ok } = await cenario({ teto: 20_000n });
    expect((await comprar({ ...ok, extrato: c.extrato }, 't', EXPLORACAO)).status).toBe('comprado');
  });

  it('does not sign when the 402 asks more than the catalog price', async () => {
    const barato = OFERTAS.map((o) => ({ ...o, preco: o.rota === EXPLORACAO ? '$0.01' : o.preco }));
    const { c, signTypedData } = await cenario({ catalogo: barato });
    expect(await comprar(c, 't', EXPLORACAO)).toMatchObject({
      status: 'bloqueado',
      motivo: /valor 20000/,
    });
    expect(signTypedData).not.toHaveBeenCalled();
  });

  it('refuses routes outside the catalog', async () => {
    const { c } = await cenario();
    expect(await comprar(c, 't', 'GET /admin')).toMatchObject({
      status: 'bloqueado',
      motivo: /fora do catálogo/,
    });
  });

  it('frees the reservation when settlement fails', async () => {
    const { c } = await cenario({ settled: false, teto: 20_000n });
    expect(await comprar(c, 't', EXPLORACAO)).toMatchObject({
      status: 'falhou',
      motivo: expect.stringContaining('insufficient_funds') as string,
    });
    expect(await c.extrato.reservar('t', 20_000n, EXPLORACAO)).toMatchObject({ ok: true });
  });
});

describe('unknown outcome', () => {
  it.each([
    ['the connection drops', () => Promise.reject(new Error('socket hang up'))],
    ['the seller answers 500', () => Promise.resolve(new Response('', { status: 500 }))],
  ])('keeps the reservation held when %s after signing', async (_, quebra) => {
    const { c, signTypedData } = await cenario({ teto: 20_000n });
    const original = c.fetch ?? fetch;
    const instavel: typeof fetch = (input, init) =>
      signTypedData.mock.calls.length > 0 ? quebra() : original(input, init);
    expect((await comprar({ ...c, fetch: instavel }, 't', EXPLORACAO)).status).toBe('falhou');
    expect(await c.extrato.disponivel('t')).toBe(0n);
  });

  it.each([
    ['before signing', false, 20_000n],
    ['after signing', true, 0n],
  ])('stops waiting at the time cap %s', async (_, depoisDeAssinar, sobra) => {
    const { c, signTypedData } = await cenario({ teto: 20_000n });
    const original = c.fetch ?? fetch;
    // A seller or facilitator that never answers, until the task's deadline aborts the request.
    const parado: typeof fetch = (input, init) =>
      depoisDeAssinar && signTypedData.mock.calls.length === 0
        ? original(input, init)
        : new Promise((_r, rejeitar) => {
            const signal = init?.signal;
            signal?.addEventListener('abort', () => {
              rejeitar(new Error('abortado'));
            });
          });
    const compra = await comprar({ ...c, fetch: parado }, 't', EXPLORACAO, {
      signal: AbortSignal.timeout(50),
    });
    expect(compra).toEqual({
      status: 'falhou',
      motivo: 'teto de tempo esgotado durante o pagamento',
    });
    expect(await c.extrato.disponivel('t')).toBe(sobra);
  });

  it('keeps a paid purchase when the data it delivered is unreadable', async () => {
    const { c } = await cenario({ teto: 20_000n });
    const original = c.fetch ?? fetch;
    const ilegivel: typeof fetch = async (input, init) => {
      const res = await original(input, init);
      return res.headers.has('PAYMENT-RESPONSE')
        ? new Response('não é JSON', { status: 200, headers: res.headers })
        : res;
    };
    const compra = await comprar({ ...c, fetch: ilegivel }, 't', EXPLORACAO);
    expect(compra).toMatchObject({ status: 'comprado', dados: null, valor: 20_000n });
    expect(await c.extrato.disponivel('t')).toBe(0n);
  });

  it('releases the reservation when the connection drops before signing', async () => {
    const { c } = await cenario({ teto: 20_000n });
    const fora: typeof fetch = () => Promise.reject(new Error('offline'));
    expect((await comprar({ ...c, fetch: fora }, 't', EXPLORACAO)).status).toBe('falhou');
    expect(await c.extrato.disponivel('t')).toBe(20_000n);
  });
});

describe('settlement collision on the shared facilitator', () => {
  const colisao = (errorMessage: string) =>
    new Response('{}', {
      status: 402,
      headers: {
        'PAYMENT-RESPONSE': Buffer.from(
          JSON.stringify({
            success: false,
            errorReason: 'invalid_exact_evm_transaction_failed',
            errorMessage,
            transaction: '',
            network: 'eip155:84532',
          }),
        ).toString('base64'),
      },
    });

  /** Fails the first `vezes` paid requests; the rest reach the seller. */
  async function comColisoes(vezes: number, mensagem: string) {
    const { c, signTypedData } = await cenario();
    const original = c.fetch ?? fetch;
    const assinaturas: (string | null)[] = [];
    const instavel: typeof fetch = (input, init) => {
      const pedido = new Request(input, init);
      if (!pedido.headers.has('PAYMENT-SIGNATURE')) return original(pedido);
      assinaturas.push(pedido.headers.get('PAYMENT-SIGNATURE'));
      return assinaturas.length <= vezes ? Promise.resolve(colisao(mensagem)) : original(pedido);
    };
    const compra = await comprar({ ...c, fetch: instavel }, 't', EXPLORACAO);
    return { c, compra, assinaturas, signTypedData };
  }
  const UNDERPRICED =
    'Request body: 0xabc\nDetails: replacement transaction underpriced\nVersion: 1';

  it('sends the same signed payment again and charges once', async () => {
    const { c, compra, assinaturas, signTypedData } = await comColisoes(1, UNDERPRICED);
    expect(compra.status).toBe('comprado');
    expect(signTypedData).toHaveBeenCalledTimes(1);
    expect(assinaturas).toHaveLength(2);
    expect(new Set(assinaturas).size).toBe(1);
    expect(await c.extrato.disponivel('t')).toBe(30_000n);
  });

  it('gives up after three sends, frees the reservation and reports only the conclusion', async () => {
    const { c, compra, assinaturas } = await comColisoes(9, UNDERPRICED);
    expect(assinaturas).toHaveLength(3);
    expect(compra).toMatchObject({
      status: 'falhou',
      motivo: expect.stringMatching(/replacement transaction underpriced$/) as string,
    });
    expect(await c.extrato.disponivel('t')).toBe(50_000n);
  });

  it('does not resend any other failure', async () => {
    const { assinaturas } = await comColisoes(9, 'Details: execution reverted');
    expect(assinaturas).toHaveLength(1);
  });
});

describe('precoAtomico', () => {
  it.each([
    ['$0.01', 10_000n],
    ['$0.03', 30_000n],
    ['$1', 1_000_000n],
  ])('%s → %s', (preco, valor) => {
    expect(precoAtomico(preco)).toBe(valor);
  });
  it('rejects malformed prices', () => {
    expect(() => precoAtomico('0.01 USDC')).toThrow();
  });
});
