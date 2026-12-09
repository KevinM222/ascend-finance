import { encodePacked, formatUnits, keccak256, zeroAddress, type Abi, type Address } from "viem";
import { erc20Abi } from "viem";
import { ascendDexAbi, ascendStakingAbi, ascendVaultAbi } from "./abis";
import { CHAIN_META, SUPPORTED_CHAINS, type SupportedChainId } from "./chains";
import { getAddresses } from "./contracts";
import { FEEDS, aggregatorAbi, deriveNativeUsd, isStale, to18, type FeedKey } from "./live";
import { tokensFor, type TokenInfo } from "./tokens";

/**
 * Cross-chain portfolio logic. Everything here is pure (no React, no RPC) so it is unit-tested:
 * `planChain` decides which reads one chain needs (ONE multicall per chain), `parseChain` turns the
 * raw results into holdings, `priceChain` turns feed readings into USD prices and
 * `valueChain` / `aggregatePortfolio` produce the totals. Read-only: nothing here can move funds.
 */

/** ASC has no market price. This is the testnet reference convention used by the pool keeper (docs/POOL-KEEPER.md). */
export const ASC_TESTNET_USD = 0.05;

/** Multicall3 is deployed at the same address on every supported testnet (verified on-chain for all seven). */
export const MULTICALL3: Address = "0xca11bde05977b3631167028862be2a173976ca11";
export const multicall3Abi = [
  { type: "function", name: "getEthBalance", stateMutability: "view", inputs: [{ name: "addr", type: "address" }], outputs: [{ name: "balance", type: "uint256" }] },
] as const;

export type PriceSource = "chainlink" | "derived" | "reference" | "testnet-convention" | "assumed-peg";
export interface PricePoint { usd: number; source: PriceSource; stale?: boolean }

export interface PlannedCall { address: Address; abi: Abi; functionName: string; args?: readonly unknown[] }

export type Tag =
  | { k: "native" }
  | { k: "balance"; token: TokenInfo }
  | { k: "lpShares"; a: TokenInfo; b: TokenInfo; id: `0x${string}` }
  | { k: "lpPool"; a: TokenInfo; b: TokenInfo; id: `0x${string}` }
  | { k: "vaultShares" }
  | { k: "vaultMax" }
  | { k: "staked" }
  | { k: "earned"; token: TokenInfo }
  | { k: "feed"; key: FeedKey };

export interface ChainPlan { chainId: SupportedChainId; calls: PlannedCall[]; tags: Tag[] }

export type RawResult = { status: "success"; result: unknown } | { status: "failure"; error?: unknown };

export function poolIdOf(a: Address, b: Address): `0x${string}` {
  const [t0, t1] = a.toLowerCase() < b.toLowerCase() ? [a, b] : [b, a];
  return keccak256(encodePacked(["address", "address"], [t0, t1]));
}

