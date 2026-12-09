import { describe, expect, it } from "vitest";
import { keccak256, encodePacked, parseUnits, type Address } from "viem";
import { CHAIN_META, SUPPORTED_CHAINS, type SupportedChainId } from "@/lib/chains";
import { getAddresses } from "@/lib/contracts";
import { tokensFor } from "@/lib/tokens";
import {
  ASC_TESTNET_USD, MULTICALL3, VAULT_SHARE_DECIMALS, actionHref, actionsFor, aggregatePortfolio, isHolding, parseChain, planChain,
  poolIdOf, priceChain, priceFor, referenceEthPrice, usdOf, valueChain, vaultSharesFrom,
  type ChainHoldings, type ChainPlan, type ChainState, type RawResult, type Tag,
} from "@/lib/portfolio";
import { parseChainParam } from "@/components/ChainParamSync";

const USER: Address = "0x00000000000000000000000000000000000000Aa";
const NOW = 1_800_000_000;
const e18 = (n: string | number) => parseUnits(String(n), 18);
const ok = (result: unknown): RawResult => ({ status: "success", result });
const fail: RawResult = { status: "failure", error: new Error("revert") };

/** Build raw results for a plan: `f` decides each tag's value (undefined => zero / fail-free default). */
function results(plan: ChainPlan, f: (t: Tag) => RawResult | undefined): RawResult[] {
  return plan.tags.map((t) => {
    const r = f(t);
    if (r) return r;
    switch (t.k) {
      case "lpPool": return ok([0n, 0n, 0n]);
      case "feed": return fail;
      default: return ok(0n);
    }
  });
}
const feedAnswer = (usd: number, ts = NOW) => ok([1n, BigInt(Math.round(usd * 1e8)), 0n, BigInt(ts), 1n]);

describe("poolIdOf", () => {
  it("is order-independent and matches the DEX's keccak(abi.encodePacked(t0,t1))", () => {
    const a = CHAIN_META[84532].usdc, b = CHAIN_META[84532].wrappedNative;
    expect(poolIdOf(a, b)).toBe(poolIdOf(b, a));
    const [t0, t1] = a.toLowerCase() < b.toLowerCase() ? [a, b] : [b, a];
    expect(poolIdOf(a, b)).toBe(keccak256(encodePacked(["address", "address"], [t0, t1])));
  });
});

describe("planChain (one multicall per chain)", () => {
  it("starts with the native balance via Multicall3 and covers tokens, pools, vault, staking and feeds on Base", () => {
    const p = planChain(84532, USER);
    expect(p.calls).toHaveLength(p.tags.length);
    expect(p.calls[0]).toMatchObject({ address: MULTICALL3, functionName: "getEthBalance", args: [USER] });
    const kinds = new Set(p.tags.map((t) => t.k));
    for (const k of ["native", "balance", "lpShares", "lpPool", "vaultShares", "vaultMax", "staked", "earned", "feed"]) expect(kinds.has(k as Tag["k"])).toBe(true);
    // one balanceOf per token the UI knows (USDC, WETH, Aave USDC, ASC on Base)
    expect(p.tags.filter((t) => t.k === "balance")).toHaveLength(tokensFor(84532).length);
    // a pool read for every pair of tokens
    const n = tokensFor(84532).length;
    expect(p.tags.filter((t) => t.k === "lpShares")).toHaveLength((n * (n - 1)) / 2);
    expect(p.tags.filter((t) => t.k === "feed")).toHaveLength(4);
  });

  it("skips the vault and feeds on Robinhood (none exist there) but still reads pools and staking", () => {
    const p = planChain(46630, USER);
    const kinds = new Set(p.tags.map((t) => t.k));
    expect(kinds.has("vaultShares")).toBe(false);
    expect(kinds.has("feed")).toBe(false);
    expect(kinds.has("lpShares")).toBe(true);
    expect(kinds.has("staked")).toBe(true);
    expect(tokensFor(46630).map((t) => t.symbol)).toEqual(["WETH", "ASC"]);
  });

  it("only ever plans view calls (no state-changing function names)", () => {
    const allowed = new Set(["getEthBalance", "balanceOf", "sharesOf", "pools", "maxWithdraw", "earned", "latestRoundData"]);
    for (const c of SUPPORTED_CHAINS) for (const call of planChain(c.id, USER).calls) expect(allowed.has(call.functionName), call.functionName).toBe(true);
  });
});

