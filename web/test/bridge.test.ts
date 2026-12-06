import { describe, expect, it } from "vitest";
import { decodeAbiParameters, zeroAddress } from "viem";
import { bridgeBlocker, nativeFeeShortfall } from "@/lib/bridge";
import { buildAscTransferMessage, etaLabel, receivedAmount } from "@/lib/ccip";
import { humanizeError } from "@/lib/errors";

const base = { feeMode: "native" as const, badRecipient: false, nativeSymbol: "POL" };
const LINK = "0x0Fd9e8d3aF1aaee056EB9e802c3A762a667b1904" as const;
const ASC = "0x00000000000000000000000000000000000000a5" as const;
const ME = "0x00000000000000000000000000000000000000b0" as const;

describe("CCIP message fee token", () => {
  it("defaults to native (zero address)", () => {
    expect(buildAscTransferMessage(ASC, 1n, ME).feeToken).toBe(zeroAddress);
  });
  it("uses LINK when asked", () => {
    const m = buildAscTransferMessage(ASC, 5n, ME, LINK);
    expect(m.feeToken).toBe(LINK);
    expect(decodeAbiParameters([{ type: "address" }], m.receiver)[0].toLowerCase()).toBe(ME);
  });
  it("receive amount is 1:1 (fee charged separately)", () => {
    expect(receivedAmount(123n)).toBe(123n);
  });
  it("gives an ETA label", () => {
    expect(etaLabel(80002)).toMatch(/min/);
    expect(etaLabel(84532)).toMatch(/min/);
  });
});

describe("bridgeBlocker", () => {
  it("asks for an amount first", () => expect(bridgeBlocker({ ...base })).toMatch(/amount/));
  it("flags a bad recipient", () => expect(bridgeBlocker({ ...base, badRecipient: true, amount: 1n })).toMatch(/recipient/));
  it("flags over-balance", () => expect(bridgeBlocker({ ...base, amount: 10n, ascBalance: 5n })).toMatch(/balance/));
  it("flags rate limit", () =>
    expect(bridgeBlocker({ ...base, amount: 10n, ascBalance: 50n, rateLimitEnabled: true, rateLimitTokens: 5n })).toMatch(/rate-limit/));
  it("waits for a fee quote", () => expect(bridgeBlocker({ ...base, amount: 1n, ascBalance: 5n })).toMatch(/quote/));
  it("flags not enough native for the fee", () =>
    expect(bridgeBlocker({ ...base, amount: 1n, ascBalance: 5n, fee: 10n, nativeBalance: 9n })).toMatch(/This step needs.*test POL.*wallet has/));
  it("flags not enough LINK for the fee", () =>
    expect(bridgeBlocker({ ...base, feeMode: "link", amount: 1n, ascBalance: 5n, fee: 10n, linkBalance: 1n })).toMatch(/LINK/));
  it("is ready when everything is covered", () =>
    expect(bridgeBlocker({ ...base, amount: 1n, ascBalance: 5n, fee: 10n, nativeBalance: 99n, rateLimitEnabled: true, rateLimitTokens: 100n })).toBeUndefined());
});

describe("humanizeError", () => {
  it("handles rejection", () => expect(humanizeError({ shortMessage: "User rejected the request." })).toMatch(/cancelled/));
  it("handles insufficient funds", () => expect(humanizeError({ message: "insufficient funds for gas * price + value" })).toMatch(/gas token/));
  it("handles rate limit", () => expect(humanizeError({ message: "TokenRateLimitReached(1,2,3)" })).toMatch(/rate limit/));
  it("falls back to shortMessage", () => expect(humanizeError({ shortMessage: "weird" })).toBe("weird"));
  it("undefined for no error", () => expect(humanizeError(undefined)).toBeUndefined());
});


describe("nativeFeeShortfall (paymaster does not cover msg.value)", () => {
  it("explains the exact fee vs the wallet balance", () => {
    const m = nativeFeeShortfall(110000000000000n, 0n, "ETH");
    expect(m).toMatch(/0\.00011 test ETH/);
    expect(m).toMatch(/wallet has 0/);
    expect(m).toMatch(/gas sponsor/i);
  });
  it("is silent when the wallet can cover the fee or data is still loading", () => {
    expect(nativeFeeShortfall(1n, 1n, "ETH")).toBeUndefined();
    expect(nativeFeeShortfall(undefined, 0n, "ETH")).toBeUndefined();
    expect(nativeFeeShortfall(1n, undefined, "ETH")).toBeUndefined();
  });
});
