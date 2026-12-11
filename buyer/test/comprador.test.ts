import type { FacilitatorClient } from '@x402/core/server';
import type { ClientEvmSigner } from '@x402/evm';
import { describe, expect, it, vi } from 'vitest';
import { createSellerApp, NETWORK, OFERTAS } from '../../seller/src/app.js';
import { comprar, precoAtomico, type Comprador, type Oferta } from '../src/comprador.js';
import { Extrato } from '../src/extrato.js';
import { FakeDynamo } from './fake-dynamo.js';

const SELLER = '0x7ABe89533aA5c36d6E658fdd67960F3c4d3b0b58' as const;
const OUTRO = '0x0000000000000000000000000000000000000bad' as const;
const BUYER = '0x7d43A177BcdCBA00a37F8C2B66974a4cE281e2E6' as const;

function facilitator(settled = true): FacilitatorClient {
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

interface Cenario {
  teto?: bigint;
  payTo?: `0x${string}`;
  catalogo?: readonly Oferta[];
  settled?: boolean;
}

async function cenario({
  teto = 50_000n,
  payTo = SELLER,
  catalogo = OFERTAS,
  settled = true,
}: Cenario = {}) {
  const extrato = new Extrato(new FakeDynamo(), 'T');
  await extrato.definirTeto(teto);
  await extrato.abrir('t');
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
    expect((await comprar(c, 't', EXPLORACAO)).status).toBe('falhou');
    expect(await c.extrato.reservar('t', 20_000n, EXPLORACAO)).toMatchObject({ ok: true });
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