describe("parseChain", () => {
  it("reads native, token balances, LP underlying, vault and staking", () => {
    const id = 84532 as const;
    const plan = planChain(id, USER);
    const asc = getAddresses(id).asc!;
    const weth = CHAIN_META[id].wrappedNative;
    const pairId = poolIdOf(asc, weth);
    const t0IsAsc = asc.toLowerCase() < weth.toLowerCase();
    const raw = results(plan, (t) => {
      if (t.k === "native") return ok(e18("1.5"));
      if (t.k === "balance" && t.token.symbol === "ASC") return ok(e18(200));
      if (t.k === "lpShares" && t.id === pairId) return ok(e18(10));
      if (t.k === "lpPool" && t.id === pairId) return ok(t0IsAsc ? [e18(1000), e18(4), e18(100)] : [e18(4), e18(1000), e18(100)]);
      if (t.k === "vaultShares") return ok(5_000_000_000_000n);
      if (t.k === "vaultMax") return ok(4_900_000n);
      if (t.k === "staked") return ok(e18(50));
      if (t.k === "earned" && t.token.symbol === "ASC") return ok(e18("0.25"));
      if (t.k === "feed" && t.key === "ethUsd") return feedAnswer(3000);
      return undefined;
    });
    const h = parseChain(plan, raw, 5_000_000n);
    expect(h.native.balance).toBe(e18("1.5"));
    expect(h.tokens.find((t) => t.token.symbol === "ASC")?.balance).toBe(e18(200));
    // 10% of the pool, mapped to the right side regardless of address ordering
    expect(h.lps).toHaveLength(1);
    expect(h.lps[0].sharePct).toBeCloseTo(10, 4);
    const lp = h.lps[0];
    const ascAmt = lp.a.symbol === "ASC" ? lp.amountA : lp.amountB;
    const wethAmt = lp.a.symbol === "ASC" ? lp.amountB : lp.amountA;
    expect(ascAmt).toBe(e18(100));
    expect(wethAmt).toBe(e18("0.4"));
    expect(h.vault).toMatchObject({ shares: 5_000_000_000_000n, assets: 5_000_000n, maxWithdraw: 4_900_000n });
    expect(h.stake?.staked).toBe(e18(50));
    expect(h.stake?.claimable.map((c) => [c.token.symbol, c.amount])).toEqual([["ASC", e18("0.25")]]);
    expect(h.feeds.map((f) => f.key)).toEqual(["ethUsd"]);
    expect(vaultSharesFrom(plan, raw)).toBe(5_000_000_000_000n);
  });

  it("drops zero positions and reports partial failures without throwing", () => {
    const plan = planChain(84532, USER);
    const raw = results(plan, (t) => (t.k === "staked" || t.k === "vaultShares" ? fail : undefined));
    const h = parseChain(plan, raw);
    expect(h.lps).toEqual([]);
    expect(h.vault).toBeUndefined();
    expect(h.stake).toBeUndefined();
    expect(h.partial).toEqual(expect.arrayContaining(["staking", "vault"]));
  });

  it("throws when the node does not answer at all (native balance failed): the chain is 'unavailable'", () => {
    const plan = planChain(80002, USER);
    expect(() => parseChain(plan, plan.tags.map(() => fail))).toThrow(/RPC unavailable/);
  });
});

