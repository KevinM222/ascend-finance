import { describe, expect, it } from "vitest";
import { applySlippage, deadlineFromNow, fmt, fmtFeePips, getAmountOut, parseAmount } from "@/lib/format";

describe("format helpers", () => {
  it("parses user amounts safely", () => {
    expect(parseAmount("1.5", 6)).toBe(1_500_000n);
    expect(parseAmount("0.0000001", 6)).toBeUndefined(); // too many decimals
    expect(parseAmount("-1", 18)).toBeUndefined();
    expect(parseAmount("abc", 18)).toBeUndefined();
    expect(parseAmount("", 18)).toBeUndefined();
    expect(parseAmount(".", 18)).toBeUndefined();
  });

  it("formats with thousands separators", () => {
    expect(fmt(1_234_567_890_000n, 6)).toBe("1,234,567.89");
    expect(fmt(undefined, 6)).toBe("—");
    expect(fmt(10n ** 18n, 18)).toBe("1");
  });

  it("applies slippage in bps and rejects silly values", () => {
    expect(applySlippage(10_000n, 50)).toBe(9_950n);
    expect(() => applySlippage(1n, 6_000)).toThrow();
  });

  it("deadline is minutes from now in unix seconds", () => {
    expect(deadlineFromNow(20, 1_700_000_000_000)).toBe(1_700_001_200n);
  });

  it("getAmountOut mirrors AscendDEX (1 WETH into 1000 WETH / 2M USDC pool at 0.30%)", () => {
    const out = getAmountOut(10n ** 18n, 1000n * 10n ** 18n, 2_000_000n * 10n ** 6n, 3_000n);
    // matches the Solidity unit test expectation (~1994 USDC)
    expect(Number(out) / 1e6).toBeCloseTo(1992.0, 0);
    expect(getAmountOut(0n, 1n, 1n, 3_000n)).toBe(0n);
expect(getAmountOut(10n ** 18n, 1000n * 10n ** 18n, 2_000_000n * 10n ** 6n, 1_000_000n)).toBe(0n);
  });
  it("fmtFeePips formats volatile, discounted, and 0.008% stable fees", () => {
    expect(fmtFeePips(3_000n)).toBe("0.30%");
    expect(fmtFeePips(2_250n)).toBe("0.225%");
    expect(fmtFeePips(1_500n)).toBe("0.15%");
    expect(fmtFeePips(80n)).toBe("0.008%");
    expect(fmtFeePips(0n)).toBe("0%");
    expect(fmtFeePips(undefined)).toBe("—");
  });
});
