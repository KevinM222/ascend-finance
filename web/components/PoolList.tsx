"use client";

import { useReadContracts } from "wagmi";
import { formatUnits } from "viem";
import { ascendDexAbi } from "@/lib/abis";
import { getAddresses } from "@/lib/contracts";
import { CHAIN_META, type SupportedChainId } from "@/lib/chains";
import { tokensFor, type TokenInfo } from "@/lib/tokens";
import { fmtUsd, poolDepthUsd } from "@/lib/depth";
import { usePrices } from "@/components/live/hooks";

export function usdPriceOf(t: TokenInfo, chainId: SupportedChainId, nativeUsd?: number, usdcUsd?: number): number | undefined {
  if (t.symbol.startsWith("USDC")) return usdcUsd ?? 1;
  if (t.address.toLowerCase() === CHAIN_META[chainId].wrappedNative.toLowerCase()) return nativeUsd;
  return undefined; // ASC has no market price
}

/** Live list of pools with liquidity on one chain, with approximate USD depth. */
export function usePools(chainId: SupportedChainId) {
  const dex = getAddresses(chainId).dex;
  const tokens = tokensFor(chainId);
  const pairs: [TokenInfo, TokenInfo][] = [];
  for (let i = 0; i < tokens.length; i++) for (let j = i + 1; j < tokens.length; j++) pairs.push([tokens[i], tokens[j]]);
  const q = useReadContracts({
    allowFailure: true,
    contracts: dex ? pairs.map(([a, b]) => ({ address: dex, abi: ascendDexAbi, functionName: "getReserves", args: [a.address, b.address], chainId }) as const) : [],
    query: { enabled: !!dex, refetchInterval: 60_000 },
  });
  const { nativeUsd, by } = usePrices(chainId);
  // Robinhood testnet has no feeds: its gas token is ETH, so use Ethereum Sepolia's ETH/USD for the estimate.
  const ref = usePrices(11155111);
  const nUsd = nativeUsd ?? (CHAIN_META[chainId].nativeSymbol === "ETH" ? ref.nativeUsd : undefined);
  const n = nUsd !== undefined ? Number(formatUnits(nUsd, 18)) : undefined;
  const u = by.usdcUsd.usd !== undefined ? Number(formatUnits(by.usdcUsd.usd, 18)) : undefined;
  const pools = pairs
    .map(([a, b], i) => {
      const r = q.data?.[i];
      if (r?.status !== "success") return undefined;
      const [ra, rb] = r.result as readonly [bigint, bigint];
      if (ra === 0n || rb === 0n) return undefined;
      const usd = poolDepthUsd({ reserveA: ra, decimalsA: a.decimals, usdA: usdPriceOf(a, chainId, n, u), reserveB: rb, decimalsB: b.decimals, usdB: usdPriceOf(b, chainId, n, u) });
      return { a, b, ra, rb, usd };
    })
    .filter((x): x is NonNullable<typeof x> => !!x);
  return { pools, isLoading: q.isLoading };
}

export function PoolList({ chainId }: { chainId: SupportedChainId }) {
  const { pools, isLoading } = usePools(chainId);
  if (isLoading) return <p className="text-xs text-slate">Reading pools…</p>;
  if (!pools.length) return <p className="text-xs text-warn">No pools with liquidity yet.</p>;
  return (
    <ul className="space-y-1 text-xs">
      {pools.map((p) => (
        <li key={`${p.a.address}-${p.b.address}`} className="flex justify-between gap-2">
          <span className="text-sage">{p.a.symbol} / {p.b.symbol}</span>
          <span className="font-mono text-mint-soft">{p.usd !== undefined ? `≈ ${fmtUsd(p.usd)} depth` : "depth n/a"}</span>
        </li>
      ))}
    </ul>
  );
}
