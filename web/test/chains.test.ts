import { describe, expect, it } from "vitest";
import { CHAIN_META, SUPPORTED_CHAINS, isSupportedChain } from "@/lib/chains";

describe("network config", () => {
  it("is testnet-only: the nine CCIP testnets", () => {
    expect(SUPPORTED_CHAINS.map((c) => c.id).sort((a, b) => a - b)).toEqual([1301, 46630, 59141, 80002, 84532, 421614, 763373, 11155111, 11155420]);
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

  it("every lane is mutual and only points at supported chains (matches the Chainlink directory)", () => {
    for (const m of Object.values(CHAIN_META)) {
      expect(m.lanes).not.toContain(m.id);
      expect(m.lanes).toContain(m.remote);
      for (const other of m.lanes) expect(CHAIN_META[other].lanes).toContain(m.id);
    }
    // Directory 2026-12-06: Linea only has lanes to Ethereum Sepolia and OP Sepolia; Robinhood has none to OP / Linea.
    expect([...CHAIN_META[59141].lanes].sort((a, b) => a - b)).toEqual([11155111, 11155420]);
    expect(CHAIN_META[46630].lanes).not.toContain(11155420);
    expect(CHAIN_META[46630].lanes).not.toContain(59141);
  });

  it("new chains carry the official CCIP selectors and routers", () => {
    expect(CHAIN_META[11155111].ccipSelector).toBe(16015286601757825753n);
    expect(CHAIN_META[421614].ccipSelector).toBe(3478487238524512106n);
    expect(CHAIN_META[11155420].ccipSelector).toBe(5224473277236331295n);
    expect(CHAIN_META[59141].ccipSelector).toBe(5719461335882077547n);
    expect(CHAIN_META[46630].ccipSelector).toBe(2032988798112970440n);
    expect(CHAIN_META[46630].hasVault).toBe(false);
    expect(CHAIN_META[11155111].hasVault).toBe(true);
    expect(CHAIN_META[1301].ccipSelector).toBe(14135854469784514356n);
    expect(CHAIN_META[763373].ccipSelector).toBe(9763904284804119144n);
    expect(CHAIN_META[1301].hasVault).toBe(true);
    expect(CHAIN_META[763373].hasVault).toBe(true);
  });
});
