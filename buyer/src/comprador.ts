import type { ClientEvmSigner } from '@x402/evm';
import { ExactEvmScheme } from '@x402/evm/exact/client';
import { decodePaymentResponseHeader, wrapFetchWithPayment, x402Client } from '@x402/fetch';
import type { Address } from 'viem';
import type { Extrato } from './extrato.js';
import { motivoParaNaoAssinar, REDE } from './politica.js';

export interface Oferta {
  readonly rota: string;
  /** Catalog price, e.g. "$0.02". */
  readonly preco: string;
}

export interface Comprador {
  readonly extrato: Extrato;
  readonly signer: ClientEvmSigner;
  readonly sellerUrl: string;
  /** Seller addresses this buyer pays. */
  readonly destinatarios: readonly Address[];
  readonly catalogo: readonly Oferta[];
  readonly fetch?: typeof fetch;
}

export type Compra =
  | { status: 'comprado'; dados: unknown; valor: bigint; transacao: string }
  | { status: 'bloqueado'; motivo: string }
  | { status: 'falhou'; motivo: string };

/** Second barrier after the per-task cap: no single payment above this, whatever the catalog says. */
const MAXIMO_POR_PAGAMENTO = '$0.10';

/**
 * Buys one paid route for a task. The amount is reserved in the ledger before any request, and the
 * 402 is only signed if network, asset, recipient and amount match that reservation exactly.
 */
export async function comprar(
  c: Comprador,
  tarefaId: string,
  rota: string,
  params: Parametros = {},
): Promise<Compra> {
  const reserva = await reservarCompra(c, tarefaId, rota);
  return 'status' in reserva ? reserva : pagarCompra(c, reserva, params);
}

interface Parametros {
  query?: Record<string, string>;
  body?: unknown;
}
export interface CompraReservada {
  readonly tarefaId: string;
  readonly rota: string;
  readonly reservaId: string;
  readonly valor: bigint;
}

/** Phase 1: reserve the catalog price. Run these in order so the cap decides which purchases fit. */
export async function reservarCompra(
  c: Comprador,
  tarefaId: string,
  rota: string,
): Promise<CompraReservada | { status: 'bloqueado'; motivo: string }> {
  const oferta = c.catalogo.find((o) => o.rota === rota);
  if (!oferta) return { status: 'bloqueado', motivo: `rota ${rota} fora do catálogo` };
  const valor = precoAtomico(oferta.preco);
  const reserva = await c.extrato.reservar(tarefaId, valor, rota);
  if (!reserva.ok) return { status: 'bloqueado', motivo: reserva.motivo };
  return { tarefaId, rota, reservaId: reserva.reservaId, valor };
}

/** Phase 2: pay a reserved purchase. Independent reservations can be paid in parallel. */
export async function pagarCompra(
  c: Comprador,
  { tarefaId, rota, reservaId, valor }: CompraReservada,
  params: Parametros = {},
): Promise<Compra> {
  let recusa = null as string | null; // set inside the hook, read after the request
  let assinado = false as boolean;
  const client = new x402Client()
    .setSpendControls({ maxAmountPerPayment: MAXIMO_POR_PAGAMENTO })
    .register(REDE, new ExactEvmScheme(c.signer))
    .onBeforePaymentCreation(({ selectedRequirements }) => {
      recusa = motivoParaNaoAssinar(selectedRequirements, {
        destinatarios: c.destinatarios,
        valor,
      });
      return Promise.resolve(recusa ? { abort: true as const, reason: recusa } : undefined);
    })
    .onAfterPaymentCreation(() => {
      assinado = true;
      return Promise.resolve();
    });

  // No answer is not proof of no payment: only a final failure gives the money back to the cap.
  const devolver = (semCobranca: boolean, motivo: string) =>
    semCobranca
      ? c.extrato.liberar(tarefaId, reservaId, valor, motivo)
      : c.extrato.marcarPendente(tarefaId, reservaId, valor, motivo);

  const [metodo = 'GET', caminho = ''] = rota.split(' ');
  const url = new URL(caminho, c.sellerUrl);
  for (const [k, v] of Object.entries(params.query ?? {})) url.searchParams.set(k, v);

  try {
    const res = await wrapFetchWithPayment(c.fetch ?? fetch, client)(url, {
      method: metodo,
      ...(params.body === undefined
        ? {}
        : { body: JSON.stringify(params.body), headers: { 'content-type': 'application/json' } }),
    });
    const comprovante = res.headers.get('PAYMENT-RESPONSE');
    const liquidacao = comprovante ? decodePaymentResponseHeader(comprovante) : null;
    if (!res.ok || !liquidacao?.success) {
      const motivo = `seller respondeu HTTP ${String(res.status)} sem liquidação${motivoDaFalha(liquidacao, res)}`;
      const falhaFinal = liquidacao
        ? !liquidacao.success && liquidacao.errorReason !== 'settlement_pending'
        : res.status === 402;
      await devolver(falhaFinal || !assinado, motivo);
      return { status: 'falhou', motivo };
    }
    await c.extrato.confirmar(tarefaId, reservaId, valor, liquidacao.transaction);
    return {
      status: 'comprado',
      dados: await res.json(),
      valor,
      transacao: liquidacao.transaction,
    };
  } catch (error) {
    const motivo = recusa ?? (error instanceof Error ? error.message : String(error));
    await devolver(!assinado, motivo);
    return recusa ? { status: 'bloqueado', motivo } : { status: 'falhou', motivo };
  }
}

/** Why the settlement failed (PAYMENT-RESPONSE) or the payment was refused (repeated 402). */
function motivoDaFalha(
  liquidacao: { errorReason?: string; errorMessage?: string } | null,
  res: Response,
): string {
  const daLiquidacao = [liquidacao?.errorReason, liquidacao?.errorMessage].filter(Boolean);
  if (daLiquidacao.length > 0) return `: ${daLiquidacao.join(', ')}`;
  const header = res.headers.get('PAYMENT-REQUIRED');
  if (!header) return '';
  try {
    const { error } = JSON.parse(Buffer.from(header, 'base64').toString()) as { error?: string };
    return error ? `: ${error}` : '';
  } catch {
    return '';
  }
}

/** "$0.02" → 20000n (USDC has 6 decimals). */
export function precoAtomico(preco: string): bigint {
  const m = /^\$(\d+)(?:\.(\d{1,6}))?$/.exec(preco);
  if (!m) throw new Error(`preço inválido: ${preco}`);
  return BigInt(m[1] ?? '0') * 1_000_000n + BigInt((m[2] ?? '').padEnd(6, '0'));
}