export function planChain(chainId: SupportedChainId, user: Address): ChainPlan {
  const m = CHAIN_META[chainId];
  const a = getAddresses(chainId);
  const calls: PlannedCall[] = [];
  const tags: Tag[] = [];
  const add = (c: PlannedCall, t: Tag) => { calls.push(c); tags.push(t); };

  // 1. native gas balance (via Multicall3 so it rides in the same single request)
  add({ address: MULTICALL3, abi: multicall3Abi as unknown as Abi, functionName: "getEthBalance", args: [user] }, { k: "native" });

  // 2. ERC-20 balances: ASC, wrapped native, USDC (+ Aave test USDC on Base)
  const tokens = tokensFor(chainId);
  for (const t of tokens) add({ address: t.address, abi: erc20Abi as Abi, functionName: "balanceOf", args: [user] }, { k: "balance", token: t });

  // 3. LP shares in every pool the Ascend DEX can hold (each pair of known tokens)
  if (a.dex) {
    for (let i = 0; i < tokens.length; i++) {
      for (let j = i + 1; j < tokens.length; j++) {
        const [ta, tb] = [tokens[i], tokens[j]];
        const id = poolIdOf(ta.address, tb.address);
        add({ address: a.dex, abi: ascendDexAbi as Abi, functionName: "sharesOf", args: [id, user] }, { k: "lpShares", a: ta, b: tb, id });
        add({ address: a.dex, abi: ascendDexAbi as Abi, functionName: "pools", args: [id] }, { k: "lpPool", a: ta, b: tb, id });
      }
    }
  }

  // 4. vault shares (+ what can be withdrawn right now)
  if (a.vault && m.hasVault) {
    add({ address: a.vault, abi: ascendVaultAbi as Abi, functionName: "balanceOf", args: [user] }, { k: "vaultShares" });
    add({ address: a.vault, abi: ascendVaultAbi as Abi, functionName: "maxWithdraw", args: [user] }, { k: "vaultMax" });
  }

  // 5. staked ASC + claimable of every known reward token
  if (a.staking) {
    add({ address: a.staking, abi: ascendStakingAbi as Abi, functionName: "balanceOf", args: [user] }, { k: "staked" });
    for (const t of tokens) add({ address: a.staking, abi: ascendStakingAbi as Abi, functionName: "earned", args: [user, t.address] }, { k: "earned", token: t });
  }

  // 6. Chainlink feeds for USD values
  for (const key of ["ethUsd", "linkUsd", "usdcUsd", "linkNative"] as const) {
    const f = FEEDS[chainId][key];
    if (f) add({ address: f.address, abi: aggregatorAbi as unknown as Abi, functionName: "latestRoundData" }, { k: "feed", key });
  }
  return { chainId, calls, tags };
}

// ---------------------------------------------------------------- parsed holdings

export interface TokenHolding { token: TokenInfo; balance: bigint; isNative?: false }
export interface NativeHolding { symbol: string; balance: bigint; decimals: 18 }
export interface LpHolding {
  a: TokenInfo; b: TokenInfo; shares: bigint; totalShares: bigint;
  /** Your share of the pool in basis points of 1% (e.g. 12.5 = 0.125%): shares / totalShares * 100 */
  sharePct: number;
  amountA: bigint; amountB: bigint;
}
/** Vault shares carry 6 extra decimals over the 6-decimal USDC asset (DECIMALS_OFFSET = 6). */
export const VAULT_SHARE_DECIMALS = 12;
export interface VaultHolding { shares: bigint; assets?: bigint; maxWithdraw?: bigint; assetSymbol: string; assetDecimals: number; lendingIsMock: boolean }
export interface StakeHolding { staked: bigint; claimable: { token: TokenInfo; amount: bigint }[] }
export interface FeedReading { key: FeedKey; usd18: bigint; updatedAt: number }

export interface ChainHoldings {
  chainId: SupportedChainId;
  native: NativeHolding;
  tokens: TokenHolding[];
  lps: LpHolding[];
  vault?: VaultHolding;
  stake?: StakeHolding;
  feeds: FeedReading[];
  /** call groups that failed individually (contract revert / partial RPC failure). The chain is still shown. */
  partial: string[];
}

const ok = (r: RawResult | undefined): r is { status: "success"; result: unknown } => r?.status === "success";

