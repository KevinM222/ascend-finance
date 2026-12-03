"use client";

import "@rainbow-me/rainbowkit/styles.css";
import { useState, type ReactNode } from "react";
import { WagmiProvider } from "wagmi";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RainbowKitProvider, darkTheme } from "@rainbow-me/rainbowkit";
import { baseSepolia } from "viem/chains";
import { wagmiConfig } from "@/lib/wagmi";
import { ViewChainProvider } from "@/components/ViewChain";

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());
  return (
    // reconnectOnMount=false: the wallet is only ever connected after an explicit user click.
    <WagmiProvider config={wagmiConfig} reconnectOnMount={false}>
      <QueryClientProvider client={queryClient}>
        <RainbowKitProvider
          initialChain={baseSepolia}
          theme={darkTheme({ accentColor: "#34dadb", accentColorForeground: "#08141e", borderRadius: "large" })}
          appInfo={{ appName: "Ascend Finance (testnet)", disclaimer: () => <span>Testnets only. Ascend never holds your keys or funds.</span> }}
        >
          <ViewChainProvider>{children}</ViewChainProvider>
        </RainbowKitProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
