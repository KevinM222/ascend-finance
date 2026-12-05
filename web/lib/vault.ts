/**
 * Withdraw planning for the ERC-4626 vault. Pure functions so the rules are unit-tested and the UI
 * never sends a transaction that is certain to revert (smart wallets surface that as the opaque
 * "failed to estimate gas for user operation" popup).
 *
 * Why this exists: the vault floors share maths (OZ v5, 6 decimals offset) and Aave rounds down, so
 * `maxWithdraw` is typically 1 base unit BELOW what was deposited (deposit 5,000 → withdrawable
 * 4,999.999999). Typing the deposited amount into `withdraw(assets)` therefore reverts with
 * ERC4626ExceededMaxWithdraw. "Max" must redeem shares instead of asking for an exact asset amount.
 */

/** Amounts within this many base units (1e-5 USDC) above `maxWithdraw` are treated as "all of it". */
export const ROUNDING_DUST = 10n;

export type WithdrawPlan =
  | { kind: "none"; reason?: "no-position" | "no-liquidity" | "over-max" }
  | { kind: "withdraw"; assets: bigint }
  | { kind: "redeem"; shares: bigint };

export function planWithdraw(i: {
  amount?: bigint;
  shares?: bigint;
  maxWithdraw?: bigint;
  maxRedeem?: bigint;
}): WithdrawPlan {
  const { amount, shares, maxWithdraw, maxRedeem } = i;
  if (shares === undefined || maxWithdraw === undefined || maxRedeem === undefined) return { kind: "none" };
  if (shares === 0n) return { kind: "none", reason: "no-position" };
  if (maxWithdraw === 0n || maxRedeem === 0n) return { kind: "none", reason: "no-liquidity" };
  if (amount === undefined || amount === 0n) return { kind: "none" };
  if (amount > maxWithdraw + ROUNDING_DUST) return { kind: "none", reason: "over-max" };
  // "All of it" (typed exactly the max, or within rounding dust of it): redeem the shares, which
  // also leaves no dust shares behind. Only possible when every share is currently redeemable.
  if (amount + ROUNDING_DUST >= maxWithdraw && maxRedeem === shares) return { kind: "redeem", shares };
  return { kind: "withdraw", assets: amount > maxWithdraw ? maxWithdraw : amount };
}
