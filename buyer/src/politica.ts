import type { PaymentRequirements } from '@x402/core/types';
import { getAddress, isAddressEqual, type Address } from 'viem';

export const REDE = 'eip155:84532';
export const USDC_BASE_SEPOLIA: Address = '0x036CbD53842c5426634e7929541eC2318f3dCF7e';

/** What the buyer agreed to pay before seeing the 402: decided by the backend, never by the model. */
export interface PagamentoEsperado {
  /** Seller addresses this buyer pays (allowlist). */
  readonly destinatarios: readonly Address[];
  /** Atomic USDC units (6 decimals) already reserved for this purchase. */
  readonly valor: bigint;
}

/** Returns why the 402 must not be signed, or null when it matches what was reserved. */
export function motivoParaNaoAssinar(
  req: PaymentRequirements,
  esperado: PagamentoEsperado,
): string | null {
  if (req.scheme !== 'exact') return `esquema ${req.scheme} não aceito`;
  if (req.network !== REDE) return `rede ${req.network} não é a Base Sepolia`;
  if (!isAddr(req.asset) || !isAddressEqual(req.asset, USDC_BASE_SEPOLIA))
    return `ativo ${req.asset} não é USDC`;
  if (
    !isAddr(req.payTo) ||
    !esperado.destinatarios.some((d) => isAddressEqual(d, req.payTo as Address))
  ) {
    return `destinatário ${req.payTo} fora da allowlist`;
  }
  if (!/^\d+$/.test(req.amount) || BigInt(req.amount) !== esperado.valor) {
    return `valor ${req.amount} diferente do reservado (${esperado.valor.toString()})`;
  }
  return null;
}

function isAddr(value: string): value is Address {
  try {
    getAddress(value);
    return true;
  } catch {
    return false;
  }
}
