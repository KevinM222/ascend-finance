import { describe, expect, it } from "vitest";
import { classifyGuard, driftBps } from "@/lib/guard";

const e18 = 10n ** 18n;

describe("driftBps", () => {
  it("is ~0 when the pool matches the oracle (USDC 6dp / WETH 18dp)", () => {
    // oracle: 1 WETH = $1,500 -> 1 USDC = 1/1500 WETH. Pool: 1500 USDC / 1 WETH.
    const d = driftBps({ reserveIn: 1500_000000n, reserveOut: e18, decimalsIn: 6, decimalsOut: 18, priceIn18: e18, priceOut18: 1500n * e18 });
    expect(d).toBe(0);
  });
  it("is positive when the pool pays more out-token than the oracle says", () => {
    const d = driftBps({ reserveIn: 1455_000000n, reserveOut: e18, decimalsIn: 6, decimalsOut: 18, priceIn18: e18, priceOut18: 1500n * e18 });
    expect(d).toBeGreaterThan(300);
    expect(d).toBeLessThan(312);
  });
  it("is negative when the pool pays less", () => {
    const d = driftBps({ reserveIn: 1545_000000n, reserveOut: e18, decimalsIn: 6, decimalsOut: 18, priceIn18: e18, priceOut18: 1500n * e18 });
    expect(d).toBeLessThan(-250);
  });
  it("returns undefined for empty pools or missing prices", () => {
    expect(driftBps({ reserveIn: 0n, reserveOut: 1n, decimalsIn: 18, decimalsOut: 18, priceIn18: e18, priceOut18: e18 })).toBeUndefined();
    expect(driftBps({ reserveIn: 1n, reserveOut: 1n, decimalsIn: 18, decimalsOut: 18, priceIn18: 0n, priceOut18: e18 })).toBeUndefined();
  });
});

describe("classifyGuard", () => {
  it("is unguarded without feeds", () => {
    expect(classifyGuard(500, false).kind).toBe("unguarded");
    expect(classifyGuard(undefined, true).kind).toBe("unguarded");
  });
  it("ok near the oracle price", () => expect(classifyGuard(40, true).kind).toBe("ok"));
  it("warns past half the guard", () => expect(classifyGuard(-200, true).kind).toBe("warn"));
  it("blocks only the direction that widens the gap", () => {
    expect(classifyGuard(450, true).kind).toBe("blocked");
    expect(classifyGuard(-450, true)).toMatchObject({ kind: "warn", harmful: false });
  });
});
