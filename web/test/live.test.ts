import { describe, expect, it } from "vitest";
import { decodeAbiParameters, zeroAddress } from "viem";
import { CCIP_BNM, FEEDS, ago, deriveNativeUsd, isStale, sampleTransferMessage, to18, utilisationBps, walletTokens } from "@/lib/live";
import { CHAIN_META } from "@/lib/chains";
import { feeForStake, pct } from "@/components/live/Previews";

describe("live data helpers", () => {
  it("scales 8-decimal Chainlink answers to 1e18", () => {
    expect(to18(156_800_000_000n, 8)).toBe(1568n * 10n ** 18n);
    expect(to18(10n ** 18n, 18)).toBe(10n ** 18n);
  });

  it("derives POL/USD from LINK/USD ÷ LINK/POL", () => {
    // LINK $8.47, 1 LINK = 125.7 POL  ->  POL ≈ $0.0674
    const pol = deriveNativeUsd(to18(847_000_000n, 8), 1257n * 10n ** 17n);
    expect(Number(pol) / 1e18).toBeCloseTo(0.06738, 4);
    expect(deriveNativeUsd(1n, 0n)).toBe(0n);
  });

  it("labels stale readings and ages", () => {
    expect(isStale(1000, 3600, 1000 + 3600 + 601)).toBe(true);
    expect(isStale(1000, 3600, 1000 + 60)).toBe(false);
    expect(ago(100, 130)).toBe("30s ago");
    expect(ago(0, 7200)).toBe("2 h ago");
  });

  it("builds the sample CCIP quote message with the CCIP test token and chosen fee token", () => {
    const native = sampleTransferMessage(84532, "0x000000000000000000000000000000000000dEaD", "native");
    expect(native.tokenAmounts[0].token).toBe(CCIP_BNM[84532]);
    expect(native.feeToken).toBe(zeroAddress);
    const link = sampleTransferMessage(80002, "0x000000000000000000000000000000000000dEaD", "link");
    expect(link.feeToken).toBe(CHAIN_META[80002].link);
    const [recv] = decodeAbiParameters([{ type: "address" }], link.receiver);
    expect(recv.toLowerCase()).toBe("0x000000000000000000000000000000000000dead");
  });

  it("computes Aave utilization from supplied and cash", () => {
    expect(utilisationBps(71_831_409n, 64_660_919n)).toBe(998);
    expect(utilisationBps(0n, 0n)).toBe(0);
  });

  it("has a feed set and wallet tokens for both testnets", () => {
    for (const id of [84532, 80002] as const) {
      expect(Object.keys(FEEDS[id])).toEqual(["ethUsd", "linkUsd", "usdcUsd", "linkNative"]);
    }
    expect(walletTokens(84532).map((t) => t.note)).toContain("Aave testnet");
    expect(walletTokens(80002)).toHaveLength(3);
  });

  it("previews the staking fee tiers from the launch parameters", () => {
    expect(feeForStake(0)).toEqual({ feeBps: 30, discountBps: 0 });
    expect(feeForStake(1_000).feeBps).toBe(27);
    expect(feeForStake(10_000).feeBps).toBe(22.5);
    expect(feeForStake(1e9).feeBps).toBe(15);
    expect(pct(22.5)).toBe("0.225%");
    expect(pct(30)).toBe("0.3%");
  });
});
