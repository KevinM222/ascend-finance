import { fmt } from "./format";
import type { FeeMode } from "./ccip";

/** Why the bridge send button is disabled (undefined = ready). Pure so it is unit-testable. */
export function bridgeBlocker(p: {
  amount?: bigint;
  ascBalance?: bigint;
  fee?: bigint;
  feeMode: FeeMode;
  nativeBalance?: bigint;
  linkBalance?: bigint;
  rateLimitTokens?: bigint;
  rateLimitEnabled?: boolean;
  badRecipient: boolean;
  nativeSymbol: string;
}): string | undefined {
  if (p.badRecipient) return "Enter a valid recipient address (or leave it empty to receive at your own address).";
  if (!p.amount) return "Enter an amount to see the fee quote.";
  if (p.ascBalance !== undefined && p.amount > p.ascBalance) return "Amount is more than your ASC balance.";
  if (p.rateLimitEnabled && p.rateLimitTokens !== undefined && p.amount > p.rateLimitTokens)
    return "Amount is above the bridge's current rate-limit capacity. Try a smaller amount or wait for it to refill.";
  if (p.fee === undefined) return "Waiting for the CCIP fee quote…";
  if (p.feeMode === "native") {
    const short = nativeFeeShortfall(p.fee, p.nativeBalance, p.nativeSymbol);
    if (short) return short + " You can also pay the fee in LINK.";
  }
  if (p.feeMode === "link" && p.linkBalance !== undefined && p.fee > p.linkBalance)
    return `Not enough LINK to pay the CCIP fee. Get testnet LINK at faucets.chain.link or pay in ${p.nativeSymbol}.`;
  return undefined;
}


/** Message when the wallet cannot cover a CCIP msg.value fee (gas sponsorship does not pay this). */
export function nativeFeeShortfall(fee: bigint | undefined, balance: bigint | undefined, nativeSymbol: string): string | undefined {
  if (fee === undefined || balance === undefined) return undefined;
  if (fee <= balance) return undefined;
  return `This step needs ${fmt(fee, 18, 6)} test ${nativeSymbol} for Chainlink's cross-chain fee; your wallet has ${fmt(balance, 18, 6)}. A gas sponsor covers network gas, not this fee.`;
}
