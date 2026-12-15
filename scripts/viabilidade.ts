// Economic viability of POST /threat-intel/veredito on Base Mainnet, at two monthly volumes.
// A simulation: it makes no payment and no AWS call. Sources and assumptions are in
// docs/evidencias/09-viabilidade.md.
// Usage: npm run viabilidade
import { mesDoVendedor, vendasDeEquilibrio } from './lib/viabilidade.js';

const PRECO = 0.03;
const VOLUMES = [2_000, 20_000];

// AWS price list, us-east-1, 2026-12-10 to 14, without free tiers.
const AWS = {
  apiPorChamada: 1 / 1e6,
  lambdaPorChamada: 0.2 / 1e6,
  lambdaArmPorGbS: 0.0000133334,
  logPorGb: 0.5,
  escritaDynamo: 0.625 / 1e6,
  leituraDynamo: 0.125 / 1e6,
  kmsAssinatura: 0.15 / 10_000,
  kmsChavePorMes: 1,
  haikuEntrada: 1.1 / 1e6,
  haikuSaida: 5.5 / 1e6,
};
const lambda = (segundos: number, gb: number) => segundos * gb * AWS.lambdaArmPorGbS;

// One sale is two calls: the one that gets the 402 and the paid one.
const vendedor = {
  fixo: 99, // assumption: licence of a commercial reputation source
  variavel:
    2 * (AWS.apiPorChamada + AWS.lambdaPorChamada) +
    lambda(3, 0.25) + // assumption, above the 1.6 s average measured per sale
    (4 / 1e6) * AWS.logPorGb, // assumption: 4 kB of logs
};

// Measured on CloudWatch during the third KPI run: 40 alerts, from start to finish.
const MEDIDO = {
  alertas: 40,
  vereditos: 19,
  compras: 43,
  consultasUsdc: 0.85,
  tokensEntrada: 141_171,
  tokensSaida: 9_186,
  lambdaS: 144.3,
  escritas: 497,
  leituras: 84.5,
};
const m = MEDIDO;
const comprador = {
  consultas: m.consultasUsdc / m.alertas,
  inferencia: (m.tokensEntrada * AWS.haikuEntrada + m.tokensSaida * AWS.haikuSaida) / m.alertas,
  assinaturas: (m.compras * AWS.kmsAssinatura) / m.alertas,
  aws:
    (lambda(m.lambdaS, 1) + m.escritas * AWS.escritaDynamo + m.leituras * AWS.leituraDynamo) /
      m.alertas +
    AWS.apiPorChamada +
    AWS.lambdaPorChamada,
};

const usd = (v: number, casas = 2) => v.toFixed(casas);
console.log(
  `Vendedor, a ${String(PRECO)} USDC por consulta (custo AWS por venda: ${usd(vendedor.variavel, 6)})`,
);
console.table(
  VOLUMES.map((vendas) => {
    const r = mesDoVendedor(vendas, PRECO, vendedor);
    return {
      vendas,
      receita: usd(r.receita),
      liquidacao: usd(r.liquidacao),
      aws: usd(r.aws),
      dados: usd(r.dados),
      resultado: usd(r.resultado),
      precoDeEquilibrio: usd(r.precoDeEquilibrio, 4),
    };
  }),
);
for (const fixo of [25, 99, 500]) {
  const vendas = vendasDeEquilibrio(PRECO, { ...vendedor, fixo });
  console.log(`Dados a US$ ${String(fixo)}/mês: equilíbrio em ${String(vendas)} vendas`);
}

const porAlerta = Object.values(comprador).reduce((s, v) => s + v, 0);
console.log(`\nComprador, por alerta: US$ ${usd(porAlerta, 4)}`);
console.table(
  VOLUMES.map((vereditos) => {
    const alertas = Math.round((vereditos * m.alertas) / m.vereditos);
    const mes = (v: number) => usd(v * alertas);
    return {
      vereditos,
      alertas,
      consultas: mes(comprador.consultas),
      inferencia: mes(comprador.inferencia),
      custodia: usd(comprador.assinaturas * alertas + AWS.kmsChavePorMes),
      aws: mes(comprador.aws),
      total: usd(porAlerta * alertas + AWS.kmsChavePorMes),
    };
  }),
);

// Settling on our own instead: measured gas of a verdict purchase, Base Mainnet on 2026-12-14.
const ETH_USD = 1_422.33;
const l2 = 85_728 * 0.006e-9 * ETH_USD;
const l1 = 8_094_517_598e-18 * ETH_USD;
console.log(
  `\nLiquidação própria: US$ ${usd(l2 + l1, 6)} por venda (L2 ${usd(l2, 6)} + L1 ${usd(l1, 6)})`,
);