/** Turn one chain's raw multicall results into holdings. Throws if the node did not answer at all (native balance failed). */
export function parseChain(plan: ChainPlan, results: RawResult[], vaultAssets?: bigint): ChainHoldings {
  const { chainId, tags } = plan;
  const m = CHAIN_META[chainId];
  const nativeIdx = tags.findIndex((t) => t.k === "native");
  if (!ok(results[nativeIdx])) throw new Error("RPC unavailable");
  const out: ChainHoldings = {
    chainId,
    native: { symbol: m.nativeSymbol, balance: results[nativeIdx].result as bigint, decimals: 18 },
    tokens: [], lps: [], feeds: [], partial: [],
  };
  const partial = new Set<string>();
  const shares = new Map<string, bigint>();
  const pools = new Map<string, readonly [bigint, bigint, bigint]>();
  const claimable: StakeHolding["claimable"] = [];
  let vaultShares: bigint | undefined, vaultMax: bigint | undefined, staked: bigint | undefined;
  tags.forEach((t, i) => {
    const r = results[i];
    if (t.k === "native") return;
    if (!ok(r)) { partial.add(t.k === "balance" ? "balances" : t.k === "lpShares" || t.k === "lpPool" ? "liquidity" : t.k === "vaultShares" || t.k === "vaultMax" ? "vault" : t.k === "staked" || t.k === "earned" ? "staking" : "prices"); return; }
    switch (t.k) {
      case "balance": out.tokens.push({ token: t.token, balance: r.result as bigint }); break;
      case "lpShares": shares.set(t.id, r.result as bigint); break;
      case "lpPool": pools.set(t.id, r.result as readonly [bigint, bigint, bigint]); break;
      case "vaultShares": vaultShares = r.result as bigint; break;
      case "vaultMax": vaultMax = r.result as bigint; break;
      case "staked": staked = r.result as bigint; break;
      case "earned": claimable.push({ token: t.token, amount: r.result as bigint }); break;
      case "feed": {
        const [, answer, , updatedAt] = r.result as readonly [bigint, bigint, bigint, bigint, bigint];
        const info = FEEDS[chainId][t.key]!;
        if (answer > 0n) out.feeds.push({ key: t.key, usd18: to18(answer, info.decimals), updatedAt: Number(updatedAt) });
        break;
      }
    }
  });
  for (const t of tags) {
    if (t.k !== "lpShares") continue;
    const s = shares.get(t.id), p = pools.get(t.id);
    if (s === undefined || p === undefined || s === 0n || p[2] === 0n) continue;
    const [r0, r1, total] = p;
    const aIsT0 = t.a.address.toLowerCase() < t.b.address.toLowerCase();
    const [rA, rB] = aIsT0 ? [r0, r1] : [r1, r0];
    out.lps.push({
      a: t.a, b: t.b, shares: s, totalShares: total,
      sharePct: Number((s * 1_000_000n) / total) / 10_000,
      amountA: (s * rA) / total, amountB: (s * rB) / total,
    });
  }
  if (vaultShares !== undefined && vaultShares > 0n) {
    const asset = m.vaultAsset.toLowerCase() === m.usdc.toLowerCase() ? "USDC" : "USDC (Aave)";
    out.vault = { shares: vaultShares, assets: vaultAssets, maxWithdraw: vaultMax, assetSymbol: asset, assetDecimals: 6, lendingIsMock: m.lendingIsMock };
  }
  if (staked !== undefined && (staked > 0n || claimable.some((c) => c.amount > 0n))) {
    out.stake = { staked, claimable: claimable.filter((c) => c.amount > 0n) };
  }
  out.partial = [...partial];
  return out;
}

/** Shares the vault holds for this wallet, if a second-stage `convertToAssets` read is needed. */
export function vaultSharesFrom(plan: ChainPlan, results: RawResult[]): bigint {
  const i = plan.tags.findIndex((t) => t.k === "vaultShares");
  return i >= 0 && ok(results[i]) ? (results[i].result as bigint) : 0n;
}

// ---------------------------------------------------------------- pricing

export interface ChainPrices {
  native?: PricePoint;
  usdc?: PricePoint;
  asc: PricePoint;
}

/**
 * USD prices for one chain. Native + USDC come from Chainlink where a feed exists (POL is derived from
 * LINK/USD ÷ LINK/POL, as on the dashboard). Robinhood has no feeds: its gas token is ETH, so the
 * Ethereum Sepolia ETH/USD feed is used and labelled as a reference. ASC uses the $0.05 testnet convention.
 */
