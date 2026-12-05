"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { useAccount } from "wagmi";
import { baseSepolia } from "viem/chains";
import { isSupportedChain, type SupportedChainId } from "@/lib/chains";

const Ctx = createContext<{ selected: SupportedChainId; setSelected: (c: SupportedChainId) => void } | null>(null);

export function ViewChainProvider({ children }: { children: ReactNode }) {
  const [selected, setSelected] = useState<SupportedChainId>(baseSepolia.id);
  return <Ctx.Provider value={{ selected, setSelected }}>{children}</Ctx.Provider>;
}

/**
 * The chain the UI is showing. When a wallet is connected it follows the wallet; otherwise it
 * follows the network selector. `wrongNetwork` = wallet is on an unsupported chain (e.g. a mainnet).
 */
export function useViewChain() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("ViewChainProvider missing");
  // useAccount().chainId is the wallet's real chain, even one not in the wagmi config (e.g.
  // Ethereum mainnet); useChainId() would silently fall back to a configured chain.
  const { isConnected, chainId: walletChain } = useAccount();
  const wrongNetwork = isConnected && !isSupportedChain(walletChain);
  const chainId: SupportedChainId = isConnected && isSupportedChain(walletChain) ? walletChain : ctx.selected;
  return { chainId, wrongNetwork, setSelected: ctx.setSelected, isConnected };
}
