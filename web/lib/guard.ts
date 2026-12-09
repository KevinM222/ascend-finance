/** Pool-vs-Chainlink drift helpers for the Swap page (pure; unit-tested). */

/** The DEX reverts a swap that moves the pool price further from Chainlink once it is beyond this. Matches the contract default (300 bps). */
export const GUARD_BPS = 300;

/**
 * Drift of the pool price of `in` (priced in `out`) vs the Chainlink-implied price, in basis points.
 * Positive = the pool pays MORE `out` per `in` than Chainlink says (so selling `in` pushes it further away).
 * Prices are USD per whole token, 1e18-scaled (the DEX oracle adapters' `getPrice()`).
 */
export function driftBps(i: {
  reserveIn: bigint; reserveOut: bigint; decimalsIn: number; decimalsOut: number; priceIn18: bigint; priceOut18: bigint;
}): number | undefined {
  const { reserveIn, reserveOut, decimalsIn, decimalsOut, priceIn18, priceOut18 } = i;
  if (reserveIn <= 0n || reserveOut <= 0n || priceIn18 <= 0n || priceOut18 <= 0n) return undefined;
  // pool: (rOut/10^dOut) / (rIn/10^dIn); oracle: pIn/pOut. Compare with integer maths (1e18 resolution).
  const poolScaled = (reserveOut * 10n ** BigInt(decimalsIn) * 10n ** 18n) / (reserveIn * 10n ** BigInt(decimalsOut));
  const oracleScaled = (priceIn18 * 10n ** 18n) / priceOut18;
  if (oracleScaled === 0n) return undefined;
  return Number(((poolScaled - oracleScaled) * 10_000n) / oracleScaled);
}

export type GuardState =
  | { kind: "unguarded" }
  | { kind: "ok"; bps: number }
  | { kind: "warn"; bps: number; harmful: boolean }
  | { kind: "blocked"; bps: number };

/**
 * Classify what the user should be told. `bps` from driftBps (in→out direction). Selling `in` when drift is positive
 * (or negative) moves the pool price the wrong way and is blocked once |drift| passes the guard.
 */
export function classifyGuard(bps: number | undefined, guarded: boolean): GuardState {
  if (!guarded || bps === undefined) return { kind: "unguarded" };
  const abs = Math.abs(bps);
  const harmful = bps > 0; // selling `in` into a pool that already overpays for it widens the gap
  if (abs > GUARD_BPS && harmful) return { kind: "blocked", bps };
  if (abs > GUARD_BPS * 0.5) return { kind: "warn", bps, harmful };
  return { kind: "ok", bps };
}
