import { isAddress, type Address } from "viem";
import { arbitrumSepolia, baseSepolia, inkSepolia, lineaSepolia, optimismSepolia, polygonAmoy, robinhoodTestnet, sepolia, unichainSepolia } from "viem/chains";
import type { SupportedChainId } from "./chains";
import { DEPLOYMENTS } from "./deployments.generated";

/**
 * Deployed Ascend addresses per testnet. Source of truth: /deployments/<chainId>.json, synced
 * into lib/deployments.generated.ts. NEXT_PUBLIC_* env vars override per address.
 */
export interface AscendAddresses {
  asc?: Address;
  staking?: Address;
  dex?: Address;
  vault?: Address;
  messenger?: Address;
  /** CCIP BurnMintTokenPool for ASC on this chain (rate-limit readout on the bridge page). */
  pool?: Address;
}

function addr(v: string | undefined): Address | undefined {
  return v && isAddress(v) ? (v as Address) : undefined;
}

// NEXT_PUBLIC_* must be referenced literally so Next.js can inline them at build time.
const ADDRESSES: Record<SupportedChainId, AscendAddresses> = {
  [baseSepolia.id]: {
    asc: addr(process.env.NEXT_PUBLIC_BASE_SEPOLIA_ASC),
    staking: addr(process.env.NEXT_PUBLIC_BASE_SEPOLIA_STAKING),
    dex: addr(process.env.NEXT_PUBLIC_BASE_SEPOLIA_DEX),
    vault: addr(process.env.NEXT_PUBLIC_BASE_SEPOLIA_VAULT),
    messenger: addr(process.env.NEXT_PUBLIC_BASE_SEPOLIA_MESSENGER),
    pool: addr(process.env.NEXT_PUBLIC_BASE_SEPOLIA_POOL),
  },
  [polygonAmoy.id]: {
    asc: addr(process.env.NEXT_PUBLIC_POLYGON_AMOY_ASC),
    staking: addr(process.env.NEXT_PUBLIC_POLYGON_AMOY_STAKING),
    dex: addr(process.env.NEXT_PUBLIC_POLYGON_AMOY_DEX),
    vault: addr(process.env.NEXT_PUBLIC_POLYGON_AMOY_VAULT),
    messenger: addr(process.env.NEXT_PUBLIC_POLYGON_AMOY_MESSENGER),
    pool: addr(process.env.NEXT_PUBLIC_POLYGON_AMOY_POOL),
  },
  // Newer chains read /deployments only (no per-address env overrides).
  [sepolia.id]: {},
  [arbitrumSepolia.id]: {},
  [optimismSepolia.id]: {},
  [lineaSepolia.id]: {},
  [robinhoodTestnet.id]: {},
  [unichainSepolia.id]: {},
  [inkSepolia.id]: {},
};

export function getAddresses(chainId: SupportedChainId): AscendAddresses {
  const file = DEPLOYMENTS[chainId] ?? {};
  const env = ADDRESSES[chainId];
  return {
    asc: env.asc ?? file.asc,
    staking: env.staking ?? file.staking,
    dex: env.dex ?? file.dex,
    vault: env.vault ?? file.vault,
    messenger: env.messenger ?? file.messenger,
    pool: env.pool ?? file.pool,
  };
}
