import { describe, expect, it } from "vitest";
import { fmtUsd, poolDepthUsd } from "@/lib/depth";

describe("poolDepthUsd", () => {
  it("doubles the priced side", () => {
    expect(poolDepthUsd({ reserveA: 100n * 10n ** 18n, decimalsA: 18, reserveB: 10n ** 16n, decimalsB: 18, usdB: 1500 })).toBeCloseTo(30);
  });
  it("uses USDC when present", () => {
    expect(poolDepthUsd({ reserveA: 500_000000n, decimalsA: 6, usdA: 1, reserveB: 1n, decimalsB: 18 })).toBe(1000);
  });
  it("is undefined without a price", () => {
    expect(poolDepthUsd({ reserveA: 1n, decimalsA: 18, reserveB: 1n, decimalsB: 18 })).toBeUndefined();
  });
  it("formats", () => {
    expect(fmtUsd(0.5)).toBe("$0.50");
    expect(fmtUsd(12.345)).toBe("$12.35");
    expect(fmtUsd(1023)).toBe("$1,023");
    expect(fmtUsd(25_500)).toBe("$25.5k");
    expect(fmtUsd(undefined)).toBe("—");
  });
});
