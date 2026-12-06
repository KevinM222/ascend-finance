import { trimUnits } from "./format";

/** Swap helpers (pure; unit-tested). */

/** Price impact of selling `amountIn` into a constant-product pool, in basis points (ignores fee). */
export function priceImpactBps(amountIn: bigint, reserveIn: bigint): number {
  if (amountIn <= 0n || reserveIn <= 0n) return 0;
  return Number((amountIn * 10_000n) / (reserveIn + amountIn));
}

/** Show a red warning (and require an extra confirm) at or above this impact. */
export const IMPACT_WARN_BPS = 1_500; // 15%
/** Block the swap at or above this impact. */
export const IMPACT_BLOCK_BPS = 5_000; // 50%

export type ImpactTier = "ok" | "warn" | "block";

export function impactTier(impactBps: number): ImpactTier {
  if (impactBps >= IMPACT_BLOCK_BPS) return "block";
  if (impactBps >= IMPACT_WARN_BPS) return "warn";
  return "ok";
}

/**
 * After flipping the pair, put the previous "you receive" estimate into "you pay",
 * capped to the new input token's balance. Never keep the raw typed number (it is in
 * the other token's units). If there is no estimate, clear the field.
 */
export function flipPayAmount(quoteOut: bigint | undefined, outDecimals: number, outBalance?: bigint): string {
  if (quoteOut === undefined || quoteOut === 0n) return "";
  const capped = outBalance !== undefined && quoteOut > outBalance ? outBalance : quoteOut;
  if (capped === 0n) return "";
  return trimUnits(capped, outDecimals, outDecimals);
}

export type SwapCheck = { ok: true } | { ok: false; reason: "balance" | "pool" | "impact"; impactBps?: number };

/** Cheap client-side checks run before the on-chain simulation. */
export function checkSwapInputs(i: { amountIn?: bigint; balance?: bigint; reserveIn?: bigint; reserveOut?: bigint }): SwapCheck {
  const { amountIn, balance, reserveIn, reserveOut } = i;
  if (!amountIn) return { ok: true };
  if (balance !== undefined && amountIn > balance) return { ok: false, reason: "balance" };
  if (reserveIn !== undefined && reserveOut !== undefined && (reserveIn === 0n || reserveOut === 0n)) return { ok: false, reason: "pool" };
  const impactBps = reserveIn !== undefined ? priceImpactBps(amountIn, reserveIn) : 0;
  if (impactBps >= IMPACT_BLOCK_BPS) return { ok: false, reason: "impact", impactBps };
  return { ok: true };
}