describe("prices", () => {
  const feeds = (id: SupportedChainId, items: Record<string, number>) => {
    const plan = planChain(id, USER);
    return parseChain(plan, results(plan, (t) => (t.k === "feed" && items[t.key] !== undefined ? feedAnswer(items[t.key]) : undefined))).feeds;
  };

  it("uses Chainlink ETH/USD and USDC/USD, and the $0.05 testnet convention for ASC", () => {
    const p = priceChain({ chainId: 84532, feeds: feeds(84532, { ethUsd: 2900, usdcUsd: 0.9998 }) }, undefined, NOW);
    expect(p.native).toMatchObject({ usd: 2900, source: "chainlink", stale: false });
    expect(p.usdc?.usd).toBeCloseTo(0.9998, 6);
    expect(p.asc).toEqual({ usd: ASC_TESTNET_USD, source: "testnet-convention" });
    expect(ASC_TESTNET_USD).toBe(0.05);
  });

  it("derives POL/USD on Amoy from LINK/USD ÷ LINK/POL", () => {
    const plan = planChain(80002, USER);
    const raw = results(plan, (t) => {
      if (t.k === "feed" && t.key === "linkUsd") return feedAnswer(8);
      if (t.k === "feed" && t.key === "linkNative") return ok([1n, 100n * 10n ** 18n, 0n, BigInt(NOW), 1n]); // 1 LINK = 100 POL
      return undefined;
    });
    const p = priceChain(parseChain(plan, raw), undefined, NOW);
    expect(p.native?.source).toBe("derived");
    expect(p.native?.usd).toBeCloseTo(0.08, 6);
  });

  it("falls back to an assumed $1 USDC peg (labelled) when the feed is unreadable, and flags stale feeds", () => {
    const p = priceChain({ chainId: 84532, feeds: [] }, undefined, NOW);
    expect(p.usdc).toEqual({ usd: 1, source: "assumed-peg" });
    expect(p.native).toBeUndefined();
    const stale = priceChain({ chainId: 84532, feeds: feeds(84532, { ethUsd: 3000 }) }, undefined, NOW + 5 * 3600);
    expect(stale.native?.stale).toBe(true);
  });

  it("values Robinhood's ETH with the Ethereum Sepolia feed, labelled as a reference; no USDC there", () => {
    const sepoliaPlan = planChain(11155111, USER);
    const sepolia = parseChain(sepoliaPlan, results(sepoliaPlan, (t) => (t.k === "feed" && t.key === "ethUsd" ? feedAnswer(3100) : undefined)));
    const ref = referenceEthPrice(sepolia, NOW);
    expect(ref).toMatchObject({ usd: 3100, source: "reference" });
    const rp = priceChain({ chainId: 46630, feeds: [] }, ref, NOW);
    expect(rp.native).toMatchObject({ usd: 3100, source: "reference" });
    expect(rp.usdc).toBeUndefined();
    expect(priceChain({ chainId: 46630, feeds: [] }, undefined, NOW).native).toBeUndefined();
  });

  it("maps tokens to prices and handles missing prices", () => {
    const p = priceChain({ chainId: 84532, feeds: feeds(84532, { ethUsd: 3000, usdcUsd: 1 }) }, undefined, NOW);
    const toks = tokensFor(84532);
    expect(priceFor(toks.find((t) => t.symbol === "WETH")!, 84532, p)?.usd).toBe(3000);
    expect(priceFor(toks.find((t) => t.symbol === "ASC")!, 84532, p)?.usd).toBe(0.05);
    expect(priceFor(toks.find((t) => t.symbol === "USDC (Aave testnet)")!, 84532, p)?.usd).toBe(1);
    expect(usdOf(10n ** 6n * 5n, 6, p.usdc)).toBe(5);
    expect(usdOf(undefined, 6, p.usdc)).toBeUndefined();
    expect(usdOf(1n, 6, undefined)).toBeUndefined();
  });
});

function holdingsFor(id: SupportedChainId, over: (t: Tag) => RawResult | undefined, vaultAssets?: bigint): ChainHoldings {
  const plan = planChain(id, USER);
  return parseChain(plan, results(plan, over), vaultAssets);
}

