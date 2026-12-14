import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { registrarDados } from '../src/app.js';

// The handlers alone, without the payment middleware (paid access is covered in app.test.ts).
const app = registrarDados(new Hono());
const json = async (res: Response) => (await res.json()) as Record<string, unknown>;

describe('paid data', () => {
  it('feed knows old indicators and not the ones first seen today', async () => {
    expect(
      await json(await app.request('/feed-aberto/reputacao?indicador=203.0.113.10')),
    ).toMatchObject({
      reputacao: 'malicioso',
      ficticio: true,
    });
    expect(
      await json(await app.request('/feed-aberto/reputacao?indicador=cdn-atualiza.example')),
    ).toMatchObject({
      reputacao: 'nao_encontrado',
    });
  });

  it('live verdict covers new indicators', async () => {
    const res = await app.request('/threat-intel/veredito', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ indicador: 'cdn-atualiza.example' }),
    });
    expect(await json(res)).toMatchObject({
      veredito: 'malicioso',
      familia: 'LoaderFicticio',
      primeiraVez: new Date().toISOString().slice(0, 10),
    });
  });

  it('verdict answers sem_dados for unknown or malformed requests', async () => {
    const res = await app.request('/threat-intel/veredito', { method: 'POST', body: 'not json' });
    expect(await json(res)).toMatchObject({ indicador: '', veredito: 'sem_dados' });
  });

  it('exploitation status by vulnerability id', async () => {
    expect(
      await json(await app.request('/vulnerabilidades/exploracao?id=VULN-FICT-001')),
    ).toMatchObject({
      exploracaoAtiva: true,
    });
    expect(await json(await app.request('/vulnerabilidades/exploracao'))).toMatchObject({
      id: '',
      exploracaoAtiva: null,
    });
  });
});

describe('simulated latency', () => {
  it('answers after the response time published in the catalog', async () => {
    const slow = registrarDados(new Hono(), { simularLatencia: true });
    const start = performance.now();
    await slow.request('/feed-aberto/reputacao?indicador=203.0.113.10');
    expect(performance.now() - start).toBeGreaterThanOrEqual(190);
    const other = await slow.request('/nao-existe');
    expect(other.status).toBe(404);
  });
});
