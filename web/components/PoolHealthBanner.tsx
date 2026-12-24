"use client";

import { fmtDriftPct, poolHealth, widensGap, DRIFT_GUARD_BPS, DRIFT_WARN_BPS } from "@/lib/poolHealth";

/**
 * /swap pool-health banner for the selected pair. Read-only and non-blocking: while data loads it shows a quiet
 * placeholder, and it never disables anything by itself (the page decides about the swap button).
 */
export function PoolHealthBanner({ loading, hasPool, guarded, drift, same, pair, noFeedsOnChain }: {
  loading: boolean;
  hasPool: boolean;
  guarded: boolean;
  drift: number | undefined;
  same: boolean;
  pair: string;
  noFeedsOnChain: boolean;
}) {
  if (same) return null;
  const h = poolHealth({ loading, hasPool, guarded, drift });
  if (h.level === "empty") return null; // the "no pool yet" note covers this
  const base = "mb-3 flex flex-wrap items-start gap-x-2 gap-y-1 rounded-xl border px-3 py-2 text-xs leading-relaxed sm:text-sm";
  if (h.level === "loading") {
    return (
      <div className={`${base} border-line bg-white/[0.02] text-slate`} role="status" aria-live="polite" data-testid="pool-health" data-level="loading">
        <span className="inline-block h-2 w-2 translate-y-1 animate-pulse rounded-full bg-slate/60" aria-hidden="true" />
        <span>Checking {pair} against Chainlink…</span>
      </div>
    );
  }
  if (h.level === "unguarded") {
    return (
      <div className={`${base} border-line bg-white/[0.02] text-slate`} role="status" data-testid="pool-health" data-level="unguarded">
        <span className="rounded-full border border-line px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide">Unguarded</span>
        <span>
          {noFeedsOnChain
            ? `${pair}: no Chainlink price feeds on this network, so there is no oracle drift to track.`
            : `${pair}: not oracle-guarded (ASC has no Chainlink feed), so there is no oracle drift to track.`}
        </span>
      </div>
    );
  }
  const bps = h.bps ?? 0;
  const pct = fmtDriftPct(bps);
  if (h.level === "sync") {
    return (
      <div className={`${base} items-center border-mint/30 bg-mint/[0.06] text-mint`} role="status" data-testid="pool-health" data-level="sync" data-bps={bps}>
        <span className="inline-block h-2 w-2 rounded-full bg-mint" aria-hidden="true" />
        <span>
          {pair} in sync with Chainlink <span className="font-mono">({pct})</span>
        </span>
      </div>
    );
  }
  if (h.level === "warn") {
    return (
      <div className={`${base} border-warn/50 bg-warn/15 text-warn`} role="status" aria-live="polite" data-testid="pool-health" data-level="warn" data-bps={bps}>
        <span aria-hidden="true">⚠</span>
        <span>
          <strong className="font-semibold">{pair} price is off the Chainlink oracle by {pct.replace(/^[+−]/, "")}.</strong>{" "}
          Past {DRIFT_WARN_BPS / 100}%, this trade may get worse execution than the oracle price. Check the quote before you swap.
        </span>
      </div>
    );
  }
  const widening = widensGap(bps);
  return (
    <div className={`${base} border-danger/60 bg-danger/15 text-danger`} role="alert" data-testid="pool-health" data-level="blocked" data-bps={bps}>
      <span aria-hidden="true">⛔</span>
      <span>
        <strong className="font-semibold">{pair} is {pct.replace(/^[+−]/, "")} away from Chainlink, beyond the {DRIFT_GUARD_BPS / 100}% price guard.</strong>{" "}
        {widening
          ? "Swaps in this direction will revert until the pool is rebalanced. "
          : "Swaps in this direction move the pool back toward Chainlink and are still allowed; the other direction reverts. "}
        The pool needs a rebalance.
      </span>
    </div>
  );
}
