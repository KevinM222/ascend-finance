"use client";

import { useMemo } from "react";
import { useQueries } from "@tanstack/react-query";
import { useConfig } from "wagmi";
import { multicall, readContract } from "wagmi/actions";
import type { Address } from "viem";
import { SUPPORTED_CHAINS, type SupportedChainId } from "@/lib/chains";
import { getAddresses } from "@/lib/contracts";
import { ascendVaultAbi } from "@/lib/abis";
import {
  REFERENCE_ETH_CHAIN, aggregatePortfolio, parseChain, planChain, priceChain, referenceEthPrice, valueChain, vaultSharesFrom,
  type ChainHoldings, type ChainState, type RawResult,
} from "@/lib/portfolio";

const RPC_TIMEOUT_MS = 20_000;
function withTimeout<T>(p: Promise<T>, ms = RPC_TIMEOUT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("RPC timed out")), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

/**
 * Read-only portfolio across every supported testnet. One Multicall3 request per chain (balances, LP
 * shares + pool state, vault, staking and Chainlink feeds together); each chain is its own query, so
 * an RPC failure on one chain shows that chain as unavailable and never breaks the rest.
 */
export function usePortfolio(address: Address | undefined) {
  const config = useConfig();
  const queries = useQueries({
    queries: SUPPORTED_CHAINS.map((c) => ({
      queryKey: ["portfolio", c.id, address?.toLowerCase()],
      enabled: !!address,
      retry: 1,
      retryDelay: 1_500,
      staleTime: 30_000,
      refetchInterval: 60_000,
      queryFn: async (): Promise<ChainHoldings> => {
        const plan = planChain(c.id, address!);
        const raw = await withTimeout(multicall(config, { chainId: c.id, contracts: plan.calls as never, allowFailure: true }));
        const results = raw as unknown as RawResult[];
        // second stage (only when the wallet holds vault shares): what those shares are worth in USDC
        let assets: bigint | undefined;
        const shares = vaultSharesFrom(plan, results);
        const vault = getAddresses(c.id).vault;
        if (shares > 0n && vault) {
          try {
            assets = (await withTimeout(readContract(config, { chainId: c.id, address: vault, abi: ascendVaultAbi, functionName: "convertToAssets", args: [shares] }))) as bigint;
          } catch { /* leave undefined: shares are still shown */ }
        }
        return parseChain(plan, results, assets);
      },
    })),
  });

  const refHoldings = queries[SUPPORTED_CHAINS.findIndex((c) => c.id === REFERENCE_ETH_CHAIN)]?.data;
  const dataKey = queries.map((q) => `${q.dataUpdatedAt}:${q.status}`).join(",");
  const states: ChainState[] = useMemo(() => {
    const ref = referenceEthPrice(refHoldings);
    return SUPPORTED_CHAINS.map((c, i): ChainState => {
      const q = queries[i];
      if (q.data) {
        return { chainId: c.id, status: "ok", holdings: q.data, valued: valueChain(q.data, priceChain(q.data, ref)) };
      }
      if (q.isError) return { chainId: c.id, status: "unavailable", error: q.error instanceof Error ? q.error.message : "RPC error" };
      return { chainId: c.id, status: "loading" };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataKey, refHoldings]);

  const summary = useMemo(() => aggregatePortfolio(states), [states]);
  const refreshing = queries.some((q) => q.isFetching);
  return {
    states,
    summary,
    refreshing,
    refetch: () => queries.forEach((q) => void q.refetch()),
    refetchChain: (id: SupportedChainId) => void queries[SUPPORTED_CHAINS.findIndex((c) => c.id === id)]?.refetch(),
    updatedAt: Math.max(0, ...queries.map((q) => q.dataUpdatedAt)),
  };
}