export function priceChain(h: Pick<ChainHoldings, "chainId" | "feeds">, refEthUsd?: PricePoint, nowSec = Math.floor(Date.now() / 1000)): ChainPrices {
  const m = CHAIN_META[h.chainId];
  const feed = (k: FeedKey) => h.feeds.find((f) => f.key === k);
  const point = (k: FeedKey, source: PriceSource = "chainlink"): PricePoint | undefined => {
    const f = feed(k);
    if (!f) return undefined;
    return { usd: Number(formatUnits(f.usd18, 18)), source, stale: isStale(f.updatedAt, FEEDS[h.chainId][k]!.heartbeat, nowSec) };
  };
  let native: PricePoint | undefined;
  if (m.nativeSymbol === "ETH") native = point("ethUsd") ?? (m.hasVault ? undefined : refEthUsd && { ...refEthUsd, source: "reference" });
  else {
    const l = feed("linkUsd"), n = feed("linkNative");
    if (l && n) {
      const d = deriveNativeUsd(l.usd18, n.usd18);
      if (d > 0n) native = { usd: Number(formatUnits(d, 18)), source: "derived", stale: !!point("linkUsd")?.stale || !!point("linkNative")?.stale };
    }
  }
  const usdc = m.usdc === zeroAddress ? undefined : (point("usdcUsd") ?? { usd: 1, source: "assumed-peg" as const });
  return { native, usdc, asc: { usd: ASC_TESTNET_USD, source: "testnet-convention" } };
}

export function priceFor(token: TokenInfo, chainId: SupportedChainId, p: ChainPrices): PricePoint | undefined {
  const m = CHAIN_META[chainId];
  if (token.symbol.startsWith("USDC")) return p.usdc;
  if (token.address.toLowerCase() === m.wrappedNative.toLowerCase()) return p.native;
  if (token.symbol === "ASC") return p.asc;
  return undefined;
}

export const usdOf = (amount: bigint | undefined, decimals: number, price: PricePoint | undefined): number | undefined =>
  amount === undefined || !price ? undefined : Number(formatUnits(amount, decimals)) * price.usd;

// ---------------------------------------------------------------- valuation

export type RowKind = "native" | "token" | "lp" | "vault" | "stake" | "claimable";
export interface ValuedRow {
  kind: RowKind;
  id: string;
  label: string;
  /** Primary amount line, e.g. "12.5 ASC" or "0.3 / 120 (ASC / WETH)" */
  detail: string;
  usd?: number;
  /** token symbols involved, so the UI can pick the right actions */
  symbols: string[];
  sharePct?: number;
  /** the wallet actually holds something in this row */
  nonZero: boolean;
  note?: string;
  /** a USD value that is based on the testnet-convention ASC price */
  usesAscConvention?: boolean;
  /** USD price missing for at least one component */
  partialUsd?: boolean;
}
export interface ValuedChain { chainId: SupportedChainId; rows: ValuedRow[]; totalUsd: number; unpriced: boolean; staleFeed: boolean; referencePrice: boolean }

function amt(v: bigint, d: number, maxFrac = 4): string {
  const s = formatUnits(v, d);
  const [i, f = ""] = s.split(".");
  const t = f.slice(0, maxFrac).replace(/0+$/, "");
  const int = i.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  if (!t && v > 0n && Number(s) < 1 / 10 ** maxFrac) return `<${(1 / 10 ** maxFrac).toFixed(maxFrac)}`;
  return t ? `${int}.${t}` : int;
}

