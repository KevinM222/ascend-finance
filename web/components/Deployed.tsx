"use client";

import type { ReactNode } from "react";
import { useSwitchChain } from "wagmi";
import { CHAIN_META, SUPPORTED_CHAINS, type SupportedChainId } from "@/lib/chains";
import { humanizeError } from "@/lib/errors";
import { getAddresses, type AscendAddresses } from "@/lib/contracts";
import { Notice } from "./ui";

/** Shows a clear notice instead of a broken form when contracts aren't deployed on this testnet yet. */
export function RequireDeployed({ chainId, need, children }: { chainId: SupportedChainId; need: (keyof AscendAddresses)[]; children: ReactNode }) {
  const a = getAddresses(chainId);
  const missing = need.filter((k) => !a[k]);
  if (missing.length) {
    return (
      <Notice tone="warn">
        Ascend {missing.join(", ")} not deployed on {CHAIN_META[chainId].name} yet. Testnet deployment is in progress; addresses come from{" "}
        <code>deployments/*.json</code> (or <code>NEXT_PUBLIC_*</code> overrides, see <code>web/.env.example</code>).
      </Notice>
    );
  }
  return <>{children}</>;
}

export function WrongNetwork() {
  const { switchChain, isPending, error } = useSwitchChain();
  return (
    <Notice tone="danger">
      <p>Your wallet is on an unsupported network. Ascend runs on testnets only: switch to Base Sepolia or Polygon Amoy.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {SUPPORTED_CHAINS.map((c) => (
          <button
            key={c.id}
            data-testid={`switch-${c.id}`}
            disabled={isPending}
            onClick={() => switchChain({ chainId: c.id })}
            className="rounded-lg border border-danger/60 px-3 py-1 text-xs font-semibold hover:bg-danger/20 disabled:opacity-50"
          >
            {isPending ? "Check your wallet…" : `Switch to ${CHAIN_META[c.id].name}`}
          </button>
        ))}
      </div>
      {error && <p className="mt-2 text-xs">{humanizeError(error)}</p>}
    </Notice>
  );
}
