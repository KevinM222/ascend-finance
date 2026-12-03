"use client";

import type { ReactNode } from "react";
import { CHAIN_META, type SupportedChainId } from "@/lib/chains";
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
  return <Notice tone="danger">Your wallet is on an unsupported network. Switch to Base Sepolia or Polygon Amoy (testnets only).</Notice>;
}
