import type { ConverseCommandInput, ConverseCommandOutput } from '@aws-sdk/client-bedrock-runtime';
import { describe, expect, it } from 'vitest';
import { OFERTAS } from '../../seller/src/app.js';
import { VEREDITOS } from '../../seller/src/dados.js';
import { triar, type Agente, type Converse } from '../src/agente.js';
import { cenario } from './helpers.js';

interface Uso {
  name: string;
  input: Record<string, unknown>;
}

/** One scripted model turn that calls the given tools. */
const turno = (...usos: Uso[]) =>
  ({
    output: {
      message: {
        role: 'assistant',
        content: usos.map((u, i) => ({
          toolUse: { toolUseId: `${u.name}-${String(i)}`, name: u.name, input: u.input },
        })),
      },
    },
    stopReason: 'tool_use',
    $metadata: {},
  }) as unknown as ConverseCommandOutput;

const comprar = (oferta: string, consulta: string) => ({
  name: 'comprar',
  input: { oferta, consulta, porque: 'teste' },
});
const responder = (acao: string, prioridade = 'alta', confianca = 0.9) => ({
  name: 'responder',
  input: { acao, prioridade, confianca, motivo: 'teste' },
});

const NOVO = 'cdn-atualiza.example';
const alerta = (vulnerabilidade?: string) => ({
  indicador: NOVO,
  descricao: 'Servidor de arquivos conectou em um domínio visto pela primeira vez hoje',
  ...(vulnerabilidade && { vulnerabilidade }),
});

interface Opcoes {
  teto?: bigint;
  tempoMs?: number;
  /** Fake clock: each model call advances it by this many ms. */
  passoMs?: number;
  falha?: Error;
}

async function montar(turnos: ConverseCommandOutput[], o: Opcoes = {}) {
  const { c, signTypedData } = await cenario({ teto: o.teto ?? 50_000n, abrir: false });
  if (o.tempoMs) await c.extrato.definirTetoTempo(o.tempoMs);
  let relogio = 0;
  const chamadas: ConverseCommandInput[] = [];
  const converse: Converse = (input) => {
    chamadas.push(structuredClone(input));
    relogio += o.passoMs ?? 0;
    if (o.falha) return Promise.reject(o.falha);
    const proximo = turnos.shift();
    return proximo ? Promise.resolve(proximo) : Promise.reject(new Error('sem roteiro'));
  };
  const a: Agente = {
    converse,
    modelId: 'modelo-de-teste',
    comprador: c,
    catalogo: OFERTAS,
    allowlist: ['atualizacoes.antivirus-cliente.example'],
    ...(o.passoMs !== undefined && { agora: () => relogio }),
  };
  return { a, chamadas, signTypedData };
}

