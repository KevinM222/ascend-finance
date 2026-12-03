"use client";

import { useState, type ReactNode } from "react";
import { WagmiProvider, type State } from "wagmi";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { wagmiConfig } from "@/lib/wagmi";
import { ViewChainProvider } from "@/components/ViewChain";

export function Providers({ children, initialState }: { children: ReactNode; initialState?: State }) {
  const [queryClient] = useState(() => new QueryClient());
  return (
    // reconnectOnMount=false: the wallet is only ever connected after an explicit user click.
    <WagmiProvider config={wagmiConfig} initialState={initialState} reconnectOnMount={false}>
      <QueryClientProvider client={queryClient}>
        <ViewChainProvider>{children}</ViewChainProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
