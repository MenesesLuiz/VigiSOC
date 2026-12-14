import { describe, expect, it } from 'vitest';
import { Extrato, TETO_PADRAO, usdc } from '../src/extrato.js';
import { FakeDynamo } from './fake-dynamo.js';

const novo = () => {
  const db = new FakeDynamo();
  return { db, extrato: new Extrato(db, 'Tabela') };
};
const orcamento = (db: FakeDynamo, id: string) => db.items.get(`TAREFA#${id}|ORCAMENTO`);
const eventos = (db: FakeDynamo, id: string) =>
  [...db.items.values()]
    .filter((i) => i.pk === `TAREFA#${id}` && i.sk !== 'ORCAMENTO')
    .map((i) => i.tipo);

describe('Extrato', () => {
  it('defaults to 0.05 and snapshots the cap when the task opens', async () => {
    const { db, extrato } = novo();
    expect(await extrato.abrir('a')).toBe(TETO_PADRAO);
    await extrato.definirTeto(30_000n);
    expect(await extrato.abrir('b')).toBe(30_000n);
    expect(orcamento(db, 'a')).toMatchObject({ teto: TETO_PADRAO, disponivel: TETO_PADRAO });
    await expect(extrato.abrir('a')).rejects.toThrow();
    await expect(extrato.definirTeto(-1n)).rejects.toThrow('negativo');
  });

  it('with a 0.03 cap, spends 0.03 and blocks the extra 0.02 before any payment', async () => {
    const { db, extrato } = novo();
    await extrato.definirTeto(30_000n);
    await extrato.abrir('t');
    const veredito = await extrato.reservar('t', 30_000n, 'POST /threat-intel/veredito');
    expect(veredito.ok).toBe(true);
    if (veredito.ok) await extrato.confirmar('t', veredito.reservaId, 30_000n, '0xabc');

    const extra = await extrato.reservar('t', 20_000n, 'GET /vulnerabilidades/exploracao');
    expect(extra).toEqual({
      ok: false,
      motivo: 'teto insuficiente: disponível 0,00 USDC, compra de 0,02 USDC',
    });
    expect(orcamento(db, 't')).toMatchObject({
      disponivel: 0n,
      reservas: 0n,
      confirmados: 30_000n,
    });
    expect(eventos(db, 't').sort()).toEqual(['bloqueado', 'confirmado', 'reservado']);
  });

  it('counts pending reservations against the cap and frees them on failure', async () => {
    const { db, extrato } = novo();
    await extrato.abrir('t');
    const a = await extrato.reservar('t', 30_000n, 'r');
    expect((await extrato.reservar('t', 30_000n, 'r')).ok).toBe(false);
    if (a.ok) await extrato.liberar('t', a.reservaId, 30_000n, 'facilitator recusou');
    expect((await extrato.reservar('t', 30_000n, 'r')).ok).toBe(true);
    expect(orcamento(db, 't')).toMatchObject({
      disponivel: 20_000n,
      reservas: 30_000n,
      confirmados: 0n,
    });
  });

  it('a zero cap disables purchases', async () => {
    const { extrato } = novo();
    await extrato.definirTeto(0n);
    await extrato.abrir('t');
    expect(await extrato.reservar('t', 10_000n, 'r')).toEqual({
      ok: false,
      motivo: 'teto zero: compras desativadas',
    });
  });

  it('refuses tasks without a budget and non-positive amounts', async () => {
    const { extrato } = novo();
    expect(await extrato.reservar('x', 10_000n, 'r')).toEqual({
      ok: false,
      motivo: 'tarefa sem orçamento aberto',
    });
    await expect(extrato.reservar('x', 0n, 'r')).rejects.toThrow('positivo');
  });

  it('retries when a parallel purchase touches the same budget', async () => {
    const dynamo = new FakeDynamo();
    const extrato = new Extrato(dynamo, 'T');
    await extrato.abrir('t', 20_000n);
    dynamo.conflitos = 2;
    const reserva = await extrato.reservar('t', 20_000n, 'r');
    expect(reserva.ok).toBe(true);
    dynamo.conflitos = 2;
    await extrato.confirmar('t', reserva.ok ? reserva.reservaId : '', 20_000n, '0xtx');
    expect(await extrato.disponivel('t')).toBe(0n);

    dynamo.conflitos = 99; // gives up with the real error instead of calling it "no budget"
    await expect(extrato.reservar('t', 1n, 'r')).rejects.toThrow('canceled');
  });

  it('never confirms more than was reserved', async () => {
    const { extrato } = novo();
    await extrato.abrir('t');
    await expect(extrato.confirmar('t', 'r', 10_000n, '0x1')).rejects.toThrow();
  });
});

describe('usdc', () => {
  it.each([
    [0n, '0,00 USDC'],
    [10_000n, '0,01 USDC'],
    [25_500n, '0,0255 USDC'],
    [1_500_000n, '1,50 USDC'],
  ])('%s → %s', (valor, texto) => {
    expect(usdc(valor)).toBe(texto);
  });
});

describe('Extrato: tempo, recibo e cache', () => {
  it('defaults the time cap to 10 s and refuses non-positive values', async () => {
    const { extrato } = novo();
    expect(await extrato.lerTetoTempo()).toBe(10_000);
    await extrato.definirTetoTempo(3_000);
    expect(await extrato.lerTetoTempo()).toBe(3_000);
    await expect(extrato.definirTetoTempo(0)).rejects.toThrow('positivo');
  });

  it('reports what is left of the task budget', async () => {
    const { extrato } = novo();
    expect(await extrato.disponivel('t')).toBe(0n);
    await extrato.abrir('t');
    await extrato.reservar('t', 20_000n, 'r');
    expect(await extrato.disponivel('t')).toBe(30_000n);
  });

  it('stores the receipt next to the task budget', async () => {
    const { db, extrato } = novo();
    await extrato.salvarRecibo('t', { acao: 'bloquear' });
    expect(db.items.get('TAREFA#t|RECIBO')).toMatchObject({ acao: 'bloquear' });
  });

  it('serves a cached verdict until it expires', async () => {
    const { extrato } = novo();
    expect(await extrato.lerCache('CDN.example')).toBeNull();
    await extrato.gravarCache('CDN.example', { veredito: 'malicioso' });
    expect(await extrato.lerCache('cdn.example')).toEqual({ veredito: 'malicioso' });
    await extrato.gravarCache('velho.example', { veredito: 'benigno' }, -1);
    expect(await extrato.lerCache('velho.example')).toBeNull();
  });
});
