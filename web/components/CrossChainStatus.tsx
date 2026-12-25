"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { erc20Abi, zeroAddress, type Address } from "viem";
import { useReadContract, useReadContracts } from "wagmi";
import { ascendDexAbi, priceFeedConsumerAbi } from "@/lib/abis";
import { tokenPoolAbi } from "@/lib/tokenPoolAbi";
import { CHAIN_META, SUPPORTED_CHAINS, type SupportedChainId } from "@/lib/chains";
import { getAddresses } from "@/lib/contracts";
import { tokensFor, type TokenInfo } from "@/lib/tokens";
import { fmt } from "@/lib/format";
import { chainDriftStatus, poolDriftAbsBps, supplySummary, checkSupply, type ChainDrift, type GuardedPool } from "@/lib/poolHealth";
import { laneHealth, type LaneHealth, type LaneState } from "@/lib/laneHealth";

type Res = { status: "success" | "failure"; result?: unknown } | undefined;
const ok = <T,>(r: Res): T | undefined => (r?.status === "success" ? (r.result as T) : undefined);

interface Bucket { tokens: bigint; lastUpdated: number; isEnabled: boolean; capacity: bigint; rate: bigint }

/** Per-chain reads for the status strip: ASC supply, every pool + its feeds, lanes and rate-limit buckets. */
function useChainStatus(chainId: SupportedChainId) {
  const a = getAddresses(chainId);
  const tokens = tokensFor(chainId);
  const pairs: [TokenInfo, TokenInfo][] = [];
  for (let i = 0; i < tokens.length; i++) for (let j = i + 1; j < tokens.length; j++) pairs.push([tokens[i], tokens[j]]);
  const lanes = CHAIN_META[chainId].lanes.filter((id) => id !== chainId);
  const dex = a.dex;
  const pool = a.pool;
  const q = { refetchInterval: 60_000 } as const;

  const supplyQ = useReadContracts({
    allowFailure: true,
    contracts: [{ address: a.asc ?? zeroAddress, abi: erc20Abi, functionName: "totalSupply", chainId }],
    query: { enabled: !!a.asc, ...q },
  });
  const dexQ = useReadContracts({
    allowFailure: true,
    contracts: dex
      ? [
          ...tokens.map((t) => ({ address: dex, abi: ascendDexAbi, functionName: "priceFeeds", args: [t.address], chainId }) as const),
          ...pairs.map(([x, y]) => ({ address: dex, abi: ascendDexAbi, functionName: "getReserves", args: [x.address, y.address], chainId }) as const),
        ]
      : [],
    query: { enabled: !!dex, ...q },
  });
  const feedOf = (i: number): Address | undefined => {
    const f = ok<Address>(dexQ.data?.[i] as Res);
    return f && f !== zeroAddress ? f : undefined;
  };
  const feedTokens = tokens.map((_, i) => i).filter((i) => !!feedOf(i));
  const priceQ = useReadContracts({
    allowFailure: true,
    contracts: feedTokens.map((i) => ({ address: feedOf(i)!, abi: priceFeedConsumerAbi, functionName: "getPrice", chainId }) as const),
    query: { enabled: feedTokens.length > 0, ...q },
  });
  const laneQ = useReadContracts({
    allowFailure: true,
    contracts: pool ? lanes.map((id) => ({ address: pool, abi: tokenPoolAbi, functionName: "getCurrentOutboundRateLimiterState", args: [CHAIN_META[id].ccipSelector], chainId }) as const) : [],
    query: { enabled: !!pool, ...q },
  });
  const inQ = useReadContracts({
    allowFailure: true,
    contracts: pool ? lanes.map((id) => ({ address: pool, abi: tokenPoolAbi, functionName: "getCurrentInboundRateLimiterState", args: [CHAIN_META[id].ccipSelector], chainId }) as const) : [],
    query: { enabled: !!pool, ...q },
  });
  const supQ = useReadContract({
    address: pool,
    abi: tokenPoolAbi,
    functionName: "getSupportedChains",
    chainId,
    query: { enabled: !!pool, ...q },
  });

  // supply
  const supply = a.asc ? ok<bigint>(supplyQ.data?.[0] as Res) : undefined;

  // drift
  let drift: ChainDrift;
  if (!dex) drift = { kind: "unguarded" };
  else if (dexQ.isLoading || (feedTokens.length > 0 && priceQ.isLoading)) drift = { kind: "loading" };
  else if (!dexQ.data) drift = { kind: "unavailable" };
  else {
    const priceOf = new Map<number, bigint>();
    feedTokens.forEach((ti, k) => {
      const p = ok<readonly [bigint, bigint]>(priceQ.data?.[k] as Res);
      if (p) priceOf.set(ti, p[0]);
    });
    const guarded: GuardedPool[] = [];
    let failed = dexQ.data.every((r) => r.status === "failure");
    pairs.forEach(([x, y], k) => {
      const ix = tokens.indexOf(x);
      const iy = tokens.indexOf(y);
      if (!feedOf(ix) || !feedOf(iy)) return;
      const r = ok<readonly [bigint, bigint]>(dexQ.data?.[tokens.length + k] as Res);
      const px = priceOf.get(ix);
      const py = priceOf.get(iy);
      if (!r || px === undefined || py === undefined) { failed = true; return; }
      const d = poolDriftAbsBps({ reserveA: r[0], reserveB: r[1], decimalsA: x.decimals, decimalsB: y.decimals, priceA18: px, priceB18: py });
      if (d !== undefined) guarded.push({ pair: `${x.symbol}/${y.symbol}`, absBps: d });
    });
    drift = chainDriftStatus(guarded, { loading: false, failed: failed && guarded.length === 0 });
  }

  // lanes
  let lane: LaneHealth;
  if (!pool || lanes.length === 0) lane = laneHealth(pool ? [] : undefined, { loading: false, failed: !pool });
  else if (laneQ.isLoading || inQ.isLoading || supQ.isLoading) lane = laneHealth(undefined, { loading: true, failed: false });
  else {
    const supported = supQ.data as readonly bigint[] | undefined;
    const states: LaneState[] = lanes.map((id, k) => {
      const out = ok<Bucket>(laneQ.data?.[k] as Res);
      const inb = ok<Bucket>(inQ.data?.[k] as Res);
      return {
        to: id,
        configured: supported ? supported.some((x) => x === CHAIN_META[id].ccipSelector) : undefined,
        outbound: out ? { tokens: out.tokens, isEnabled: out.isEnabled, capacity: out.capacity } : undefined,
        inbound: inb ? { tokens: inb.tokens, isEnabled: inb.isEnabled, capacity: inb.capacity } : undefined,
      };
    });
    lane = laneHealth(states, { loading: false, failed: !supported && states.every((x) => !x.outbound) });
  }

  const supplyFailed = !!a.asc && !!supplyQ.data && supply === undefined;
  return { supply, supplyLoading: !!a.asc && supplyQ.isLoading, supplyFailed, drift, lane, laneCount: lanes.length };
}

