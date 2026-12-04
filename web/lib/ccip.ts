import { concat, encodeAbiParameters, zeroAddress, type Address, type Hex } from "viem";
import type { SupportedChainId } from "./chains";
import { baseSepolia, polygonAmoy } from "viem/chains";

/** Client.GENERIC_EXTRA_ARGS_V2_TAG = bytes4(keccak256("CCIP EVMExtraArgsV2")) */
export const GENERIC_EXTRA_ARGS_V2_TAG: Hex = "0x181dcf10";

/** Mirrors Client._argsToBytes(GenericExtraArgsV2{gasLimit, allowOutOfOrderExecution}). */
export function encodeExtraArgsV2(gasLimit: bigint, allowOutOfOrderExecution: boolean): Hex {
  return concat([
    GENERIC_EXTRA_ARGS_V2_TAG,
    encodeAbiParameters([{ type: "uint256" }, { type: "bool" }], [gasLimit, allowOutOfOrderExecution]),
  ]);
}

export interface EVM2AnyMessage {
  receiver: Hex;
  data: Hex;
  tokenAmounts: readonly { token: Address; amount: bigint }[];
  feeToken: Address;
  extraArgs: Hex;
}

/** How the user pays the CCIP fee. The user always pays it; Ascend never subsidises fees. */
export type FeeMode = "native" | "link";

/**
 * Token-only CCIP message for bridging ASC to `receiver` on the destination chain.
 * `feeToken` = zero address pays the fee in the source chain's native gas token (ETH on Base,
 * POL on Polygon) — the default; pass the LINK address to pay in LINK instead.
 * The user calls the Chainlink router directly — no Ascend contract ever holds the tokens.
 */
export function buildAscTransferMessage(token: Address, amount: bigint, receiver: Address, feeToken: Address = zeroAddress): EVM2AnyMessage {
  return {
    receiver: encodeAbiParameters([{ type: "address" }], [receiver]),
    data: "0x",
    tokenAmounts: [{ token, amount }],
    feeToken,
    extraArgs: encodeExtraArgsV2(0n, true), // no receiver execution => gasLimit 0
  };
}

/**
 * ASC uses burn & mint pools with no bridge fee taken from the amount, so the recipient gets
 * exactly what is sent. The CCIP fee is charged separately, in native gas or LINK.
 */
export function receivedAmount(sent: bigint): bigint {
  return sent;
}

/**
 * Typical delivery time, dominated by source-chain finality (Chainlink docs: Base ≈ 18 min,
 * Polygon PoS ≈ 17 min to finality). The CCIP latency API has no testnet data for these lanes yet,
 * so these are labelled estimates, not commitments.
 */
export const ESTIMATED_ARRIVAL: Record<SupportedChainId, { minutes: [number, number]; note: string }> = {
  [baseSepolia.id]: { minutes: [20, 30], note: "Waits for Base Sepolia finality (~18 min), then Chainlink delivers on Polygon Amoy." },
  [polygonAmoy.id]: { minutes: [20, 30], note: "Waits for Polygon Amoy finality (~17 min), then Chainlink delivers on Base Sepolia." },
};

export function etaLabel(source: SupportedChainId): string {
  const [a, b] = ESTIMATED_ARRIVAL[source].minutes;
  return `about ${a}–${b} min`;
}
