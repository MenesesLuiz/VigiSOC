import { describe, expect, it } from 'vitest';
import { usdc } from '../../buyer/src/extrato.js';
import {
  escalarTudo,
  resumir,
  soFeed,
  valorUsdc,
  type AlertaRotulado,
  type Decisao,
} from '../lib/comparacao.js';

const alerta = (indicador: string, gabarito: AlertaRotulado['gabarito']): AlertaRotulado => ({
  id: indicador,
  gabarito,
  situacao: 'teste',
  indicador,
  descricao: 'teste',
});
const alertas = [
  alerta('aprovado.example', 'inofensivo'),
  alerta('198.51.100.23', 'inofensivo'), // feed: benign
  alerta('203.0.113.10', 'ataque'), // feed: malicious
  alerta('192.0.2.77', 'inofensivo'), // feed: suspicious
  alerta('cdn-atualiza.example', 'ataque'), // not in the feed
];

describe('baseline strategies', () => {
  it('escalating everything discards nothing and misses nothing', () => {
    expect(resumir(escalarTudo(alertas))).toMatchObject({
      inofensivos: 3,
      descartados: 0,
      ataquesPassaram: 0,
      paraAnalista: 5,
      gasto: 0,
    });
  });

  it('feed only: closes what the feed knows, escalates the rest, pays for all but approved ones', () => {
    const decisoes = soFeed(alertas, ['aprovado.example']);
    expect(decisoes.map((d) => d.acao)).toEqual([
      'ignorar',
      'ignorar',
      'bloquear',
      'escalar',
      'escalar',
    ]);
    expect(resumir(decisoes).gasto).toBe(0.04);
  });
});

describe('summary', () => {
  it('reads the amount the way the receipt writes it', () => {
    expect(valorUsdc(usdc(50_000n))).toBe(0.05);
  });

  const d = (gabarito: Decisao['gabarito'], acao: Decisao['acao'], tempoMs: number): Decisao => ({
    id: 'x',
    situacao: 'teste',
    gabarito,
    acao,
    gasto: 0.03,
    tempoMs,
  });

  it('counts a missed attack and a wrong block on their own', () => {
    expect(
      resumir([
        d('ataque', 'ignorar', 100),
        d('inofensivo', 'bloquear', 300),
        d('inofensivo', 'ignorar', 200),
      ]),
    ).toMatchObject({
      descartados: 1,
      bloqueiosIndevidos: 1,
      ataquesPassaram: 1,
      gasto: 0.09,
      tempoMedianoMs: 200,
      tempoPiorMs: 300,
    });
  });

  it('averages the two middle times when the count is even', () => {
    expect(resumir([d('ataque', 'escalar', 100), d('ataque', 'escalar', 400)]).tempoMedianoMs).toBe(
      250,
    );
  });
});
