import { createConfig, http } from "wagmi";
import { injected } from "wagmi/connectors";
import { baseSepolia, polygonAmoy } from "viem/chains";

export const wagmiConfig = createConfig({
  chains: [baseSepolia, polygonAmoy],
  connectors: [injected({ shimDisconnect: true })], // any EIP-1193 browser wallet (MetaMask, Coinbase Wallet ext, Rabby…)
  transports: {
    [baseSepolia.id]: http(process.env.NEXT_PUBLIC_BASE_SEPOLIA_RPC_URL || undefined),
    [polygonAmoy.id]: http(process.env.NEXT_PUBLIC_POLYGON_AMOY_RPC_URL || "https://polygon-amoy-bor-rpc.publicnode.com"),
  },
  ssr: true,
});

declare module "wagmi" {
  interface Register {
    config: typeof wagmiConfig;
  }
}
