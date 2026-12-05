/** Turns wallet / RPC / contract errors into short, actionable messages for users. */
export function humanizeError(err: unknown): string | undefined {
  if (!err) return undefined;
  const e = err as { shortMessage?: string; message?: string; name?: string; cause?: unknown };
  const raw = `${e.name ?? ""} ${e.shortMessage ?? ""} ${e.message ?? ""} ${String((e.cause as { message?: string })?.message ?? "")}`;
  const t = raw.toLowerCase();
  if (/user (rejected|denied)|rejected the request|user cancelled/.test(t)) return "You cancelled the request in your wallet. Nothing was sent.";
  if (/insufficient funds|exceeds the balance of the account|gas required exceeds/.test(t))
    return "Not enough gas token in your wallet for this transaction (plus network fee). Top up from a testnet faucet.";
  if (/chain mismatch|does not match the target chain|switch.*chain|unrecognized chain/.test(t))
    return "Your wallet is on a different network. Switch networks in your wallet and try again.";
  if (/tokenratelimitreached|tokenmaxcapacityexceeded|aggregate.*rate|ratelimit/.test(t))
    return "This amount is above the bridge's current rate limit. Try a smaller amount or wait for the limit to refill.";
  if (/insufficientoutput|slippage|minamountout|insufficient_output/.test(t))
    return "Price moved beyond your slippage limit. Try again or allow a little more slippage.";
  if (/oracledeviation/.test(t)) return "This swap would push the pool price too far from the Chainlink price, so it was blocked to protect you.";
  if (/expired|deadline/.test(t)) return "The transaction deadline passed before it was mined. Please try again.";
  if (/erc20insufficientallowance|insufficient allowance/.test(t)) return "Approval missing or too small. Approve the token first.";
  if (/erc20insufficientbalance|transfer amount exceeds balance/.test(t)) return "Your token balance is too low for this amount.";
  if (/stakeage|tooyoung/.test(t)) return "Your stake needs to be at least 24h old for the fee discount.";
  if (/http request failed|fetch failed|network error|timeout/.test(t)) return "Couldn't reach the network RPC. Check your connection and try again.";
  return e.shortMessage ?? "Something went wrong. Check the details in your wallet or the block explorer.";
}
