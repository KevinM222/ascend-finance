import { connectorsForWallets } from "@rainbow-me/rainbowkit";
import { coinbaseWallet, injectedWallet, metaMaskWallet, rainbowWallet, walletConnectWallet } from "@rainbow-me/rainbowkit/wallets";
import { createConfig, http } from "wagmi";
import { arbitrumSepolia, base, baseSepolia, inkSepolia, lineaSepolia, optimismSepolia, polygon, polygonAmoy, robinhoodTestnet, sepolia, unichainSepolia } from "viem/chains";

/**
 * Wallet chains: the seven CCIP testnets (Base, Polygon Amoy, Ethereum, Arbitrum, OP, Linea Sepolia, Robinhood Chain) plus Base/Polygon mainnet, so any wallet on these networks is
 * recognised. App ACTIONS are testnet-only (see lib/chains.ts SUPPORTED_CHAINS); on Base/Polygon
 * mainnet the UI shows "unsupported network" and offers to switch to a testnet.
 *
 * WalletConnect is enabled only when NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID is set; without it the
 * app still works with injected wallets (MetaMask, Rabby, …) and Coinbase Wallet.
 */
export const WALLETCONNECT_PROJECT_ID = process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID ?? "";
const hasWC = WALLETCONNECT_PROJECT_ID.length > 0;

const connectors = connectorsForWallets(
  [
    {
      groupName: "Recommended",
      wallets: hasWC ? [injectedWallet, metaMaskWallet, coinbaseWallet, rainbowWallet, walletConnectWallet] : [injectedWallet, coinbaseWallet],
    },
  ],
  // projectId is only used by WalletConnect-based wallets, which are excluded when unset.
  { appName: "Ascend Finance (testnet)", projectId: hasWC ? WALLETCONNECT_PROJECT_ID : "unset" },
);

export const wagmiConfig = createConfig({
  chains: [baseSepolia, polygonAmoy, sepolia, arbitrumSepolia, optimismSepolia, lineaSepolia, robinhoodTestnet, unichainSepolia, inkSepolia, base, polygon],
  connectors,
  transports: {
    [baseSepolia.id]: http(process.env.NEXT_PUBLIC_BASE_SEPOLIA_RPC_URL || undefined),
    [polygonAmoy.id]: http(process.env.NEXT_PUBLIC_POLYGON_AMOY_RPC_URL || "https://polygon-amoy-bor-rpc.publicnode.com"),
    [sepolia.id]: http(process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com"),
    [arbitrumSepolia.id]: http(process.env.NEXT_PUBLIC_ARBITRUM_SEPOLIA_RPC_URL || "https://sepolia-rollup.arbitrum.io/rpc"),
    [optimismSepolia.id]: http(process.env.NEXT_PUBLIC_OP_SEPOLIA_RPC_URL || "https://sepolia.optimism.io"),
    [lineaSepolia.id]: http(process.env.NEXT_PUBLIC_LINEA_SEPOLIA_RPC_URL || "https://rpc.sepolia.linea.build"),
    [robinhoodTestnet.id]: http(process.env.NEXT_PUBLIC_ROBINHOOD_TESTNET_RPC_URL || "https://rpc.testnet.chain.robinhood.com"),
    [unichainSepolia.id]: http(process.env.NEXT_PUBLIC_UNICHAIN_SEPOLIA_RPC_URL || "https://sepolia.unichain.org"),
    [inkSepolia.id]: http(process.env.NEXT_PUBLIC_INK_SEPOLIA_RPC_URL || "https://rpc-gel-sepolia.inkonchain.com"),
    [base.id]: http(),
    [polygon.id]: http(),
  },
  ssr: true,
});

declare module "wagmi" {
  interface Register {
    config: typeof wagmiConfig;
  }
}
