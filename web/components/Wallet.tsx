"use client";

import { ConnectButton as RKConnectButton } from "@rainbow-me/rainbowkit";
import { useSwitchChain } from "wagmi";
import { SUPPORTED_CHAINS, CHAIN_META } from "@/lib/chains";
import { useViewChain } from "./ViewChain";

/** RainbowKit modal; opens ONLY when the user clicks (no auto-connect, no popups on load). */
export function ConnectButton() {
  return (
    <div className="rk-connect">
      <RKConnectButton label="Connect wallet" chainStatus="none" showBalance={false} accountStatus="address" />
    </div>
  );
}

export function NetworkSelector({ label = "Network", className = "" }: { label?: string; className?: string } = {}) {
  const { chainId, setSelected, isConnected, wrongNetwork } = useViewChain();
  const { switchChain, isPending } = useSwitchChain();
  return (
    <select
      aria-label={label}
      className={`min-h-11 rounded-xl border glass-bar border-line px-3 py-2 text-sm lg:min-h-0 text-sage outline-none transition hover:border-cyan focus:border-cyan ${className}`}
      value={wrongNetwork ? "" : chainId}
      disabled={isPending}
      onChange={(e) => {
        const id = Number(e.target.value) as (typeof SUPPORTED_CHAINS)[number]["id"];
        setSelected(id);
        if (isConnected) switchChain({ chainId: id });
      }}
    >
      {wrongNetwork && <option value="">Unsupported network</option>}
      {SUPPORTED_CHAINS.map((c) => (
        <option key={c.id} value={c.id}>
          {CHAIN_META[c.id].name}
        </option>
      ))}
    </select>
  );
}
