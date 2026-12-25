import { describe, expect, it } from "vitest";
import {
  ASC_TOTAL_SUPPLY, checkSupply, chainDriftStatus, DRIFT_GUARD_BPS, DRIFT_WARN_BPS, fmtDriftPct, poolDriftAbsBps, poolHealth, supplySummary, widensGap,
} from "@/lib/poolHealth";
import { driftBps } from "@/lib/guard";
import { laneHealth, type LaneState } from "@/lib/laneHealth";

const e18 = 10n ** 18n;

/** Pool with USDC (6dp, $1) and WETH (18dp, $1,500) whose WETH side is scaled so the pool is `bps` off the oracle. */
function pool(bps: number) {
  // price of USDC in WETH: pool = rWeth/rUsdc. Choose rUsdc so pool/oracle - 1 = bps.
  const rUsdc = 1_000_000_000000n;
  const oracleWethPerUsdc = 1 / 1500;
  const rWeth = BigInt(Math.round(1_000_000 * oracleWethPerUsdc * (1 + bps / 10_000) * 1e18));
  return { reserveIn: rUsdc, reserveOut: rWeth, decimalsIn: 6, decimalsOut: 18, priceIn18: e18, priceOut18: 1500n * e18 };
}

describe("thresholds", () => {
  it("match the health check / DEX guard", () => {
    expect(DRIFT_WARN_BPS).toBe(150);
    expect(DRIFT_GUARD_BPS).toBe(300);
  });
});

describe("drift math matches scripts/health_check.py", () => {
  it("is ~0 for a pool at the oracle price", () => {
    expect(Math.abs(driftBps(pool(0))!)).toBeLessThanOrEqual(1);
  });
  for (const b of [50, 120, 150, 200, 299, 300, 301, 450, -150, -300, -420]) {
    it(`reports about ${b} bps`, () => {
      const d = driftBps(pool(b))!;
      expect(Math.abs(d - b)).toBeLessThanOrEqual(1);
    });
  }
  it("flips sign when the pair is flipped, same magnitude", () => {
    const p = pool(200);
    const fwd = driftBps(p)!;
    const rev = driftBps({ reserveIn: p.reserveOut, reserveOut: p.reserveIn, decimalsIn: 18, decimalsOut: 6, priceIn18: p.priceOut18, priceOut18: p.priceIn18 })!;
    expect(fwd).toBeGreaterThan(0);
    expect(rev).toBeLessThan(0);
    expect(Math.abs(Math.abs(fwd) - Math.abs(rev))).toBeLessThanOrEqual(6);
  });
  it("poolDriftAbsBps is direction independent", () => {
    const p = pool(-220);
    const a = poolDriftAbsBps({ reserveA: p.reserveIn, reserveB: p.reserveOut, decimalsA: 6, decimalsB: 18, priceA18: p.priceIn18, priceB18: p.priceOut18 })!;
    const b = poolDriftAbsBps({ reserveA: p.reserveOut, reserveB: p.reserveIn, decimalsA: 18, decimalsB: 6, priceA18: p.priceOut18, priceB18: p.priceIn18 })!;
    expect(Math.abs(a - 220)).toBeLessThanOrEqual(1);
    expect(Math.abs(a - b)).toBeLessThanOrEqual(8);
  });
  it("returns undefined for a zero oracle price", () => {
    expect(driftBps({ ...pool(0), priceOut18: 0n })).toBeUndefined();
  });
});

describe("poolHealth (swap banner)", () => {
  const base = { loading: false, hasPool: true, guarded: true };
  it("loading while data is missing", () => {
    expect(poolHealth({ ...base, loading: true, hasPool: false, drift: undefined }).level).toBe("loading");
    expect(poolHealth({ ...base, loading: true, drift: undefined }).level).toBe("loading");
  });
  it("empty pool", () => expect(poolHealth({ ...base, hasPool: false, drift: undefined }).level).toBe("empty"));
  it("unguarded pairs (ASC, Robinhood) never show drift", () => {
    expect(poolHealth({ ...base, guarded: false, drift: 500 }).level).toBe("unguarded");
    expect(poolHealth({ ...base, guarded: false, drift: undefined }).level).toBe("unguarded");
  });
  it("in sync below 150 bps, either sign", () => {
    expect(poolHealth({ ...base, drift: 0 }).level).toBe("sync");
    expect(poolHealth({ ...base, drift: 149 }).level).toBe("sync");
    expect(poolHealth({ ...base, drift: -149 }).level).toBe("sync");
  });
  it("amber from 150 to 300 bps inclusive", () => {
    for (const d of [150, 200, 300, -150, -300]) expect(poolHealth({ ...base, drift: d }).level).toBe("warn");
  });
  it("red above 300 bps and keeps the signed drift", () => {
    expect(poolHealth({ ...base, drift: 301 })).toEqual({ level: "blocked", bps: 301 });
    expect(poolHealth({ ...base, drift: -450 })).toEqual({ level: "blocked", bps: -450 });
  });
  it("only the direction that widens the gap is blocked by the guard", () => {
    expect(widensGap(350)).toBe(true);
    expect(widensGap(-350)).toBe(false);
  });
  it("formats signed drift as percent", () => {
    expect(fmtDriftPct(126)).toBe("+1.26%");
    expect(fmtDriftPct(-33)).toBe("−0.33%");
    expect(fmtDriftPct(0)).toBe("0.00%");
  });
});

