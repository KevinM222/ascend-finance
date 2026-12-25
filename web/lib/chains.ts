import { arbitrumSepolia, baseSepolia, inkSepolia, lineaSepolia, optimismSepolia, polygonAmoy, robinhoodTestnet, sepolia, unichainSepolia } from "viem/chains";
import { zeroAddress, type Address } from "viem";

/** App actions are testnets only. (lib/wagmi.ts also lists Base/Polygon mainnet purely so wallets
 *  on those networks are recognised and asked to switch; nothing is ever sent there.) */
export const SUPPORTED_CHAINS = [baseSepolia, polygonAmoy, sepolia, arbitrumSepolia, optimismSepolia, lineaSepolia, robinhoodTestnet, unichainSepolia, inkSepolia] as const;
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
  /** Default CCIP destination (vault position sync peer, default bridge target). */
  remote: SupportedChainId;
  /** Every chain this one has a CCIP lane to (verified against Chainlink's directory). */
  lanes: SupportedChainId[];
  /** false where there are no Chainlink data feeds / no USDC (Robinhood testnet): no vault or price guard. */
  hasVault: boolean;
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
    lanes: [polygonAmoy.id, sepolia.id, arbitrumSepolia.id, optimismSepolia.id, robinhoodTestnet.id, unichainSepolia.id, inkSepolia.id],
    hasVault: true,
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
    lanes: [baseSepolia.id, sepolia.id, arbitrumSepolia.id, optimismSepolia.id, robinhoodTestnet.id],
    hasVault: true,
    isAscHomeChain: true,
    vaultAsset: "0x41E94Eb019C0762f9Bfcf9Fb1E58725BfB0e7582",
    vaultAssetLabel: "USDC (Circle testnet)",
    lendingMarketLabel: "MOCK lending market — testnet only, not Aave",
    lendingIsMock: true,
    vaultAssetSource: "Circle's testnet faucet (faucet.circle.com).",
  },
  [sepolia.id]: {
    id: sepolia.id,
    name: "Ethereum Sepolia",
    short: "Sepolia",
    nativeSymbol: "ETH",
    wrappedNativeSymbol: "WETH",
    ccipSelector: 16015286601757825753n,
    ccipRouter: "0x0BF3dE8c5D3e8A2B34D2BEeB17ABfCeBaf363A59",
    usdc: "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238",
    wrappedNative: "0x097D90c9d3E0B50Ca60e1ae45F6A81010f9FB534",
    link: "0x779877A7B0D9E8603169DdbD7836e478b4624789",
    explorer: "https://sepolia.etherscan.io",
    ccipExplorer: "https://ccip.chain.link",
    remote: baseSepolia.id,
    lanes: [baseSepolia.id, polygonAmoy.id, arbitrumSepolia.id, optimismSepolia.id, lineaSepolia.id, robinhoodTestnet.id, unichainSepolia.id, inkSepolia.id],
    hasVault: true,
    isAscHomeChain: false,
    vaultAsset: "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238",
    vaultAssetLabel: "USDC (Circle testnet)",
    lendingMarketLabel: "MOCK lending market — testnet only, not Aave",
    lendingIsMock: true,
    vaultAssetSource: "Circle's testnet faucet (faucet.circle.com).",
  },
  [arbitrumSepolia.id]: {
    id: arbitrumSepolia.id,
    name: "Arbitrum Sepolia",
    short: "Arbitrum",
    nativeSymbol: "ETH",
    wrappedNativeSymbol: "WETH",
    ccipSelector: 3478487238524512106n,
    ccipRouter: "0x2a9C5afB0d0e4BAb2BCdaE109EC4b0c4Be15a165",
    usdc: "0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d",
    wrappedNative: "0xE591bf0A0CF924A0674d7792db046B23CEbF5f34",
    link: "0xb1D4538B4571d411F07960EF2838Ce337FE1E80E",
    explorer: "https://sepolia.arbiscan.io",
    ccipExplorer: "https://ccip.chain.link",
    remote: baseSepolia.id,
    lanes: [baseSepolia.id, polygonAmoy.id, sepolia.id, optimismSepolia.id, robinhoodTestnet.id, unichainSepolia.id, inkSepolia.id],
    hasVault: true,
    isAscHomeChain: false,
    vaultAsset: "0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d",
    vaultAssetLabel: "USDC (Circle testnet)",
    lendingMarketLabel: "MOCK lending market — testnet only, not Aave",
    lendingIsMock: true,
    vaultAssetSource: "Circle's testnet faucet (faucet.circle.com).",
  },
  [optimismSepolia.id]: {
    id: optimismSepolia.id,
    name: "OP Sepolia",
    short: "OP",
    nativeSymbol: "ETH",
    wrappedNativeSymbol: "WETH",
    ccipSelector: 5224473277236331295n,
    ccipRouter: "0x114A20A10b43D4115e5aeef7345a1A71d2a60C57",
    usdc: "0x5fd84259d66Cd46123540766Be93DFE6D43130D7",
    wrappedNative: "0x4200000000000000000000000000000000000006",
    link: "0xE4aB69C077896252FAFBD49EFD26B5D171A32410",
    explorer: "https://sepolia-optimism.etherscan.io",
    ccipExplorer: "https://ccip.chain.link",
    remote: baseSepolia.id,
    lanes: [baseSepolia.id, polygonAmoy.id, sepolia.id, arbitrumSepolia.id, lineaSepolia.id, unichainSepolia.id],
    hasVault: true,
    isAscHomeChain: false,
    vaultAsset: "0x5fd84259d66Cd46123540766Be93DFE6D43130D7",
    vaultAssetLabel: "USDC (Circle testnet)",
    lendingMarketLabel: "MOCK lending market — testnet only, not Aave",
    lendingIsMock: true,
    vaultAssetSource: "Circle's testnet faucet (faucet.circle.com).",
  },
  [lineaSepolia.id]: {
    id: lineaSepolia.id,
    name: "Linea Sepolia",
    short: "Linea",
    nativeSymbol: "ETH",
    wrappedNativeSymbol: "WETH",
    ccipSelector: 5719461335882077547n,
    ccipRouter: "0xB4431A6c63F72916151fEA2864DBB13b8ce80E8a",
    usdc: "0xFEce4462D57bD51A6A552365A011b95f0E16d9B7",
    wrappedNative: "0x06565ed324Ee9fb4DB0FF80B7eDbE4Cb007555a3",
    link: zeroAddress,
    explorer: "https://sepolia.lineascan.build",
    ccipExplorer: "https://ccip.chain.link",
    remote: sepolia.id,
    lanes: [sepolia.id, optimismSepolia.id],
    hasVault: true,
    isAscHomeChain: false,
    vaultAsset: "0xFEce4462D57bD51A6A552365A011b95f0E16d9B7",
    vaultAssetLabel: "USDC (Circle testnet)",
    lendingMarketLabel: "MOCK lending market — testnet only, not Aave",
    lendingIsMock: true,
    vaultAssetSource: "Circle's testnet faucet (faucet.circle.com).",
  },
  [robinhoodTestnet.id]: {
    id: robinhoodTestnet.id,
    name: "Robinhood Chain Testnet",
    short: "Robinhood",
    nativeSymbol: "ETH",
    wrappedNativeSymbol: "WETH",
    ccipSelector: 2032988798112970440n,
    ccipRouter: "0x30D197C6F5bE050D5525dD94d01760FaCdB67e7C",
    usdc: zeroAddress, // no Circle USDC / no Chainlink feeds on this testnet
    wrappedNative: "0x7943e237c7F95DA44E0301572D358911207852Fa",
    link: zeroAddress,
    explorer: "https://explorer.testnet.chain.robinhood.com",
    ccipExplorer: "https://ccip.chain.link",
    remote: baseSepolia.id,
    lanes: [baseSepolia.id, polygonAmoy.id, sepolia.id, arbitrumSepolia.id],
    hasVault: false,
    isAscHomeChain: false,
    vaultAsset: zeroAddress,
    vaultAssetLabel: "n/a",
    lendingMarketLabel: "n/a — vault not available on this chain",
    lendingIsMock: true,
    vaultAssetSource: "The vault is not deployed on Robinhood Chain Testnet: Chainlink publishes no testnet data feeds there.",
  },
  [unichainSepolia.id]: {
    id: unichainSepolia.id,
    name: "Unichain Sepolia",
    short: "Unichain",
    nativeSymbol: "ETH",
    wrappedNativeSymbol: "WETH",
    ccipSelector: 14135854469784514356n,
    ccipRouter: "0x5b7D7CDf03871dc9Eb00830B027e70A75bd3DC95",
    usdc: "0x31d0220469e10c4E71834a79b1f276d740d3768F",
    wrappedNative: "0x4200000000000000000000000000000000000006",
    link: "0xda40816f278Cd049c137F6612822D181065EBfB4",
    explorer: "https://sepolia.uniscan.xyz",
    ccipExplorer: "https://ccip.chain.link",
    remote: sepolia.id,
    lanes: [baseSepolia.id, sepolia.id, arbitrumSepolia.id, optimismSepolia.id],
    hasVault: true,
    isAscHomeChain: false,
    vaultAsset: "0x31d0220469e10c4E71834a79b1f276d740d3768F",
    vaultAssetLabel: "USDC (Circle testnet)",
    lendingMarketLabel: "MOCK lending market — testnet only, not Aave",
    lendingIsMock: true,
    vaultAssetSource: "Circle's testnet faucet (faucet.circle.com).",
  },
  [inkSepolia.id]: {
    id: inkSepolia.id,
    name: "Ink Sepolia",
    short: "Ink",
    nativeSymbol: "ETH",
    wrappedNativeSymbol: "WETH",
    ccipSelector: 9763904284804119144n,
    ccipRouter: "0x17fCda531D8E43B4e2a2A2492FBcd4507a1685A1",
    usdc: "0xbE57BAC491DE9A260aBB6BA2c9Ad4c5D2Eaea09a",
    wrappedNative: "0x4200000000000000000000000000000000000006",
    link: "0x3423C922911956b1Ccbc2b5d4f38216a6f4299b4",
    explorer: "https://explorer-sepolia.inkonchain.com",
    ccipExplorer: "https://ccip.chain.link",
    remote: sepolia.id,
    lanes: [baseSepolia.id, sepolia.id, arbitrumSepolia.id],
    hasVault: true,
    isAscHomeChain: false,
    vaultAsset: "0xbE57BAC491DE9A260aBB6BA2c9Ad4c5D2Eaea09a",
    vaultAssetLabel: "USDC (Circle testnet)",
    lendingMarketLabel: "MOCK lending market — testnet only, not Aave",
    lendingIsMock: true,
    vaultAssetSource: "Circle's testnet faucet (faucet.circle.com).",
  },
};

export function isSupportedChain(id: number | undefined): id is SupportedChainId {
  return id !== undefined && id in CHAIN_META;
}
