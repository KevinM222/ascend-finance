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
