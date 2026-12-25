import { describe, expect, it } from "vitest";
import { defaultSwapPair, tokensFor } from "@/lib/tokens";

describe("defaultSwapPair", () => {
  it("defaults Amoy to ASC / WPOL (the seeded pool), not USDC / WPOL", () => {
    const tokens = tokensFor(80002);
    const { inIdx, outIdx } = defaultSwapPair(tokens, 80002);
    expect(tokens[inIdx]?.symbol).toBe("ASC");
    expect(tokens[outIdx]?.symbol).toBe("WPOL");
  });

  it("keeps Base Sepolia on USDC / WETH (the seeded pool)", () => {
    const tokens = tokensFor(84532);
    const { inIdx, outIdx } = defaultSwapPair(tokens, 84532);
    expect(tokens[inIdx]?.symbol).toBe("USDC");
    expect(tokens[outIdx]?.symbol).toBe("WETH");
  });
});

describe("defaultSwapPair on the newer testnets", () => {
  it.each([11155111, 421614, 11155420, 59141, 46630, 1301, 763373] as const)("defaults chain %i to ASC / WETH (the seeded pool)", (id) => {
    const tokens = tokensFor(id);
    const { inIdx, outIdx } = defaultSwapPair(tokens, id);
    expect(tokens[inIdx]?.symbol).toBe("ASC");
    expect(tokens[outIdx]?.symbol).toBe("WETH");
  });
});

describe("tokensFor", () => {
  it("lists Aave test USDC on Base Sepolia as a distinct token from Circle USDC", () => {
    const tokens = tokensFor(84532);
    const circle = tokens.filter((t) => t.symbol === "USDC");
    const aave = tokens.filter((t) => t.symbol === "USDC (Aave testnet)");
    expect(circle).toHaveLength(1);
    expect(aave).toHaveLength(1);
    expect(circle[0].address.toLowerCase()).not.toBe(aave[0].address.toLowerCase());
  });

  it("does not duplicate USDC on Amoy, where the vault asset is Circle USDC", () => {
    const tokens = tokensFor(80002);
    expect(tokens.filter((t) => t.symbol === "USDC")).toHaveLength(1);
    expect(tokens.filter((t) => t.symbol.includes("Aave"))).toHaveLength(0);
  });
});