describe("chainDriftStatus (dashboard)", () => {
  it("unguarded when a chain has no guarded pools", () => {
    expect(chainDriftStatus([], { loading: false, failed: false }).kind).toBe("unguarded");
  });
  it("loading / unavailable", () => {
    expect(chainDriftStatus(undefined, { loading: true, failed: false }).kind).toBe("loading");
    expect(chainDriftStatus(undefined, { loading: false, failed: true }).kind).toBe("unavailable");
  });
  it("worst guarded pool decides the status", () => {
    const pools = [{ pair: "USDC/WETH", absBps: 90 }, { pair: "USDC/X", absBps: 170 }];
    expect(chainDriftStatus(pools, { loading: false, failed: false })).toMatchObject({ kind: "warn", worst: { pair: "USDC/X" } });
    expect(chainDriftStatus([{ pair: "a", absBps: 301 }], { loading: false, failed: false }).kind).toBe("blocked");
    expect(chainDriftStatus([{ pair: "a", absBps: 121 }], { loading: false, failed: false }).kind).toBe("sync");
  });
});

describe("supplySummary", () => {
  it("sums known supplies and counts missing reads", () => {
    const s = supplySummary([6n * e18, 4n * e18, undefined]);
    expect(s).toEqual({ total: 10n * e18, known: 2, missing: 1 });
  });
  it("ASC total is 10M", () => expect(ASC_TOTAL_SUPPLY).toBe(10_000_000n * e18));
});

describe("laneHealth", () => {
  const full = { tokens: 100_000n * e18, isEnabled: true, capacity: 100_000n * e18 };
  const lane = (to: number, over: Partial<LaneState> = {}): LaneState => ({ to, configured: true, outbound: full, inbound: full, ...over });
  const opts = { loading: false, failed: false };
  it("ok when all lanes configured and buckets full", () => {
    expect(laneHealth([lane(1), lane(2)], opts)).toMatchObject({ kind: "ok", configured: 2, expected: 2, minOutboundFill: 1 });
  });
  it("fail when an expected lane is missing on the token pool", () => {
    expect(laneHealth([lane(1), lane(2, { configured: false })], opts)).toMatchObject({ kind: "fail", configured: 1 });
  });
  it("warn when a lane's outbound allowance is nearly used up", () => {
    const low = { ...full, tokens: 5_000n * e18 };
    expect(laneHealth([lane(1), lane(2, { outbound: low })], opts)).toMatchObject({ kind: "warn", lowOutbound: 1 });
  });
  it("disabled buckets are not counted as capacity limits", () => {
    const off = { tokens: 0n, isEnabled: false, capacity: 0n };
    expect(laneHealth([lane(1, { outbound: off, inbound: off })], opts)).toMatchObject({ kind: "ok", minOutboundFill: undefined });
  });
  it("loading, unavailable, none", () => {
    expect(laneHealth(undefined, { loading: true, failed: false }).kind).toBe("loading");
    expect(laneHealth(undefined, opts).kind).toBe("unavailable");
    expect(laneHealth([lane(1)], { loading: false, failed: true }).kind).toBe("unavailable");
    expect(laneHealth([], opts).kind).toBe("none");
    expect(laneHealth([lane(1, { configured: undefined })], opts).kind).toBe("unavailable");
  });
});

describe("checkSupply", () => {
  const t = (n: bigint) => ({ total: n, known: 7, missing: 0 });
  it("matches exactly 10M", () => expect(checkSupply(t(ASC_TOTAL_SUPPLY), true).kind).toBe("match"));
  it("treats a small shortfall as ASC in transit over CCIP", () => {
    expect(checkSupply(t(ASC_TOTAL_SUPPLY - 100n * 10n ** 18n), true)).toEqual({ kind: "inTransit", gap: 100n * 10n ** 18n });
  });
  it("flags a surplus or a big shortfall as a mismatch", () => {
    expect(checkSupply(t(ASC_TOTAL_SUPPLY + 1n), true).kind).toBe("mismatch");
    expect(checkSupply(t(ASC_TOTAL_SUPPLY - 20_000n * 10n ** 18n), true).kind).toBe("mismatch");
  });
  it("pending until settled, partial when a chain is unreadable", () => {
    expect(checkSupply(t(ASC_TOTAL_SUPPLY), false).kind).toBe("pending");
    expect(checkSupply({ total: 1n, known: 6, missing: 1 }, true)).toEqual({ kind: "partial", missing: 1 });
  });
});
