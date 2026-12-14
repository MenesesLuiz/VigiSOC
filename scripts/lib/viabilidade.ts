/** Monthly numbers in US$, with 1 USDC = US$ 1. */
export interface Custos {
  /** Monthly cost that does not depend on sales (data licence, for example). */
  readonly fixo: number;
  /** AWS cost of one sale. */
  readonly variavel: number;
}

/** CDP facilitator: 1,000 settlements a month for free, then US$ 0.001 each. */
const FRANQUIA = 1_000;
const TARIFA = 0.001;
export const liquidacaoCdp = (vendas: number): number => Math.max(vendas - FRANQUIA, 0) * TARIFA;

export function mesDoVendedor(vendas: number, preco: number, { fixo, variavel }: Custos) {
  const custos = { liquidacao: liquidacaoCdp(vendas), aws: vendas * variavel, dados: fixo };
  const custo = custos.liquidacao + custos.aws + custos.dados;
  const receita = vendas * preco;
  return {
    receita,
    ...custos,
    resultado: receita - custo,
    /** Price per query at which this volume pays for itself. */
    precoDeEquilibrio: custo / vendas,
  };
}

/** Sales a month at which the price pays for everything. */
export function vendasDeEquilibrio(preco: number, { fixo, variavel }: Custos): number {
  const semTarifa = fixo / (preco - variavel);
  if (semTarifa <= FRANQUIA) return Math.ceil(semTarifa);
  return Math.ceil((fixo - FRANQUIA * TARIFA) / (preco - variavel - TARIFA));
}