const tone = {
  mint: "text-mint",
  warn: "text-warn",
  danger: "text-danger",
  slate: "text-slate",
} as const;

function driftLine(d: ChainDrift): { text: string; cls: string; state: string } {
  switch (d.kind) {
    case "loading": return { text: "checking…", cls: tone.slate, state: "loading" };
    case "unguarded": return { text: "unguarded", cls: tone.slate, state: "unguarded" };
    case "unavailable": return { text: "unavailable", cls: tone.slate, state: "unavailable" };
    case "sync": return { text: `in sync · ${d.worst.absBps} bps`, cls: tone.mint, state: "sync" };
    case "warn": return { text: `off oracle · ${d.worst.absBps} bps`, cls: tone.warn, state: "warn" };
    case "blocked": return { text: `needs rebalance · ${d.worst.absBps} bps`, cls: tone.danger, state: "blocked" };
  }
}

const pct = (f: number | undefined) => (f === undefined ? undefined : `${Math.round(f * 100)}%`);

function laneLine(l: LaneHealth): { text: string; cls: string; state: string } {
  switch (l.kind) {
    case "loading": return { text: "checking…", cls: tone.slate, state: "loading" };
    case "none": return { text: "no lanes", cls: tone.slate, state: "none" };
    case "unavailable": return { text: "unavailable", cls: tone.slate, state: "unavailable" };
    case "fail": return { text: `${l.configured}/${l.expected} lanes`, cls: tone.danger, state: "fail" };
    case "warn": return { text: `${l.configured}/${l.expected} lanes · limit low`, cls: tone.warn, state: "warn" };
    case "ok": {
      const cap = pct(l.minOutboundFill);
      return { text: `${l.configured}/${l.expected} lanes${cap ? ` · ${cap} limit free` : ""}`, cls: tone.mint, state: "ok" };
    }
  }
}

