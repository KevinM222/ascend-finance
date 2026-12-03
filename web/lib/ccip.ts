import { concat, encodeAbiParameters, type Address, type Hex } from "viem";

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

/**
 * Token-only CCIP message for bridging ASC to `receiver` on the destination chain.
 * Fees are paid in the source chain's native gas token (ETH on Base, POL on Polygon).
 * The user calls the Chainlink router directly — no Ascend contract ever holds the tokens.
 */
export function buildAscTransferMessage(token: Address, amount: bigint, receiver: Address): EVM2AnyMessage {
  return {
    receiver: encodeAbiParameters([{ type: "address" }], [receiver]),
    data: "0x",
    tokenAmounts: [{ token, amount }],
    feeToken: "0x0000000000000000000000000000000000000000",
    extraArgs: encodeExtraArgsV2(0n, true), // no receiver execution => gasLimit 0
  };
}
