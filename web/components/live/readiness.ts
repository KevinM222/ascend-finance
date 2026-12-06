"use client";

import { erc20Abi } from "viem";
import { useAccount, useReadContracts } from "wagmi";
import { ascendDexAbi } from "@/lib/abis";
import { CHAIN_META, SUPPORTED_CHAINS, type SupportedChainId } from "@/lib/chains";
import { getAddresses, type AscendAddresses } from "@/lib/contracts";
import { tokensFor } from "@/lib/tokens";

export type FeatureKey = "swap" | "liquidity" | "stake" | "bridge" | "vault";

/** Which Ascend contracts each feature needs before it can even render. */
export const FEATURE_NEEDS: Record<FeatureKey, (keyof AscendAddresses)[]> = {
  swap: ["dex"],
  liquidity: ["dex"],
  stake: ["asc", "staking", "dex"],
  bridge: ["asc", "pool"],
  vault: ["vault", "messenger"],
};

/** Contracts published for this chain (address-only check; synchronous). */
export function isFeatureDeployed(chainId: SupportedChainId, feature: FeatureKey): boolean {
  const a = getAddresses(chainId);
  return FEATURE_NEEDS[feature].every((k) => !!a[k]);
}

const laneAbi = [{ type: "function", name: "isSupportedChain", stateMutability: "view", inputs: [{ name: "s", type: "uint64" }], outputs: [{ type: "bool" }] }] as const;

export interface Readiness {
  /** contracts published for this chain */
  deployed: boolean;
  /** deployed AND actually usable right now (e.g. a pool has liquidity, the CCIP lane is linked) */
  ready: boolean;
  /** still reading on-chain state */
  loading: boolean;
  /** single plain reason when deployed but not ready */
  reason?: string;
}

/**
 * Whether a feature is genuinely usable on a chain, not merely deployed:
 *  - swap: at least one Ascend pool holds liquidity
 *  - stake: ASC is obtainable (an ASC pool has liquidity) or the connected wallet already holds ASC
 *  - bridge: the local token pool is linked to the other chain AND the other chain is deployed
 *  - liquidity / vault: usable as soon as deployed (anyone can seed a pool; the vault takes faucet USDC)
 * Pass `null` to skip all reads (used when no gating applies).
 */
export function useFeatureReady(chainId: SupportedChainId, feature: FeatureKey | null): Readiness {
  const a = getAddresses(chainId);
  const m = CHAIN_META[chainId];
  const { address } = useAccount();
  const deployed = feature ? isFeatureDeployed(chainId, feature) : true;
  const tokens = tokensFor(chainId);
  const pairs: [number, number][] = [];
  for (let i = 0; i < tokens.length; i++) for (let j = i + 1; j < tokens.length; j++) pairs.push([i, j]);

  const needsPools = !!feature && deployed && (feature === "swap" || feature === "stake");
  const pools = useReadContracts({
    allowFailure: true,
    contracts: pairs.map(([i, j]) => ({ address: a.dex!, abi: ascendDexAbi, functionName: "getReserves", args: [tokens[i].address, tokens[j].address], chainId }) as const),
    query: { enabled: needsPools, refetchInterval: 30_000 },
  });
  const ascBal = useReadContracts({
    allowFailure: true,
    contracts: [{ address: a.asc!, abi: erc20Abi, functionName: "balanceOf", args: [address!], chainId }],
    query: { enabled: !!feature && deployed && feature === "stake" && !!address },
  });
  const lane = useReadContracts({
    allowFailure: true,
    contracts: [{ address: a.pool!, abi: laneAbi, functionName: "isSupportedChain", args: [CHAIN_META[m.remote].ccipSelector], chainId }],
    query: { enabled: !!feature && deployed && feature === "bridge", refetchInterval: 60_000 },
  });

  if (!feature || !deployed) return { deployed, ready: !feature, loading: false };
  if (feature === "liquidity" || feature === "vault") return { deployed, ready: true, loading: false };

  if (feature === "bridge") {
    const remoteDeployed = isFeatureDeployed(m.remote, "bridge");
    if (!remoteDeployed) return { deployed, ready: false, loading: false, reason: `Contracts are live on ${m.name}. The bridge opens once ${CHAIN_META[m.remote].name} is deployed and the two chains are linked.` };
    if (lane.isLoading) return { deployed, ready: false, loading: true };
    const linked = lane.data?.[0]?.status === "success" && lane.data[0].result === true;
    return linked ? { deployed, ready: true, loading: false } : { deployed, ready: false, loading: false, reason: `Contracts are live on ${m.name}. The bridge opens once the lane to ${CHAIN_META[m.remote].name} is linked.` };
  }

  // swap / stake
  if (pools.isLoading || (feature === "stake" && !!address && ascBal.isLoading)) return { deployed, ready: false, loading: true };
  const seeded = (idx: number[]) => idx.some((p) => {
    const r = pools.data?.[p];
    return r?.status === "success" && (r.result as readonly [bigint, bigint])[0] > 0n && (r.result as readonly [bigint, bigint])[1] > 0n;
  });
  if (feature === "swap") {
    return seeded(pairs.map((_, k) => k))
      ? { deployed, ready: true, loading: false }
      : { deployed, ready: false, loading: false, reason: `Contracts are live on ${m.name}. Swaps open once a pool has liquidity; add some on the Liquidity page to start one.` };
  }
  const ascIdx = pairs.map((p, k) => (tokens[p[0]].symbol === "ASC" || tokens[p[1]].symbol === "ASC" ? k : -1)).filter((k) => k >= 0);
  const holds = ascBal.data?.[0]?.status === "success" && (ascBal.data[0].result as bigint) > 0n;
  return seeded(ascIdx) || holds
    ? { deployed, ready: true, loading: false }
    : { deployed, ready: false, loading: false, reason: `Contracts are live on ${m.name}. Staking opens once ASC is in circulation here (an ASC pool has liquidity) or you hold some.` };
}

/** Chains where a feature is genuinely usable (for status chips). Fixed hook count: one per supported chain. */
export function useFeatureLiveChains(feature: FeatureKey): SupportedChainId[] {
  // SUPPORTED_CHAINS is a module constant, so the number of hooks never changes between renders.
  const ready = SUPPORTED_CHAINS.map((c) => {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    return useFeatureReady(c.id, feature).ready ? c.id : null;
  });
  return ready.filter((x): x is SupportedChainId => x !== null);
}
