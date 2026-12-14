import type { Acao } from '../../buyer/src/agente.js';
import { FEED } from '../../seller/src/dados.js';

export interface AlertaRotulado {
  readonly id: string;
  readonly gabarito: 'inofensivo' | 'ataque';
  readonly situacao: string;
  readonly indicador: string;
  readonly descricao: string;
  readonly vulnerabilidade?: string;
}

export interface Decisao {
  readonly id: string;
  readonly gabarito: AlertaRotulado['gabarito'];
  readonly situacao: string;
  readonly acao: Acao;
  /** Test USDC. */
  readonly gasto: number;
  readonly tempoMs?: number;
}

/** The receipt writes amounts as "0,05 USDC". */
export const valorUsdc = (texto: string): number => Number.parseFloat(texto.replace(',', '.'));

const caso = ({ id, gabarito, situacao }: AlertaRotulado) => ({ id, gabarito, situacao });

/** Starting point: what an overloaded first-line analyst does. */
export const escalarTudo = (alertas: readonly AlertaRotulado[]): Decisao[] =>
  alertas.map((a) => ({ ...caso(a), acao: 'escalar', gasto: 0 }));

/**
 * Cheapest supplier only. It also gets the free list of approved destinations, so the comparison
 * does not credit the agent for free data. Computed from the seller's own table, without paying:
 * the answer for each indicator is fixed.
 */
export const soFeed = (
  alertas: readonly AlertaRotulado[],
  aprovados: readonly string[],
): Decisao[] =>
  alertas.map((a) => {
    if (aprovados.includes(a.indicador)) return { ...caso(a), acao: 'ignorar', gasto: 0 };
    const reputacao = FEED[a.indicador]?.reputacao;
    const acao =
      reputacao === 'malicioso' ? 'bloquear' : reputacao === 'benigno' ? 'ignorar' : 'escalar';
    return { ...caso(a), acao, gasto: 0.01 };
  });

/** The two main KPIs stay apart: one "accuracy" number could hide a missed attack. */
export function resumir(decisoes: readonly Decisao[]) {
  const conta = (gabarito: string, acao?: Acao) =>
    decisoes.filter((d) => d.gabarito === gabarito && (!acao || d.acao === acao)).length;
  const tempos = decisoes.flatMap((d) => d.tempoMs ?? []).sort((a, b) => a - b);
  const meio = tempos.length / 2;
  return {
    inofensivos: conta('inofensivo'),
    descartados: conta('inofensivo', 'ignorar'),
    bloqueiosIndevidos: conta('inofensivo', 'bloquear'),
    ataques: conta('ataque'),
    ataquesPassaram: conta('ataque', 'ignorar'),
    ataquesBloqueados: conta('ataque', 'bloquear'),
    paraAnalista: decisoes.filter((d) => d.acao === 'escalar').length,
    gasto: Math.round(decisoes.reduce((s, d) => s + d.gasto, 0) * 100) / 100,
    ...(tempos.length > 0 && {
      tempoMedianoMs: Math.round(
        ((tempos[Math.ceil(meio) - 1] ?? 0) + (tempos[Math.floor(meio)] ?? 0)) / 2,
      ),
      tempoPiorMs: tempos.at(-1) ?? 0,
    }),
  };
}