export function valueChain(h: ChainHoldings, prices: ChainPrices): ValuedChain {
  const m = CHAIN_META[h.chainId];
  const rows: ValuedRow[] = [];
  const push = (r: ValuedRow) => rows.push(r);

  push({ kind: "native", id: "native", label: `${m.nativeSymbol} (gas)`, detail: `${amt(h.native.balance, 18)} ${m.nativeSymbol}`, usd: usdOf(h.native.balance, 18, prices.native), symbols: [m.nativeSymbol], nonZero: h.native.balance > 0n });
  for (const t of h.tokens) {
    const pr = priceFor(t.token, h.chainId, prices);
    push({ kind: "token", id: `tok-${t.token.address}`, label: t.token.symbol, detail: `${amt(t.balance, t.token.decimals)} ${t.token.symbol}`, usd: usdOf(t.balance, t.token.decimals, pr), symbols: [t.token.symbol], nonZero: t.balance > 0n, usesAscConvention: t.token.symbol === "ASC" });
  }
  for (const l of h.lps) {
    const ua = usdOf(l.amountA, l.a.decimals, priceFor(l.a, h.chainId, prices));
    const ub = usdOf(l.amountB, l.b.decimals, priceFor(l.b, h.chainId, prices));
    // both sides of a constant-product pool are equal value: if one side has no price, double the other
    const usd = ua !== undefined && ub !== undefined ? ua + ub : ua !== undefined ? ua * 2 : ub !== undefined ? ub * 2 : undefined;
    push({
      kind: "lp", id: `lp-${l.a.address}-${l.b.address}`, label: `${l.a.symbol} / ${l.b.symbol} pool`,
      detail: `${amt(l.amountA, l.a.decimals)} ${l.a.symbol} + ${amt(l.amountB, l.b.decimals)} ${l.b.symbol}`,
      usd, sharePct: l.sharePct, nonZero: true, symbols: [l.a.symbol, l.b.symbol], usesAscConvention: l.a.symbol === "ASC" || l.b.symbol === "ASC",
      partialUsd: ua === undefined || ub === undefined,
    });
  }
  if (h.vault) {
    const v = h.vault;
    push({
      kind: "vault", id: "vault", label: "USDC vault", symbols: [v.assetSymbol],
      detail: v.assets !== undefined ? `${amt(v.assets, v.assetDecimals, 2)} ${v.assetSymbol} (${amt(v.shares, VAULT_SHARE_DECIMALS, 4)} shares)` : `${amt(v.shares, VAULT_SHARE_DECIMALS, 4)} vault shares`,
      usd: usdOf(v.assets, v.assetDecimals, prices.usdc), nonZero: true,
      note: v.lendingIsMock ? "labelled mock lending market (testnet only)" : undefined,
    });
  }
  if (h.stake) {
    const s = h.stake;
    push({ kind: "stake", id: "stake", label: "Staked ASC", symbols: ["ASC"], detail: `${amt(s.staked, 18)} ASC`, usd: usdOf(s.staked, 18, prices.asc), nonZero: s.staked > 0n, usesAscConvention: true });
    for (const c of s.claimable) {
      push({ kind: "claimable", id: `claim-${c.token.address}`, label: `Claimable ${c.token.symbol}`, symbols: [c.token.symbol], nonZero: true, detail: `${amt(c.amount, c.token.decimals, 6)} ${c.token.symbol}`, usd: usdOf(c.amount, c.token.decimals, priceFor(c.token, h.chainId, prices)), usesAscConvention: c.token.symbol === "ASC" });
    }
  }
  const usdRows = rows.filter((r) => r.usd !== undefined);
  return {
    chainId: h.chainId,
    rows,
    totalUsd: usdRows.reduce((s, r) => s + (r.usd ?? 0), 0),
    unpriced: rows.some((r) => r.usd === undefined && r.nonZero),
    staleFeed: !!prices.native?.stale || !!prices.usdc?.stale,
    referencePrice: prices.native?.source === "reference",
  };
}

// ---------------------------------------------------------------- aggregation

export type ChainState =
  | { chainId: SupportedChainId; status: "loading" }
  | { chainId: SupportedChainId; status: "unavailable"; error?: string }
  | { chainId: SupportedChainId; status: "ok"; holdings: ChainHoldings; valued: ValuedChain };

export interface PortfolioSummary {
  totalUsd: number;
  perChain: { chainId: SupportedChainId; usd: number | undefined; status: ChainState["status"]; sharePct: number }[];
  loading: boolean;
  /** chains whose RPC did not answer */
  unavailable: SupportedChainId[];
  /** every chain that answered holds nothing (and none are still loading) */
  empty: boolean;
  /** true while some chain is unavailable: the total is then a lower bound */
  partialTotal: boolean;
  hasAscValue: boolean;
  unpriced: boolean;
}

