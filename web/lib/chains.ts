import { baseSepolia, polygonAmoy } from "viem/chains";
import type { Address } from "viem";

/** App actions are testnets only. (lib/wagmi.ts also lists Base/Polygon mainnet purely so wallets
 *  on those networks are recognised and asked to switch; nothing is ever sent there.) */
export const SUPPORTED_CHAINS = [baseSepolia, polygonAmoy] as const;
export type SupportedChainId = (typeof SUPPORTED_CHAINS)[number]["id"];

export interface ChainMeta {
  id: SupportedChainId;
  name: string;
  short: string;
  nativeSymbol: "ETH" | "POL";
  wrappedNativeSymbol: "WETH" | "WPOL";
  ccipSelector: bigint;
  ccipRouter: Address;
  usdc: Address;
  wrappedNative: Address;
  link: Address;
  explorer: string;
  ccipExplorer: string;
  remote: SupportedChainId;
  isAscHomeChain: boolean;
  /** Asset the USDC vault accepts on this chain. */
  vaultAsset: Address;
  vaultAssetLabel: string;
  /** Lending market the vault supplies to. */
  lendingMarketLabel: string;
  lendingIsMock: boolean;
  vaultAssetSource: string;
}

export const CHAIN_META: Record<SupportedChainId, ChainMeta> = {
  [baseSepolia.id]: {
    id: baseSepolia.id,
    name: "Base Sepolia",
    short: "Base",
    nativeSymbol: "ETH",
    wrappedNativeSymbol: "WETH",
    ccipSelector: 10344971235874465080n,
    ccipRouter: "0xD3b06cEbF099CE7DA4AcCf578aaebFDBd6e88a93",
    usdc: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
    wrappedNative: "0x4200000000000000000000000000000000000006",
    link: "0xE4aB69C077896252FAFBD49EFD26B5D171A32410",
    explorer: "https://sepolia.basescan.org",
    ccipExplorer: "https://ccip.chain.link",
    remote: polygonAmoy.id,
    isAscHomeChain: false,
    vaultAsset: "0xba50Cd2A20f6DA35D788639E581bca8d0B5d4D5f",
    vaultAssetLabel: "USDC (Aave testnet)",
    lendingMarketLabel: "Aave v3 — Base Sepolia market",
    lendingIsMock: false,
    vaultAssetSource: "Aave's testnet faucet (app.aave.com → testnet mode → Faucet). This is Aave's test USDC, not Circle USDC.",
  },
  [polygonAmoy.id]: {
    id: polygonAmoy.id,
    name: "Polygon Amoy",
    short: "Polygon",
    nativeSymbol: "POL",
    wrappedNativeSymbol: "WPOL",
    ccipSelector: 16281711391670634445n,
    ccipRouter: "0x9C32fCB86BF0f4a1A8921a9Fe46de3198bb884B2",
    usdc: "0x41E94Eb019C0762f9Bfcf9Fb1E58725BfB0e7582",
    wrappedNative: "0x360ad4f9a9A8EFe9A8DCB5f461c4Cc1047E1Dcf9",
    link: "0x0Fd9e8d3aF1aaee056EB9e802c3A762a667b1904",
    explorer: "https://amoy.polygonscan.com",
    ccipExplorer: "https://ccip.chain.link",
    remote: baseSepolia.id,
    isAscHomeChain: true,
    vaultAsset: "0x41E94Eb019C0762f9Bfcf9Fb1E58725BfB0e7582",
    vaultAssetLabel: "USDC (Circle testnet)",
    lendingMarketLabel: "MOCK lending market — testnet only, not Aave",
    lendingIsMock: true,
    vaultAssetSource: "Circle's testnet faucet (faucet.circle.com).",
  },
};

export function isSupportedChain(id: number | undefined): id is SupportedChainId {
  return id !== undefined && id in CHAIN_META;
}
