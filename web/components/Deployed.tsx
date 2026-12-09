"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { useAccount, useSwitchChain } from "wagmi";
import { useViewChain } from "./ViewChain";
import { CHAIN_META, SUPPORTED_CHAINS, type SupportedChainId } from "@/lib/chains";
import { humanizeError } from "@/lib/errors";
import { getAddresses, type AscendAddresses } from "@/lib/contracts";
import { Card, Notice, btnCls } from "./ui";
import { isFeatureDeployed, useFeatureReady, type FeatureKey } from "./live/readiness";

export { FEATURE_NEEDS, useFeatureReady, useFeatureLiveChains, type FeatureKey } from "./live/readiness";

/** Address-only check (contracts published). Prefer useFeatureReady for "actually usable". */
export function isFeatureLive(chainId: SupportedChainId, feature: FeatureKey): boolean {
  return isFeatureDeployed(chainId, feature);
}

/**
 * Renders the working feature when its contracts are configured for this testnet. Until then it shows a
 * "launching on testnet soon" state: a one-line description, a live preview of the flow (real Chainlink /
 * CCIP / Aave readings where they exist) and the primary action disabled with a single clear reason.
 * The working form lights up automatically once deployments/<chainId>.json is filled.
 */
export function RequireDeployed({
  chainId,
  need,
  children,
  feature,
  summary,
  preview,
  live,
  action,
  gate,
}: {
  chainId: SupportedChainId;
  need: (keyof AscendAddresses)[];
  children: ReactNode;
  /** Feature name, e.g. "Swap" */
  feature?: string;
  /** One line: what this feature will do. */
  summary?: string;
  /** Live, read-only preview of the flow. */
  preview?: ReactNode;
  /** Extra live reading cards shown beside / under the preview. */
  live?: ReactNode;
  /** Label of the primary action that will be enabled at launch. */
  action?: string;
  /** Feature key for the "actually usable" check (pool liquidity, linked lane, ...). Omit to gate on addresses only. */
  gate?: FeatureKey;
}) {
  const a = getAddresses(chainId);
  const missing = need.filter((k) => !a[k]);
  const readiness = useFeatureReady(chainId, gate ?? null);
  if (!missing.length && (!gate || readiness.ready)) return <>{children}</>;
  const name = CHAIN_META[chainId].name;
  const other = CHAIN_META[CHAIN_META[chainId].remote];
  const otherAddrs = getAddresses(other.id);
  const liveElsewhere = need.every((k) => !!otherAddrs[k]);
  return (
    <div data-testid="launching-soon" className="@container">
      <div className="grid items-start gap-4 @3xl:grid-cols-[3fr_2fr]">
        <Card
          title={feature ?? "Coming to testnet"}
          right={<span className="rounded-full bg-warn/15 px-2 py-0.5 text-[11px] text-warn">Launching on testnet soon</span>}
        >
          {summary && <p className="text-sm text-sage">{summary}</p>}
          {preview && <div className="mt-3">{preview}</div>}
          <div className="mt-4">
            <button className={btnCls} disabled aria-describedby="launch-reason">
              {action ?? feature ?? "Continue"}
            </button>
            <p id="launch-reason" data-testid="launch-reason" className="mt-3 flex items-start justify-center gap-2 text-center text-sm leading-snug text-[#c3d3d0]">
              <svg className="mt-0.5 shrink-0 text-warn" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
                <rect x="3" y="7" width="10" height="7" rx="1.8" />
                <path d="M5.2 7V5a2.8 2.8 0 0 1 5.6 0v2" />
              </svg>
              <span>
              {!missing.length
                ? readiness.loading
                  ? "Checking on-chain status…"
                  : readiness.reason
                : liveElsewhere
                ? `Live on ${other.name} now. On ${name} it opens once Ascend's contracts are published there.`
                : `Opens once Ascend's contracts are published on ${name}. The readings here are live testnet data.`}
              </span>
            </p>
          </div>
        </Card>
        {live && <div className="grid gap-4">{live}</div>}
      </div>
    </div>
  );
}

export function WrongNetwork() {
  const { switchChain, isPending, error } = useSwitchChain();
  return (
    <Notice tone="danger">
      <p>Your wallet is on an unsupported network. Ascend runs on testnets only: switch to one of the supported testnets (Base, Polygon Amoy, Ethereum Sepolia, Arbitrum Sepolia, OP Sepolia, Linea Sepolia or Robinhood Chain Testnet).</p>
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

/**
 * A feature that is deliberately NOT offered on a chain (e.g. the vault on Robinhood testnet, which has no Chainlink feeds or
 * USDC). Says why in one line and offers a one-click switch to the chains where it works, instead of a "coming soon" dead end.
 */
export function NotOffered({ chainId, feature, reason, availableOn }: { chainId: SupportedChainId; feature: string; reason: string; availableOn: SupportedChainId[] }) {
  const { isConnected } = useAccount();
  const { setSelected } = useViewChain();
  const { switchChain, isPending, error } = useSwitchChain();
  return (
    <Card title={`${feature} isn't offered on ${CHAIN_META[chainId].name}`}>
      <div data-testid="not-offered">
        <p className="text-sm text-sage">{reason}</p>
        <p className="mt-3 text-xs text-slate">Available on:</p>
        <div className="mt-1 flex flex-wrap gap-2">
          {availableOn.map((id) => (
            <button
              key={id}
              type="button"
              disabled={isPending}
              data-testid={`use-${id}`}
              onClick={() => (isConnected ? switchChain({ chainId: id }) : setSelected(id))}
              className="rounded-lg border border-line px-3 py-1 text-xs font-semibold text-sage hover:border-cyan hover:text-aqua disabled:opacity-50"
            >
              {isPending ? "Check your wallet…" : `${isConnected ? "Switch to" : "View"} ${CHAIN_META[id].name}`}
            </button>
          ))}
        </div>
        {error && <p className="mt-2 text-xs text-warn">{humanizeError(error)}</p>}
        <p className="mt-3 text-xs text-slate">
          <Link className="underline hover:text-aqua" href="/networks">See what works on each network</Link>
        </p>
      </div>
    </Card>
  );
}
