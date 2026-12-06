"use client";

import { erc20Abi, type Address } from "viem";
import { useBalance, useBlock, useGasPrice, useReadContract, useReadContracts } from "wagmi";
import { ccipRouterAbi } from "@/lib/abis";
import { CHAIN_META, type SupportedChainId } from "@/lib/chains";
import type { FeeMode } from "@/lib/ccip";
import {
  AAVE_BASE,
  FEEDS,
  RMN_PROXY,
  aggregatorAbi,
  deriveNativeUsd,
  isStale,
  rmnAbi,
  routerLaneAbi,
  sampleTransferMessage,
  to18,
  utilisationBps,
  walletTokens,
} from "@/lib/live";

const QUOTE_RECEIVER: Address = "0x000000000000000000000000000000000000dEaD";

export interface FeedReading {
  key: string;
  pair: string;
  usd?: bigint; // 1e18 (for */USD) or ratio 1e18 for LINK/native
  updatedAt?: number;
  stale: boolean;
}

/** Live Chainlink prices on one chain, plus the native token's USD price (derived on Amoy). */
export function usePrices(chainId: SupportedChainId) {
  const f = FEEDS[chainId];
  const keys = ["ethUsd", "linkUsd", "usdcUsd", "linkNative"] as const;
  const present = keys.filter((k) => !!f[k]);
  const q = useReadContracts({
    allowFailure: true,
    contracts: present.map((k) => ({ address: f[k]!.address, abi: aggregatorAbi, functionName: "latestRoundData", chainId }) as const),
    query: { refetchInterval: 60_000, enabled: present.length > 0 },
  });
  const readings: FeedReading[] = keys.map((k) => {
    const info = f[k];
    const idx = present.indexOf(k);
    const r = idx >= 0 ? q.data?.[idx] : undefined;
    if (!info || r?.status !== "success") return { key: k, pair: info?.pair ?? k, stale: false };
    const [, answer, , updatedAt] = r.result as readonly [bigint, bigint, bigint, bigint, bigint];
    const ts = Number(updatedAt);
    return { key: k, pair: info.pair, usd: to18(answer, info.decimals), updatedAt: ts, stale: isStale(ts, info.heartbeat) };
  });
  const by = Object.fromEntries(readings.map((r) => [r.key, r])) as Record<(typeof keys)[number], FeedReading>;
  const nativeUsd =
    CHAIN_META[chainId].nativeSymbol === "ETH"
      ? by.ethUsd.usd
      : by.linkUsd.usd !== undefined && by.linkNative.usd !== undefined
        ? deriveNativeUsd(by.linkUsd.usd, by.linkNative.usd)
        : undefined;
  return { readings, by, nativeUsd, isLoading: present.length > 0 && q.isLoading, isError: q.isError && !q.data, refetch: q.refetch };
}

/** Block height, gas price and CCIP lane health for one chain. */
export function useNetworkPulse(chainId: SupportedChainId) {
  const m = CHAIN_META[chainId];
  const block = useBlock({ chainId, watch: false, query: { refetchInterval: 15_000 } });
  const gas = useGasPrice({ chainId, query: { refetchInterval: 30_000 } });
  const lane = useReadContracts({
    allowFailure: true,
    contracts: [
      { address: RMN_PROXY[chainId], abi: rmnAbi, functionName: "isCursed", chainId },
      { address: m.ccipRouter, abi: routerLaneAbi, functionName: "isChainSupported", args: [CHAIN_META[m.remote].ccipSelector], chainId },
    ],
    query: { refetchInterval: 120_000 },
  });
  const cursed = lane.data?.[0]?.status === "success" ? (lane.data[0].result as boolean) : undefined;
  const laneOpen = lane.data?.[1]?.status === "success" ? (lane.data[1].result as boolean) : undefined;
  return {
    blockNumber: block.data?.number,
    blockTime: block.data ? Number(block.data.timestamp) : undefined,
    gasPrice: gas.data,
    cursed,
    laneOpen,
    rpcDown: block.isError && !block.data,
    isLoading: block.isLoading,
  };
}

/** Live CCIP fee quote for a sample 1-token transfer to the other testnet (paid by the sender). */
export function useLaneQuote(source: SupportedChainId, feeMode: FeeMode, receiver?: Address) {
  const src = CHAIN_META[source];
  const dst = CHAIN_META[src.remote];
  const message = sampleTransferMessage(source, receiver ?? QUOTE_RECEIVER, feeMode);
  const q = useReadContract({
    address: src.ccipRouter,
    abi: ccipRouterAbi,
    functionName: "getFee",
    args: [dst.ccipSelector, message],
    chainId: source,
    query: { refetchInterval: 60_000 },
  });
  return { fee: q.data, isLoading: q.isLoading, error: q.error, symbol: feeMode === "link" ? "LINK" : src.nativeSymbol };
}

/** Aave v3 Base Sepolia USDC market: total supplied, available cash, utilisation. */
export function useAaveMarket() {
  const chainId = 84532 as const;
  const q = useReadContracts({
    allowFailure: true,
    contracts: [
      { address: AAVE_BASE.aToken, abi: erc20Abi, functionName: "totalSupply", chainId },
      { address: AAVE_BASE.asset, abi: erc20Abi, functionName: "balanceOf", args: [AAVE_BASE.aToken], chainId },
    ],
    query: { refetchInterval: 60_000 },
  });
  const supplied = q.data?.[0]?.status === "success" ? (q.data[0].result as bigint) : undefined;
  const cash = q.data?.[1]?.status === "success" ? (q.data[1].result as bigint) : undefined;
  return {
    supplied,
    cash,
    utilisationBps: supplied !== undefined && cash !== undefined ? utilisationBps(supplied, cash) : undefined,
    isLoading: q.isLoading,
    isError: q.isError && !q.data,
  };
}

/** The connected wallet's real native + token balances on one chain. */
export function useWalletBalances(chainId: SupportedChainId, address?: Address) {
  const tokens = walletTokens(chainId);
  const native = useBalance({ address, chainId, query: { enabled: !!address } });
  const q = useReadContracts({
    allowFailure: true,
    contracts: tokens.map((t) => ({ address: t.address, abi: erc20Abi, functionName: "balanceOf", args: [address!], chainId }) as const),
    query: { enabled: !!address },
  });
  return {
    native: native.data?.value,
    tokens: tokens.map((t, i) => ({ ...t, balance: q.data?.[i]?.status === "success" ? (q.data[i].result as bigint) : undefined })),
    isLoading: native.isLoading || q.isLoading,
  };
}