describe("valueChain / aggregatePortfolio", () => {
  const base = holdingsFor(84532, (t) => {
    if (t.k === "native") return ok(e18(2));
    if (t.k === "balance" && t.token.symbol === "ASC") return ok(e18(100));
    if (t.k === "balance" && t.token.symbol === "USDC") return ok(25_000_000n);
    if (t.k === "vaultShares") return ok(10_000_000_000_000n);
    if (t.k === "staked") return ok(e18(40));
    if (t.k === "earned" && t.token.symbol === "ASC") return ok(e18(1));
    if (t.k === "feed" && t.key === "ethUsd") return feedAnswer(3000);
    if (t.k === "feed" && t.key === "usdcUsd") return feedAnswer(1);
    return undefined;
  }, 10_000_000n);

  it("totals native + tokens + vault + staking, with ASC at $0.05", () => {
    const v = valueChain(base, priceChain(base, undefined, NOW));
    const byId = Object.fromEntries(v.rows.map((r) => [r.id, r]));
    expect(byId.native.usd).toBeCloseTo(6000, 6);
    expect(v.rows.find((r) => r.label === "USDC")?.usd).toBeCloseTo(25, 6);
    expect(v.rows.find((r) => r.label === "ASC")?.usd).toBeCloseTo(5, 6); // 100 * 0.05
    expect(byId.vault.usd).toBeCloseTo(10, 6);
    expect(byId.stake.usd).toBeCloseTo(2, 6); // 40 * 0.05
    expect(v.rows.find((r) => r.kind === "claimable")?.usd).toBeCloseTo(0.05, 6);
    expect(v.totalUsd).toBeCloseTo(6000 + 25 + 5 + 10 + 2 + 0.05, 6);
    expect(v.rows.filter((r) => r.usesAscConvention && isHolding(r)).length).toBeGreaterThan(0);
    expect(VAULT_SHARE_DECIMALS).toBe(12);
  });

  it("values an LP position from both sides and doubles one side when the other has no price", () => {
    const id = 11155111 as const;
    const asc = getAddresses(id).asc!, weth = CHAIN_META[id].wrappedNative;
    const pid = poolIdOf(asc, weth);
    const t0IsAsc = asc.toLowerCase() < weth.toLowerCase();
    const pool = t0IsAsc ? [e18(2000), e18(1), e18(1000)] : [e18(1), e18(2000), e18(1000)];
    const h = holdingsFor(id, (t) => {
      if (t.k === "lpShares" && t.id === pid) return ok(e18(100)); // 10%
      if (t.k === "lpPool" && t.id === pid) return ok(pool);
      if (t.k === "feed" && t.key === "ethUsd") return feedAnswer(3000);
      return undefined;
    });
    const lpRow = valueChain(h, priceChain(h, undefined, NOW)).rows.find((r) => r.kind === "lp")!;
    // 10% of 2000 ASC (=200 ASC => $10) + 10% of 1 WETH (0.1 => $300)
    expect(lpRow.usd).toBeCloseTo(310, 6);
    expect(lpRow.sharePct).toBeCloseTo(10, 4);
    expect(lpRow.usesAscConvention).toBe(true);
    // no ETH price (feed unreadable): the ASC side is doubled, and the row says it's approximate
    const h2 = holdingsFor(id, (t) => {
      if (t.k === "lpShares" && t.id === pid) return ok(e18(100));
      if (t.k === "lpPool" && t.id === pid) return ok(pool);
      return undefined;
    });
    const row2 = valueChain(h2, priceChain(h2, undefined, NOW)).rows.find((r) => r.kind === "lp")!;
    expect(row2.usd).toBeCloseTo(20, 6);
    expect(row2.partialUsd).toBe(true);
  });

  it("flags holdings that have no price (e.g. ETH on Robinhood when the reference feed is down)", () => {
    const h = holdingsFor(46630, (t) => (t.k === "native" ? ok(e18(1)) : undefined));
    const v = valueChain(h, priceChain(h, undefined, NOW));
    expect(v.unpriced).toBe(true);
    expect(v.totalUsd).toBe(0);
  });

  it("aggregates: totals only chains that answered, lists unavailable ones, and gives per-chain shares", () => {
    const s = (id: SupportedChainId, h: ChainHoldings): ChainState => ({ chainId: id, status: "ok", holdings: h, valued: valueChain(h, priceChain(h, undefined, NOW)) });
    const empty80002 = holdingsFor(80002, () => undefined);
    const states: ChainState[] = [
      s(84532, base),
      s(80002, empty80002),
      { chainId: 11155111, status: "unavailable", error: "RPC timed out" },
      { chainId: 421614, status: "loading" },
    ];
    const agg = aggregatePortfolio(states);
    expect(agg.totalUsd).toBeCloseTo(valueChain(base, priceChain(base, undefined, NOW)).totalUsd, 6);
    expect(agg.unavailable).toEqual([11155111]);
    expect(agg.partialTotal).toBe(true);
    expect(agg.loading).toBe(true);
    expect(agg.empty).toBe(false);
    expect(agg.hasAscValue).toBe(true);
    const basePart = agg.perChain.find((c) => c.chainId === 84532)!;
    expect(basePart.sharePct).toBeCloseTo(100, 6);
    expect(agg.perChain.find((c) => c.chainId === 11155111)!.usd).toBeUndefined();
  });

  it("reports an empty wallet only when every chain answered and holds nothing", () => {
    const e = (id: SupportedChainId): ChainState => {
      const h = holdingsFor(id, () => undefined);
      return { chainId: id, status: "ok", holdings: h, valued: valueChain(h, priceChain(h, undefined, NOW)) };
    };
    const allEmpty = aggregatePortfolio(SUPPORTED_CHAINS.map((c) => e(c.id)));
    expect(allEmpty.empty).toBe(true);
    expect(allEmpty.totalUsd).toBe(0);
    expect(aggregatePortfolio([e(84532), { chainId: 80002, status: "unavailable" }]).empty).toBe(false);
    expect(aggregatePortfolio([e(84532), { chainId: 80002, status: "loading" }]).empty).toBe(false);
  });
});

