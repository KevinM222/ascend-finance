"use client";

import { Suspense, useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { useAccount, useSwitchChain } from "wagmi";
import { isSupportedChain } from "@/lib/chains";
import { useViewChain } from "./ViewChain";

/** Parse a `?chain=` deep-link value into a supported testnet id (pure; unit-tested). */
export function parseChainParam(v: string | null | undefined) {
  if (!v || !/^\d+$/.test(v)) return undefined;
  const id = Number(v);
  return isSupportedChain(id) ? id : undefined;
}

/**
 * Deep links like `/swap?chain=421614` preselect that testnet: the viewing chain is set and, when a wallet
 * is connected on another network, the wallet is asked to switch (a normal wallet prompt; nothing is sent).
 * Applied once per link; manual network changes afterwards are never overridden.
 */
function Sync() {
  const sp = useSearchParams();
  const raw = sp.get("chain");
  const { setSelected } = useViewChain();
  const { status, chainId: walletChain } = useAccount();
  const { switchChain } = useSwitchChain();
  const applied = useRef<string | null>(null);
  useEffect(() => {
    if (!raw) { applied.current = null; return; }
    if (applied.current === raw) return;
    const id = parseChainParam(raw);
    if (!id) return;
    if (status === "connecting" || status === "reconnecting") return; // wait until the wallet session is restored
    applied.current = raw;
    setSelected(id);
    if (status === "connected" && walletChain !== id) switchChain({ chainId: id });
  }, [raw, status, walletChain, setSelected, switchChain]);
  return null;
}

export function ChainParamSync() {
  return (
    <Suspense fallback={null}>
      <Sync />
    </Suspense>
  );
}
