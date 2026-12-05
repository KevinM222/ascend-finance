import { describe, expect, it } from "vitest";
import { ROUNDING_DUST, planWithdraw } from "../lib/vault";

const USDC = 1_000_000n;
// What the live vault reports right after depositing 5,000 USDC: floors leave 1 base unit less.
const after5000 = { shares: 4_999_999_900_000n * 1000n, maxWithdraw: 5_000n * USDC - 1n };

describe("planWithdraw (regression: withdraw reverted for a wallet with no shares / exact-deposit amount)", () => {
  it("never sends when the wallet has no vault shares (Kevin's case: ERC4626ExceededMaxWithdraw)", () => {
    expect(planWithdraw({ amount: 5_000n * USDC, shares: 0n, maxWithdraw: 0n, maxRedeem: 0n })).toEqual({ kind: "none", reason: "no-position" });
  });

  it("waits (no reason shown) while reads are loading", () => {
    expect(planWithdraw({ amount: 1n, shares: undefined, maxWithdraw: undefined, maxRedeem: undefined })).toEqual({ kind: "none" });
  });

  it("has nothing to plan without an amount", () => {
    expect(planWithdraw({ shares: after5000.shares, maxWithdraw: after5000.maxWithdraw, maxRedeem: after5000.shares })).toEqual({ kind: "none" });
    expect(planWithdraw({ amount: 0n, shares: after5000.shares, maxWithdraw: after5000.maxWithdraw, maxRedeem: after5000.shares })).toEqual({ kind: "none" });
  });

  it("typing the full deposit (1 unit above maxWithdraw) redeems all shares instead of reverting", () => {
    const plan = planWithdraw({ amount: 5_000n * USDC, ...after5000, maxRedeem: after5000.shares });
    expect(plan).toEqual({ kind: "redeem", shares: after5000.shares });
  });

  it("Max (exactly maxWithdraw) also redeems all shares, leaving no dust", () => {
    expect(planWithdraw({ amount: after5000.maxWithdraw, ...after5000, maxRedeem: after5000.shares })).toEqual({ kind: "redeem", shares: after5000.shares });
  });

  it("partial withdrawals use withdraw(assets)", () => {
    expect(planWithdraw({ amount: 100n * USDC, ...after5000, maxRedeem: after5000.shares })).toEqual({ kind: "withdraw", assets: 100n * USDC });
  });

  it("rejects amounts clearly above the max", () => {
    expect(planWithdraw({ amount: after5000.maxWithdraw + ROUNDING_DUST + 1n, ...after5000, maxRedeem: after5000.shares })).toEqual({ kind: "none", reason: "over-max" });
  });

  it("when the market is short on cash (maxRedeem < shares) never redeems all; caps to maxWithdraw", () => {
    const plan = planWithdraw({ amount: after5000.maxWithdraw, shares: after5000.shares, maxWithdraw: 1_000n * USDC, maxRedeem: after5000.shares / 5n });
    expect(plan).toEqual({ kind: "none", reason: "over-max" });
    expect(planWithdraw({ amount: 1_000n * USDC, shares: after5000.shares, maxWithdraw: 1_000n * USDC, maxRedeem: after5000.shares / 5n })).toEqual({ kind: "withdraw", assets: 1_000n * USDC });
  });

  it("reports no-liquidity when shares exist but nothing can be withdrawn", () => {
    expect(planWithdraw({ amount: 1n, shares: 5n, maxWithdraw: 0n, maxRedeem: 0n })).toEqual({ kind: "none", reason: "no-liquidity" });
  });
});