describe("deep links / quick actions", () => {
  it("builds ?chain= deep links for every action", () => {
    expect(actionHref("swap", 421614)).toBe("/swap?chain=421614");
    expect(actionHref("bridge", 80002)).toBe("/bridge?chain=80002");
    expect(actionHref("liquidity", 59141)).toBe("/liquidity?chain=59141");
    expect(actionHref("withdraw-lp", 11155420)).toBe("/liquidity?chain=11155420#remove");
    expect(actionHref("withdraw-vault", 84532)).toBe("/vault?chain=84532#withdraw");
  });

  it("offers Swap/Bridge on ASC, Add liquidity + Withdraw on LP rows, Withdraw on vault, and no vault action on Robinhood USDC", () => {
    const h = holdingsFor(84532, (t) => (t.k === "balance" && t.token.symbol === "ASC" ? ok(e18(1)) : t.k === "vaultShares" ? ok(10n ** 12n) : undefined), 1_000_000n);
    const rows = valueChain(h, priceChain(h, undefined, NOW)).rows;
    const asc = rows.find((r) => r.label === "ASC")!;
    expect(actionsFor(asc, 84532).map((a) => a.action)).toEqual(expect.arrayContaining(["swap", "bridge", "liquidity"]));
    expect(actionsFor(rows.find((r) => r.kind === "vault")!, 84532).map((a) => a.label)).toEqual(["Withdraw"]);
    const lp = { ...asc, kind: "lp" as const };
    expect(actionsFor(lp, 84532).map((a) => a.label)).toEqual(["Add liquidity", "Withdraw"]);
    const rh = holdingsFor(46630, () => undefined);
    for (const r of valueChain(rh, priceChain(rh, undefined, NOW)).rows) expect(actionsFor(r, 46630).map((a) => a.action)).not.toContain("vault");
    for (const r of rows) for (const a of actionsFor(r, 84532)) expect(a.href).toContain("chain=84532");
  });

  it("parses ?chain= safely", () => {
    expect(parseChainParam("421614")).toBe(421614);
    expect(parseChainParam("1")).toBeUndefined();
    expect(parseChainParam("abc")).toBeUndefined();
    expect(parseChainParam("84532; drop")).toBeUndefined();
    expect(parseChainParam(null)).toBeUndefined();
  });
});

describe("copy rules", () => {
  it("never frames ASC as profit/yield/investment in portfolio source", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    for (const f of ["lib/portfolio.ts", "components/portfolio/PortfolioView.tsx", "components/GetStarted.tsx"]) {
      const text = readFileSync(join(__dirname, "..", f), "utf8");
      for (const re of [/\bAPY\b/i, /\bAPR\b/i, /\bprofit/i, /\byield/i, /passive income/i, /\binvest(ment|ing)?\b/i, /\bdividend/i]) {
        // "not an investment" disclaimers are fine; flag any other use
        const stripped = text.replace(/not an investment/gi, "");
        expect(stripped, `${re} in ${f}`).not.toMatch(re);
      }
    }
  });
});