/** A row counts as "holding something" if its amount is non-zero. */
export const isHolding = (r: ValuedRow): boolean => r.nonZero;

export function aggregatePortfolio(states: ChainState[]): PortfolioSummary {
  const ready = states.filter((s): s is Extract<ChainState, { status: "ok" }> => s.status === "ok");
  const totalUsd = ready.reduce((s, c) => s + c.valued.totalUsd, 0);
  const unavailable = states.filter((s) => s.status === "unavailable").map((s) => s.chainId);
  const loading = states.some((s) => s.status === "loading");
  const perChain = states.map((s) => {
    const usd = s.status === "ok" ? s.valued.totalUsd : undefined;
    return { chainId: s.chainId, usd, status: s.status, sharePct: usd !== undefined && totalUsd > 0 ? (usd / totalUsd) * 100 : 0 };
  });
  return {
    totalUsd, perChain, loading, unavailable,
    empty: !loading && unavailable.length === 0 && ready.length > 0 && ready.every((c) => !c.valued.rows.some(isHolding)),
    partialTotal: unavailable.length > 0,
    hasAscValue: ready.some((c) => c.valued.rows.some((r) => r.usesAscConvention && isHolding(r))),
    unpriced: ready.some((c) => c.valued.unpriced),
  };
}

/** Which chain's ETH/USD reading Robinhood borrows (it has no feeds of its own). */
export const REFERENCE_ETH_CHAIN: SupportedChainId = 11155111;
export function referenceEthPrice(ref: ChainHoldings | undefined, nowSec?: number): PricePoint | undefined {
  if (!ref) return undefined;
  const p = priceChain({ chainId: REFERENCE_ETH_CHAIN, feeds: ref.feeds }, undefined, nowSec).native;
  return p ? { ...p, source: "reference" } : undefined;
}

/** Deep link into a feature page with the chain preselected. */
export type PortfolioAction = "swap" | "bridge" | "liquidity" | "withdraw-lp" | "withdraw-vault" | "stake" | "vault";
export function actionHref(action: PortfolioAction, chainId: SupportedChainId): string {
  const path = { swap: "/swap", bridge: "/bridge", liquidity: "/liquidity", "withdraw-lp": "/liquidity", "withdraw-vault": "/vault", stake: "/stake", vault: "/vault" }[action];
  return `${path}?chain=${chainId}${action === "withdraw-lp" ? "#remove" : action === "withdraw-vault" ? "#withdraw" : ""}`;
}

export interface RowAction { action: PortfolioAction; label: string; href: string }
export function actionsFor(row: ValuedRow, chainId: SupportedChainId): RowAction[] {
  const mk = (action: PortfolioAction, label: string): RowAction => ({ action, label, href: actionHref(action, chainId) });
  const m = CHAIN_META[chainId];
  const hasDex = !!getAddresses(chainId).dex;
  switch (row.kind) {
    case "native": return hasDex ? [mk("swap", "Swap")] : [];
    case "token": {
      const out: RowAction[] = [];
      if (hasDex) out.push(mk("swap", "Swap"));
      if (row.symbols[0] === "ASC" && m.lanes.length > 0 && getAddresses(chainId).pool) out.push(mk("bridge", "Bridge"));
      if (row.symbols[0].startsWith("USDC") && m.hasVault) out.push(mk("vault", "Deposit"));
      if (hasDex) out.push(mk("liquidity", "Add liquidity"));
      return out;
    }
    case "lp": return [mk("liquidity", "Add liquidity"), mk("withdraw-lp", "Withdraw")];
    case "vault": return [mk("withdraw-vault", "Withdraw")];
    case "stake": return [mk("stake", "Withdraw")];
    case "claimable": return [mk("stake", "Claim")];
  }
}

export const ALL_CHAIN_IDS: SupportedChainId[] = SUPPORTED_CHAINS.map((c) => c.id);
