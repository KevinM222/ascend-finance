import { describe, expect, it } from "vitest";
import { CHAIN_META, SUPPORTED_CHAINS, isSupportedChain } from "@/lib/chains";

describe("network config", () => {
  it("is testnet-only: Base Sepolia + Polygon Amoy", () => {
    expect(SUPPORTED_CHAINS.map((c) => c.id).sort()).toEqual([80002, 84532]);
    for (const mainnet of [1, 8453, 137]) expect(isSupportedChain(mainnet)).toBe(false);
  });

  it("uses POL / WPOL naming on Polygon (never MATIC)", () => {
    expect(CHAIN_META[80002].nativeSymbol).toBe("POL");
    expect(CHAIN_META[80002].wrappedNativeSymbol).toBe("WPOL");
    expect(JSON.stringify(CHAIN_META, (_k, v) => (typeof v === "bigint" ? v.toString() : v))).not.toMatch(/MATIC/i);
  });

  it("lanes point at each other with the official CCIP selectors", () => {
    expect(CHAIN_META[84532].remote).toBe(80002);
    expect(CHAIN_META[80002].remote).toBe(84532);
    expect(CHAIN_META[84532].ccipSelector).toBe(10344971235874465080n);
    expect(CHAIN_META[80002].ccipSelector).toBe(16281711391670634445n);
    expect(CHAIN_META[80002].isAscHomeChain).not.toBe(CHAIN_META[84532].isAscHomeChain);
  });
});