function StatusCell({ chainId, report }: { chainId: SupportedChainId; report: (id: number, s: bigint | undefined, settled: boolean) => void }) {
  const m = CHAIN_META[chainId];
  const s = useChainStatus(chainId);
  const settled = !s.supplyLoading;
  const supply = s.supply;
  useEffect(() => {
    report(chainId, supply, settled);
  }, [report, chainId, supply, settled]);
  const d = driftLine(s.drift);
  const l = laneLine(s.lane);
  const worstPair = "worst" in s.drift ? s.drift.worst.pair : undefined;
  return (
    <Link
      href={`/networks?chain=${chainId}#chain-${chainId}`}
      data-testid={`status-cell-${chainId}`}
      data-drift={d.state}
      data-lanes={l.state}
      aria-label={`${m.name}: ASC supply ${fmt(s.supply, 18, 0)}, pool drift ${d.text}, CCIP ${l.text}. Open network details.`}
      className="flex min-h-[7.5rem] w-[11.5rem] shrink-0 snap-start flex-col gap-1.5 rounded-xl border border-line bg-panel/70 p-3 text-xs transition hover:border-cyan focus-visible:border-cyan sm:w-auto sm:min-w-0"
    >
      <span className="flex items-center justify-between gap-2">
        <span className="truncate font-semibold text-sage">{m.short}</span>
        {m.isAscHomeChain && <span className="rounded-full border border-line px-1.5 text-[10px] text-slate">home</span>}
      </span>
      <span className="font-mono text-sm text-mint-soft" data-testid={`status-supply-${chainId}`}>
        {s.supply !== undefined ? `${fmt(s.supply, 18, 0)} ASC` : s.supplyFailed ? "unavailable" : "…"}
      </span>
      <span className={d.cls} title={worstPair ? `Worst guarded pool: ${worstPair}` : undefined}>
        <span className="text-slate">Pools: </span>
        {d.text}
      </span>
      <span className={l.cls}>
        <span className="text-slate">CCIP: </span>
        {l.text}
      </span>
    </Link>
  );
}


/** Small stable callback (identity never changes) so child effects don't re-fire. */
function useStableCallback<A extends unknown[]>(fn: (...a: A) => void) {
  const ref = useRef(fn);
  useEffect(() => {
    ref.current = fn;
  });
  return useCallback((...a: A) => ref.current(...a), []);
}

function SupplyNote({ check }: { check: ReturnType<typeof checkSupply> }) {
  switch (check.kind) {
    case "pending": return null;
    case "partial": return <span className="text-warn"> · {check.missing} unavailable</span>;
    case "match": return <span className="text-mint" data-supply="match"> · matches 10M</span>;
    case "inTransit":
      return (
        <span className="text-slate" data-supply="in-transit" title="A CCIP bridge burns ASC on the source chain before it is minted on the destination.">
          {" "}· {fmt(check.gap, 18, 2)} likely in transit over CCIP (of 10M)
        </span>
      );
    case "mismatch": return <span className="text-warn" data-supply="mismatch"> · differs from 10M by {fmt(check.gap, 18, 2)}</span>;
  }
}

/** Cross-chain status strip: one compact cell per configured chain, horizontally scrollable on phones. */
export function CrossChainStatus() {
  const [supplies, setSupplies] = useState<Record<number, { v: bigint | undefined; settled: boolean }>>({});
  const report = useStableCallback((id: number, v: bigint | undefined, settled: boolean) => {
    setSupplies((prev) => {
      const p = prev[id];
      if (p && p.v === v && p.settled === settled) return prev;
      return { ...prev, [id]: { v, settled } };
    });
  });
  const ids = SUPPORTED_CHAINS.map((c) => c.id as SupportedChainId).filter((id) => !!getAddresses(id).asc);
  const sum = supplySummary(ids.map((id) => supplies[id]?.v));
  const allSettled = ids.every((id) => supplies[id]?.settled);
  return (
    <section className="mt-6" aria-labelledby="xchain-status-title" data-testid="xchain-status">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 id="xchain-status-title" className="text-sm font-semibold text-sage">Cross-chain status</h2>
        <p className="text-xs text-slate" data-testid="xchain-supply-total" aria-live="polite">
          ASC total across {ids.length} networks:{" "}
          <span className="font-mono text-mint-soft">{sum.known ? fmt(sum.total, 18, 2) : "…"}</span>
          <SupplyNote check={checkSupply(sum, allSettled)} />
        </p>
      </div>
      <ul
        className="-mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-[repeat(auto-fit,minmax(10.5rem,1fr))] sm:overflow-visible sm:px-0"
        aria-label="Status by network"
      >
        {ids.map((id) => (
          <li key={id} className="contents">
            <StatusCell chainId={id} report={report} />
          </li>
        ))}
      </ul>
      <p className="mt-1 text-[11px] text-slate">
        Pool drift compares each oracle-guarded pool with Chainlink (warn from 150 bps, swaps revert past 300 bps). Pools are rebalanced manually. Tap a network for details.
      </p>
    </section>
  );
}
