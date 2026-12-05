import { describe, expect, it } from "vitest";
import { buildAscTransferMessage, encodeExtraArgsV2, GENERIC_EXTRA_ARGS_V2_TAG } from "@/lib/ccip";

describe("CCIP message encoding", () => {
  it("uses the Client.GENERIC_EXTRA_ARGS_V2_TAG (keccak('CCIP EVMExtraArgsV2')[:4])", () => {
    expect(GENERIC_EXTRA_ARGS_V2_TAG).toBe("0x181dcf10");
  });

  it("extraArgs matches Solidity abi.encodeWithSelector(tag, GenericExtraArgsV2(0, true))", () => {
    // `cast abi-encode "f(uint256,bool)" 0 true`
    const body = "0".repeat(64) + "0".repeat(63) + "1";
    expect(encodeExtraArgsV2(0n, true)).toBe(`0x181dcf10${body}`);
  });

  it("builds a token-only message paid in native gas, receiver abi-encoded", () => {
    const m = buildAscTransferMessage("0x00000000000000000000000000000000000000aa", 5n, "0x00000000000000000000000000000000000000aa");
    expect(m.receiver).toBe("0x" + "0".repeat(62) + "aa");
    expect(m.data).toBe("0x");
    expect(m.feeToken).toBe("0x0000000000000000000000000000000000000000");
    expect(m.tokenAmounts).toEqual([{ token: "0x00000000000000000000000000000000000000aa", amount: 5n }]);
  });
});
