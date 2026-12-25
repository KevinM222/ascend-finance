import { driftBps, GUARD_BPS } from "./guard";

/** Keeper / health-check threshold: past this the pool is "off oracle" and should be rebalanced (manual; there is no automatic keeper). */
export const DRIFT_WARN_BPS = 150;
/** AscendDEX maxOracleDeviationBps default: past this, swaps that widen the gap revert with OracleDeviation. */
export const DRIFT_GUARD_BPS = GUARD_BPS;

export type PoolHealthLevel = "loading" | "empty" | "unguarded" | "sync" | "warn" | "blocked";

export interface PoolHealth {
  level: PoolHealthLevel;
  /** Signed drift of the pool price of `in` (in `out`) vs Chainlink, bps. */
  bps?: number;
}

/**
 * Pool-health level for the /swap banner and the /dashboard strip (pure; unit-tested).
 * Same thresholds as scripts/health_check.py: warn > 150 bps, guard (fail) > 300 bps.
 * `drift` is the signed value from driftBps for the selected in→out direction.
 */
export function poolHealth(i: { loading: boolean; hasPool: boolean; guarded: boolean; drift: number | undefined }): PoolHealth {
  if (!i.hasPool) return i.loading ? { level: "loading" } : { level: "empty" };
  if (!i.guarded) return { level: "unguarded" };
  if (i.drift === undefined) return i.loading ? { level: "loading" } : { level: "unguarded" };
  const abs = Math.abs(i.drift);
  if (abs > DRIFT_GUARD_BPS) return { level: "blocked", bps: i.drift };
  if (abs >= DRIFT_WARN_BPS) return { level: "warn", bps: i.drift };
  return { level: "sync", bps: i.drift };
}

/**
 * Does a swap in the in→out direction move the pool further from Chainlink?
 * driftBps is positive when the pool pays MORE `out` per `in` than the oracle, so selling `in` widens the gap.
 * Only the widening direction reverts past the guard; swaps that bring the pool back are always allowed.
 */
export function widensGap(bps: number): boolean {
  return bps > 0;
}

/** Signed bps as a short percent string, e.g. +1.26% / -0.33%. */
export function fmtDriftPct(bps: number): string {
  return `${bps > 0 ? "+" : bps < 0 ? "−" : ""}${(Math.abs(bps) / 100).toFixed(2)}%`;
}

export interface PoolDriftInput {
  reserveA: bigint; reserveB: bigint; decimalsA: number; decimalsB: number; priceA18: bigint; priceB18: bigint;
}

/** Absolute drift of one pool (direction-independent magnitude), using the same formula as the health check. */
export function poolDriftAbsBps(p: PoolDriftInput): number | undefined {
  const d = driftBps({
    reserveIn: p.reserveA, reserveOut: p.reserveB, decimalsIn: p.decimalsA, decimalsOut: p.decimalsB, priceIn18: p.priceA18, priceOut18: p.priceB18,
  });
  return d === undefined ? undefined : Math.abs(d);
}

export interface GuardedPool {
  pair: string;
  absBps: number;
}

export type ChainDrift =
  | { kind: "loading" }
  | { kind: "unguarded" }
  | { kind: "sync"; worst: GuardedPool }
  | { kind: "warn"; worst: GuardedPool }
  | { kind: "blocked"; worst: GuardedPool }
  | { kind: "unavailable" };

/** Worst guarded pool on a chain decides its drift status. No guarded pools (e.g. Robinhood, ASC pairs only) = unguarded. */
export function chainDriftStatus(pools: GuardedPool[] | undefined, opts: { loading: boolean; failed: boolean }): ChainDrift {
  if (opts.failed) return { kind: "unavailable" };
  if (!pools) return opts.loading ? { kind: "loading" } : { kind: "unavailable" };
  if (pools.length === 0) return { kind: "unguarded" };
  const worst = pools.reduce((a, b) => (b.absBps > a.absBps ? b : a));
  if (worst.absBps > DRIFT_GUARD_BPS) return { kind: "blocked", worst };
  if (worst.absBps >= DRIFT_WARN_BPS) return { kind: "warn", worst };
  return { kind: "sync", worst };
}

/** Sum ASC totalSupply across chains (pure). Undefined supplies (still loading / failed) are reported separately. */
export function supplySummary(supplies: (bigint | undefined)[]): { total: bigint; known: number; missing: number } {
  let total = 0n;
  let known = 0;
  for (const s of supplies) {
    if (s === undefined) continue;
    total += s;
    known++;
  }
  return { total, known, missing: supplies.length - known };
}

/** ASC total supply across all chains: 10M, minted on the home chain (Amoy). */
export const ASC_TOTAL_SUPPLY = 10_000_000n * 10n ** 18n;

export type SupplyCheck =
  | { kind: "pending" }
  | { kind: "partial"; missing: number }
  | { kind: "match" }
  | { kind: "inTransit"; gap: bigint }
  | { kind: "mismatch"; gap: bigint };

/** Largest shortfall treated as "ASC in transit" (burned on the source, not yet minted on the destination). */
export const IN_TRANSIT_TOLERANCE = 10_000n * 10n ** 18n;

/**
 * Compare the summed supply with 10M. A CCIP bridge burns ASC on the source chain before minting it on the
 * destination, so for a few minutes the sum across chains can be slightly below 10M. A small shortfall is
 * reported as "in transit"; a surplus, or a large shortfall, is a real mismatch.
 */
export function checkSupply(sum: { total: bigint; known: number; missing: number }, allSettled: boolean): SupplyCheck {
  if (!allSettled || sum.known === 0) return { kind: "pending" };
  if (sum.missing > 0) return { kind: "partial", missing: sum.missing };
  if (sum.total === ASC_TOTAL_SUPPLY) return { kind: "match" };
  if (sum.total < ASC_TOTAL_SUPPLY && ASC_TOTAL_SUPPLY - sum.total <= IN_TRANSIT_TOLERANCE) return { kind: "inTransit", gap: ASC_TOTAL_SUPPLY - sum.total };
  return { kind: "mismatch", gap: sum.total > ASC_TOTAL_SUPPLY ? sum.total - ASC_TOTAL_SUPPLY : ASC_TOTAL_SUPPLY - sum.total };
}
