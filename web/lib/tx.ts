/** Shared tx helpers: dropped-hash detection and Polygon Amoy EIP-1559 fee floors. */

export const DROPPED_AFTER_MS = 90_000;
export const DROPPED_AFTER_BLOCKS = 30n;
export const AMOY_CHAIN_ID = 80002;
/** Polygon Amoy regularly sits well above Ethereum-style tips; MetaMask defaults underprice it. */
export const AMOY_MIN_PRIORITY_WEI = 30n * 10n ** 9n; // 30 gwei
export const AMOY_FALLBACK_MAX_FEE_WEI = 400n * 10n ** 9n; // 400 gwei, used if base fee is unknown

export const DROPPED_TX_MESSAGE =
  "This transaction never reached the network (often a fee set too low in your wallet). Nothing was spent. Try again.";

export function isDroppedTx(p: {
  mined: boolean;
  startedAtMs: number;
  nowMs: number;
  startBlock?: bigint;
  nowBlock?: bigint;
}): boolean {
  if (p.mined) return false;
  if (p.nowMs - p.startedAtMs >= DROPPED_AFTER_MS) return true;
  if (p.startBlock !== undefined && p.nowBlock !== undefined && p.nowBlock >= p.startBlock + DROPPED_AFTER_BLOCKS) return true;
  return false;
}

/** EIP-1559 overrides for Amoy writes. maxFee = 2×base + tip (or a 400 gwei fallback). */
export function amoyFeeParams(baseFee?: bigint): { maxPriorityFeePerGas: bigint; maxFeePerGas: bigint } {
  const maxPriorityFeePerGas = AMOY_MIN_PRIORITY_WEI;
  const maxFeePerGas =
    baseFee !== undefined && baseFee > 0n ? baseFee * 2n + maxPriorityFeePerGas : AMOY_FALLBACK_MAX_FEE_WEI;
  return { maxPriorityFeePerGas, maxFeePerGas };
}

/**
 * How much native token to wrap so `needed` wrapped units can be spent.
 * `undefined` if no wrap is useful (already covered, or no native to wrap).
 */
export function wrapAmount(needed?: bigint, wrapped?: bigint, native?: bigint): bigint | undefined {
  if (needed === undefined || wrapped === undefined || native === undefined) return undefined;
  if (needed <= wrapped || native === 0n) return undefined;
  const gap = needed - wrapped;
  return gap <= native ? gap : native;
}
