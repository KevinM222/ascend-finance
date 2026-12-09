"use client";

import "@rainbow-me/rainbowkit/styles.css";
import { useEffect, useState, type ReactNode } from "react";
import { WagmiProvider, useAccount, useReconnect } from "wagmi";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RainbowKitProvider } from "@rainbow-me/rainbowkit";
import { baseSepolia } from "viem/chains";
import { wagmiConfig } from "@/lib/wagmi";
import { shouldReconnectOnReturn } from "@/lib/walletReconnect";
import { ascendRainbowTheme } from "@/lib/rainbowTheme";
import { ViewChainProvider } from "@/components/ViewChain";
import { ChainParamSync } from "@/components/ChainParamSync";

/**
 * Restore a previously approved session when the user returns from a wallet app
 * (iOS Safari often reloads, or the page is frozen, after a WalletConnect/MetaMask deep link).
 * This never opens the connect modal; it only reconnects an existing session.
 */
function ReconnectOnReturn() {
  const { reconnect } = useReconnect();
  const { isConnected, isConnecting, isReconnecting } = useAccount();
  useEffect(() => {
    const onReturn = () => {
      if (
        shouldReconnectOnReturn({
          visible: document.visibilityState === "visible",
          isConnected,
          isConnecting,
          isReconnecting,
        })
      ) {
        void reconnect();
      }
    };
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("pageshow", onReturn);
    return () => {
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("pageshow", onReturn);
    };
  }, [reconnect, isConnected, isConnecting, isReconnecting]);
  return null;
}

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());
  return (
    // reconnectOnMount restores a session the user already approved. It does not open the
    // connect modal on first visit. Needed so iPhone users returning from MetaMask / Coinbase
    // Wallet still appear connected (the wallet app already shows "connected").
    <WagmiProvider config={wagmiConfig} reconnectOnMount>
      <QueryClientProvider client={queryClient}>
        <RainbowKitProvider
          initialChain={baseSepolia}
          theme={ascendRainbowTheme}
          appInfo={{ appName: "Ascend Finance (testnet)", disclaimer: () => <span>Testnets only. Ascend never holds your keys or funds.</span> }}
        >
          <ReconnectOnReturn />
          <ViewChainProvider>
            <ChainParamSync />
            {children}
          </ViewChainProvider>
        </RainbowKitProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
