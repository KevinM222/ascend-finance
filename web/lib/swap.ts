/** Swap helpers (pure; unit-tested). */

/** Price impact of selling `amountIn` into a constant-product pool, in basis points (ignores fee). */
export function priceImpactBps(amountIn: bigint, reserveIn: bigint): number {
  if (amountIn <= 0n || reserveIn <= 0n) return 0;
  return Number((amountIn * 10_000n) / (reserveIn + amountIn));
}

export type SwapCheck = { ok: true } | { ok: false; reason: "balance" | "pool" | "impact"; impactBps?: number };

/** Cheap client-side checks run before the on-chain simulation. */
export function checkSwapInputs(i: { amountIn?: bigint; balance?: bigint; reserveIn?: bigint; reserveOut?: bigint }): SwapCheck {
  const { amountIn, balance, reserveIn, reserveOut } = i;
  if (!amountIn) return { ok: true };
  if (balance !== undefined && amountIn > balance) return { ok: false, reason: "balance" };
  if (reserveIn !== undefined && reserveOut !== undefined && (reserveIn === 0n || reserveOut === 0n)) return { ok: false, reason: "pool" };
  const impactBps = reserveIn !== undefined ? priceImpactBps(amountIn, reserveIn) : 0;
  if (impactBps > 5_000) return { ok: false, reason: "impact", impactBps };
  return { ok: true };
}
