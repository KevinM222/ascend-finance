import { isAddress, type Address } from "viem";
import { baseSepolia, polygonAmoy } from "viem/chains";
import type { SupportedChainId } from "./chains";

/**
 * Deployed Ascend addresses per testnet. Nothing is deployed yet — fill these in via env
 * (see web/.env.example) after Kevin approves a testnet deployment.
 */
export interface AscendAddresses {
  asc?: Address;
  staking?: Address;
  dex?: Address;
  vault?: Address;
  messenger?: Address;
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
  },
  [polygonAmoy.id]: {
    asc: addr(process.env.NEXT_PUBLIC_POLYGON_AMOY_ASC),
    staking: addr(process.env.NEXT_PUBLIC_POLYGON_AMOY_STAKING),
    dex: addr(process.env.NEXT_PUBLIC_POLYGON_AMOY_DEX),
    vault: addr(process.env.NEXT_PUBLIC_POLYGON_AMOY_VAULT),
    messenger: addr(process.env.NEXT_PUBLIC_POLYGON_AMOY_MESSENGER),
  },
};

export function getAddresses(chainId: SupportedChainId): AscendAddresses {
  return ADDRESSES[chainId];
}
