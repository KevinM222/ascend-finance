import { describe, expect, it } from "vitest";
import { checkSwapInputs, flipPayAmount, impactTier, IMPACT_WARN_BPS, IMPACT_BLOCK_BPS, priceImpactBps } from "../lib/swap";
import { humanizeError, isRevertError } from "../lib/errors";

describe("swap input checks", () => {
  it("computes price impact against the pool's input reserve", () => {
    expect(priceImpactBps(1_000_000n, 3_000_000n)).toBe(2500); // 1 of a 3 USDC pool: 25%
    expect(priceImpactBps(0n, 3_000_000n)).toBe(0);
    expect(priceImpactBps(5n, 0n)).toBe(0);
  });
  it("flags a balance shortfall before any wallet popup", () => {
    expect(checkSwapInputs({ amountIn: 5n, balance: 4n })).toEqual({ ok: false, reason: "balance" });
  });
  it("flags missing pools and absurd impact", () => {
    expect(checkSwapInputs({ amountIn: 1n, balance: 10n, reserveIn: 0n, reserveOut: 0n })).toEqual({ ok: false, reason: "pool" });
    expect(checkSwapInputs({ amountIn: 9_000_000n, balance: 99_000_000n, reserveIn: 3_000_000n, reserveOut: 1n })).toMatchObject({ ok: false, reason: "impact" });
  });
  it("passes sane swaps and unknown (loading) state", () => {
    expect(checkSwapInputs({ amountIn: 1_000n, balance: 5_000n, reserveIn: 1_000_000n, reserveOut: 1_000_000n })).toEqual({ ok: true });
    expect(checkSwapInputs({ amountIn: 1_000n })).toEqual({ ok: true });
    expect(checkSwapInputs({})).toEqual({ ok: true });
  });
});

describe("error messages for what smart wallets showed as 'failed to estimate gas for user operation'", () => {
  it("explains the oracle guard with the way out", () => {
    const m = humanizeError({ shortMessage: 'The contract function "swapExactIn" reverted with the following reason: OracleDeviation(1, 2)' });
    expect(m).toMatch(/Chainlink/);
    expect(m).toMatch(/opposite direction/);
  });
  it("explains ERC-4626 withdraw limits", () => {
    expect(humanizeError({ message: "ERC4626ExceededMaxWithdraw(0xda66, 5000000000, 0)" })).toMatch(/Max|deposit first/i);
    expect(humanizeError({ message: "ERC4626ExceededMaxRedeem(...)" })).toMatch(/withdraw/i);
  });
  it("translates the Coinbase bundler gas-estimation failure", () => {
    expect(humanizeError({ message: "failed to estimate gas for user operation: useroperation reverted: execution reverted" })).toMatch(/smart wallet could not simulate/i);
  });
  it("only treats contract reverts (not RPC failures) as blocking", () => {
    expect(isRevertError({ shortMessage: 'The contract function "withdraw" reverted with custom error ...' })).toBe(true);
    expect(isRevertError({ shortMessage: "HTTP request failed." })).toBe(false);
    expect(isRevertError(undefined)).toBe(false);
  });
});


describe("flipPayAmount (do not keep the raw number after flipping tokens)", () => {
  it("moves the receive estimate into you-pay, in the output token's decimals", () => {
    // 0.000746 WETH (18 decimals) — what Kevin should have seen, not "1"
    expect(flipPayAmount(746000000000000n, 18)).toBe("0.000746");
  });
  it("caps to the user's new-input balance when the estimate is larger", () => {
    expect(flipPayAmount(10n * 10n ** 18n, 18, 746000000000000n)).toBe("0.000746");
  });
  it("clears the field when there is no estimate", () => {
    expect(flipPayAmount(undefined, 18)).toBe("");
    expect(flipPayAmount(0n, 6)).toBe("");
  });
});

describe("price-impact tiers", () => {
  it("warns at 15% and blocks at 50%", () => {
    expect(impactTier(1_499)).toBe("ok");
    expect(impactTier(IMPACT_WARN_BPS)).toBe("warn");
    expect(impactTier(4_999)).toBe("warn");
    expect(impactTier(IMPACT_BLOCK_BPS)).toBe("block");
  });
  it("treats a 50%+ impact as a blocking checkSwapInputs reason", () => {
    // 5 USDC into a 3 USDC reserve is 62.5%
    expect(checkSwapInputs({ amountIn: 5_000_000n, balance: 20_000_000n, reserveIn: 3_000_000n, reserveOut: 1n })).toMatchObject({ ok: false, reason: "impact" });
    expect(priceImpactBps(5_000_000n, 3_000_000n)).toBeGreaterThanOrEqual(IMPACT_BLOCK_BPS);
  });
});