describe('triar', () => {
  it('closes an approved destination for free, without calling the model', async () => {
    const { a, chamadas } = await montar([]);
    const recibo = await triar(a, {
      indicador: 'Atualizacoes.Antivirus-Cliente.example',
      descricao: 'x',
    });
    expect(recibo).toMatchObject({ caminho: 'allowlist', gasto: '0,00 USDC', compras: [] });
    expect(recibo.recomendacao.acao).toBe('ignorar');
    expect(chamadas).toHaveLength(0);
  });

  it('buys the live verdict for a new domain, recommends blocking and caches it', async () => {
    const { a, chamadas } = await montar([
      turno(comprar('veredito', NOVO)),
      turno(responder('bloquear')),
    ]);
    const recibo = await triar(a, alerta());
    expect(recibo).toMatchObject({ caminho: 'agente', gasto: '0,03 USDC', turnos: 2 });
    expect(recibo.recomendacao).toMatchObject({ acao: 'bloquear', inconclusivo: false });
    expect(recibo.compras).toEqual([
      expect.objectContaining({
        oferta: 'veredito',
        status: 'comprado',
        valor: '0,03 USDC',
        transacao: '0xtx',
      }),
    ]);
    // The model saw the catalog first, then the paid data marked as supplier data.
    expect(JSON.stringify(chamadas[0]?.messages)).toContain(
      'não cobre indicadores vistos pela primeira vez hoje',
    );
    expect(JSON.stringify(chamadas[1]?.messages)).toContain('dados_do_fornecedor');

    const deNovo = await triar(a, alerta());
    expect(deNovo).toMatchObject({ caminho: 'cache', gasto: '0,00 USDC' });
    expect(deNovo.recomendacao.acao).toBe('bloquear');
    expect(chamadas).toHaveLength(2);

    // Asked to ignore the cache, it goes back to the model and the caps.
    expect((await triar(a, alerta(), { semCache: true })).caminho).toBe('agente');
  });

  it.each([
    ['weak benign verdict', 'fraco.example', ['veredito'], 'escalar'],
    ['malicious verdict', NOVO, ['veredito'], 'escalar'],
    ['no data at all', 'sem-dados.example', ['veredito'], 'escalar'],
    ['suspicious in the feed', '192.0.2.77', ['feed'], 'escalar'],
    ['nothing bought', NOVO, [], 'escalar'],
    ['strong benign verdict', 'relatorios-nuvem.example', ['veredito'], 'ignorar'],
    ['benign in the feed', '198.51.100.23', ['feed'], 'ignorar'],
    ['benign verdict over a suspicious feed', '192.0.2.77', ['feed', 'veredito'], 'ignorar'],
  ])('lets the model ignore an alert only with paid evidence: %s', async (_, ip, ofertas, acao) => {
    VEREDITOS['fraco.example'] = {
      veredito: 'benigno',
      confianca: 0.55,
      familia: null,
      primeiraVez: '2026-12-14',
    };
    const { a } = await montar([
      ...(ofertas.length > 0 ? [turno(...ofertas.map((o) => comprar(o, ip)))] : []),
      turno(responder('ignorar', 'baixa')),
    ]);
    const { recomendacao } = await triar(a, { indicador: ip, descricao: 'x' });
    expect(recomendacao.acao).toBe(acao);
    if (acao === 'escalar') expect(recomendacao.motivo).toMatch(/^Escalado por regra/);
  });

  it('does not accept evidence about another indicator', async () => {
    const { a } = await montar([
      turno(comprar('veredito', 'relatorios-nuvem.example')),
      turno(responder('ignorar', 'baixa')),
    ]);
    expect((await triar(a, alerta())).recomendacao.acao).toBe('escalar');
  });

  it('with a 0.03 cap, buys the verdict and blocks the exploitation check before signing', async () => {
    const { a, signTypedData } = await montar(
      [
        turno(comprar('veredito', NOVO), comprar('exploracao', 'VULN-FICT-001')),
        turno(responder('bloquear')),
      ],
      { teto: 30_000n },
    );
    const recibo = await triar(a, alerta('VULN-FICT-001'));
    expect(recibo.compras.map((c) => [c.oferta, c.status])).toEqual([
      ['veredito', 'comprado'],
      ['exploracao', 'bloqueado'],
    ]);
    expect(recibo.compras[1]?.detalhe).toMatch(/teto insuficiente/);
    expect(recibo.gasto).toBe('0,03 USDC');
    expect(signTypedData).toHaveBeenCalledOnce();
  });

  it('with enough budget, pays both purchases of the same turn', async () => {
    const { a, signTypedData } = await montar([
      turno(comprar('veredito', NOVO), comprar('exploracao', 'VULN-FICT-001')),
      turno(responder('bloquear', 'critica')),
    ]);
    const recibo = await triar(a, alerta('VULN-FICT-001'));
    expect(recibo.gasto).toBe('0,05 USDC');
    expect(signTypedData).toHaveBeenCalledTimes(2);
  });

  it('refuses a purchase that does not fit the time left', async () => {
    const { a, signTypedData } = await montar(
      [turno(comprar('veredito', NOVO)), turno(responder('escalar', 'media', 0.5))],
      { tempoMs: 3_000, passoMs: 1_000 },
    );
    const recibo = await triar(a, alerta());
    expect(recibo.compras[0]?.status).toBe('bloqueado');
    expect(recibo.compras[0]?.detalhe).toMatch(/não cabe no prazo/);
    expect(recibo.recomendacao).toMatchObject({ acao: 'escalar', inconclusivo: true });
    expect(signTypedData).not.toHaveBeenCalled();
  });

  it('does not pay for data that would arrive too late to be used', async () => {
    // 1000 ms gone, 4000 left: the 1500 ms verdict plus settlement fits, the model's answer does not.
    const { a, signTypedData } = await montar(
      [turno(comprar('veredito', NOVO)), turno(responder('escalar', 'media', 0.5))],
      { tempoMs: 5_000, passoMs: 1_000 },
    );
    expect((await triar(a, alerta())).compras[0]?.detalhe).toMatch(/não cabe no prazo/);
    expect(signTypedData).not.toHaveBeenCalled();
  });

  it('answers "inconclusive, escalate" when the time cap runs out', async () => {
    const { a } = await montar([turno(comprar('feed', NOVO))], { tempoMs: 1_000, passoMs: 1_000 });
    const recibo = await triar(a, alerta());
    expect(recibo.recomendacao).toMatchObject({ acao: 'escalar', inconclusivo: true });
    expect(recibo.recomendacao.motivo).toMatch(/teto de tempo esgotado/);
  });

  it.each(['AbortError', 'TimeoutError'])(
    'treats a model call cut by the deadline (%s) as inconclusive',
    async (name) => {
      const timeout = Object.assign(new Error('aborted'), { name });
      const { a } = await montar([], { falha: timeout });
      const recibo = await triar(a, alerta());
      expect(recibo.recomendacao).toMatchObject({
        acao: 'escalar',
        inconclusivo: true,
        motivo: 'inconclusivo: teto de tempo esgotado',
      });
    },
  );

  it('answers back malformed tool calls and still escalates if the model never decides', async () => {
    const { a, chamadas } = await montar([
      turno({ name: 'comprar', input: { oferta: 'veredito' } }, comprar('premium', NOVO)),
      {
        output: { message: { role: 'assistant', content: [{ text: 'não sei' }] } },
        $metadata: {},
      } as ConverseCommandOutput,
    ]);
    const recibo = await triar(a, alerta());
    expect(JSON.stringify(chamadas[1]?.messages)).toContain('fora do catálogo');
    expect(recibo.recomendacao).toMatchObject({ acao: 'escalar', inconclusivo: true });
    expect(recibo.gasto).toBe('0,00 USDC');
  });
});
