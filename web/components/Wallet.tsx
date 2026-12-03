"use client";

import { useState } from "react";
import { useConnect, useConnection, useConnectors, useDisconnect, useSwitchChain } from "wagmi";
import { SUPPORTED_CHAINS, CHAIN_META } from "@/lib/chains";
import { shortAddr } from "@/lib/format";
import { useViewChain } from "./ViewChain";
import { btnGhostCls } from "./ui";

/** Wallet connection happens ONLY when the user clicks here (no auto-connect, no popups on load). */
export function ConnectButton() {
  const { address, isConnected } = useConnection();
  const connectors = useConnectors();
  const { connect, isPending, error } = useConnect();
  const { disconnect } = useDisconnect();
  const [open, setOpen] = useState(false);

  if (isConnected) {
    return (
      <div className="flex items-center gap-2">
        <span className="rounded-xl border border-line bg-ink px-3 py-2 font-mono text-xs text-mint-soft">{shortAddr(address)}</span>
        <button className={btnGhostCls} onClick={() => disconnect()}>
          Disconnect
        </button>
      </div>
    );
  }
  return (
    <div className="relative">
      <button className="brand-gradient rounded-xl px-4 py-2 text-sm font-semibold text-ink" onClick={() => setOpen((o) => !o)} disabled={isPending}>
        {isPending ? "Connecting…" : "Connect wallet"}
      </button>
      {open && (
        <div className="absolute right-0 z-20 mt-2 w-64 rounded-xl border border-line bg-panel p-2 shadow-xl">
          {(connectors as readonly unknown[]).length === 0 && <p className="p-2 text-xs text-slate">No browser wallet detected.</p>}
          {connectors.map((c) => (
            <button
              key={c.uid}
              className="block w-full rounded-lg px-3 py-2 text-left text-sm text-sage hover:bg-panel-2"
              onClick={() => {
                connect({ connector: c });
                setOpen(false);
              }}
            >
              {c.name}
            </button>
          ))}
          {error && <p className="p-2 text-xs text-danger">{error.message.split("\n")[0]}</p>}
          <p className="p-2 text-[11px] leading-snug text-slate">Testnets only (Base Sepolia, Polygon Amoy). Ascend never holds your keys or funds.</p>
        </div>
      )}
    </div>
  );
}

export function NetworkSelector() {
  const { chainId, setSelected, isConnected, wrongNetwork } = useViewChain();
  const { switchChain, isPending } = useSwitchChain();
  return (
    <select
      aria-label="Network"
      className="rounded-xl border border-line bg-ink px-3 py-2 text-sm text-sage outline-none focus:border-cyan"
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
