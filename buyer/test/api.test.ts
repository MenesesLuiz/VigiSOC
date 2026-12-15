import { describe, expect, it, vi } from 'vitest';
import type { Alerta, OpcoesDaTarefa, Recibo } from '../src/agente.js';
import { apiConfig, apiTarefas } from '../src/api.js';
import { Extrato } from '../src/extrato.js';
import { FakeDynamo } from './fake-dynamo.js';

const ACESSO = { token_use: 'access', sub: 'usuario-1' };
const ALERTA = { indicador: 'cdn-atualiza.example', descricao: 'conexão nova' };

function montar(claims: Record<string, unknown> | undefined = ACESSO) {
  const db = new FakeDynamo();
  const extrato = new Extrato(db, 'T');
  const triar = vi.fn((alerta: Alerta, opcoes: OpcoesDaTarefa) =>
    Promise.resolve({ tarefaId: 't', alerta, ...opcoes } as unknown as Recibo),
  );
  const deps = { extrato, claims: () => claims };
  return { db, extrato, triar, tarefas: apiTarefas({ ...deps, triar }), config: apiConfig(deps) };
}
const json = (method: string, body: unknown) => ({
  method,
  body: JSON.stringify(body),
  headers: { 'content-type': 'application/json' },
});

describe('access', () => {
  it.each([
    ['no token', undefined],
    ['an ID token', { token_use: 'id', sub: 'usuario-1' }],
  ])('answers 401 with %s: no task, no purchase, no cap change', async (_, claims) => {
    const { db, triar, tarefas, config } = montar(claims ?? {});
    expect((await tarefas.request('/tarefas', json('POST', ALERTA))).status).toBe(401);
    expect((await tarefas.request('/tarefas/t')).status).toBe(401);
    expect((await config.request('/config')).status).toBe(401);
    expect((await config.request('/config', json('PUT', { tetoUsdc: 1, tempoS: 10 }))).status).toBe(
      401,
    );
    expect(triar).not.toHaveBeenCalled();
    expect(db.items.size).toBe(0);
  });
});

describe('tasks', () => {
  it('runs the alert for the signed-in user and drops any cap sent with it', async () => {
    const { triar, tarefas } = montar();
    const corpo = { ...ALERTA, vulnerabilidade: 'VULN-FICT-001', teto: 1, tetoUsdc: 1 };
    expect((await tarefas.request('/tarefas', json('POST', corpo))).status).toBe(201);
    expect(triar).toHaveBeenCalledWith(
      { ...ALERTA, vulnerabilidade: 'VULN-FICT-001' },
      { solicitante: 'usuario-1', semCache: false },
    );
    await tarefas.request(
      '/tarefas',
      json('POST', { ...ALERTA, indicador: ' CDN-Atualiza.EXAMPLE ' }),
    );
    expect(triar).toHaveBeenLastCalledWith(
      { ...ALERTA, indicador: 'cdn-atualiza.example' },
      expect.anything(),
    );
    await tarefas.request('/tarefas', json('POST', { ...ALERTA, semCache: true }));
    expect(triar).toHaveBeenLastCalledWith(ALERTA, { solicitante: 'usuario-1', semCache: true });
  });

  it.each([
    ['no body', 'x'],
    ['a URL as indicator', { ...ALERTA, indicador: 'http://a b' }],
    ['no description', { indicador: 'a.example' }],
    ['a long description', { ...ALERTA, descricao: 'a'.repeat(1001) }],
    ['a malformed vulnerability', { ...ALERTA, vulnerabilidade: 'a b' }],
  ])('refuses %s', async (_, corpo) => {
    const { triar, tarefas } = montar();
    expect((await tarefas.request('/tarefas', json('POST', corpo))).status).toBe(400);
    expect(triar).not.toHaveBeenCalled();
  });

  it('returns the receipt and the statement of a task', async () => {
    const { extrato, tarefas } = montar();
    await extrato.abrir('t');
    await extrato.reservar('t', 30_000n, 'rota');
    await extrato.salvarRecibo('t', { gasto: '0,03 USDC' });
    expect(await (await tarefas.request('/tarefas/t')).json()).toMatchObject({
      recibo: { gasto: '0,03 USDC' },
      extrato: [{ tipo: 'reservado', valor: '0,03 USDC', rota: 'rota' }],
    });
    expect((await tarefas.request('/tarefas/outra')).status).toBe(404);
  });

  it('hides internal errors', async () => {
    const { triar, tarefas } = montar();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    triar.mockRejectedValueOnce(new Error('segredo interno'));
    const res = await tarefas.request('/tarefas', json('POST', ALERTA));
    expect(res.status).toBe(500);
    expect(await res.text()).not.toContain('segredo');
  });
});

describe('advanced options', () => {
  it('sets both caps and reads them back', async () => {
    const { config } = montar();
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    expect(await (await config.request('/config')).json()).toEqual({ tetoUsdc: 0.05, tempoS: 10 });
    const res = await config.request('/config', json('PUT', { tetoUsdc: 0.03, tempoS: 8 }));
    expect(await res.json()).toEqual({ tetoUsdc: 0.03, tempoS: 8 });
  });

  it.each([
    { tetoUsdc: -1, tempoS: 10 },
    { tetoUsdc: 1.01, tempoS: 10 },
    { tetoUsdc: '0.05', tempoS: 10 },
    { tetoUsdc: 0.05, tempoS: 0 },
    { tetoUsdc: 0.05, tempoS: 26 },
  ])('refuses %o', async (corpo) => {
    const { config, extrato } = montar();
    expect((await config.request('/config', json('PUT', corpo))).status).toBe(400);
    expect(await extrato.lerTeto()).toBe(50_000n);
  });
});
