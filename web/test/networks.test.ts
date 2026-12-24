import { describe, expect, it } from "vitest";
import { GAS_FAUCETS, allChainFeatures, chainFeatures, laneCount } from "@/lib/networks";
import { SUPPORTED_CHAINS } from "@/lib/chains";

describe("networks overview", () => {
  it("has gas-faucet guidance for every supported testnet", () => {
    for (const c of SUPPORTED_CHAINS) {
      expect(GAS_FAUCETS[c.id].length).toBeGreaterThan(0);
      for (const f of GAS_FAUCETS[c.id]) expect(f.href).toMatch(/^https:\/\//);
    }
  });
  it("says why Robinhood has no vault or price guard", () => {
    const r = chainFeatures(46630);
    expect(r.vault.ok).toBe(false);
    expect(r.vault.detail).toMatch(/not offered/);
    expect(r.priceGuard.ok).toBe(false);
    expect(r.priceGuard.detail).toMatch(/not oracle-guarded/);
  });
  it("lists Linea's two lanes", () => {
    expect(chainFeatures(59141).bridge.detail).toMatch(/2 lanes/);
  });
  it("counts each bidirectional lane once", () => {
    expect(laneCount()).toBe(23);
  });
  it("covers all nine chains", () => expect(allChainFeatures()).toHaveLength(9));
});

import { liveLabel } from "@/components/Landing";
describe("liveLabel", () => {
  it("names a few chains and counts many", () => {
    expect(liveLabel([84532, 80002])).toBe("live on Base & Polygon");
    expect(liveLabel([84532, 80002, 11155111, 421614, 11155420, 59141, 1301, 763373])).toBe("live on 8 of 9 testnets");
    expect(liveLabel([84532, 80002, 11155111, 421614, 11155420, 59141, 46630, 1301, 763373])).toBe("live on all 9 testnets");
  });
});
