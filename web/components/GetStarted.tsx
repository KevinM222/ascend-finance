"use client";

import Link from "next/link";
import { useCallback, useMemo, useSyncExternalStore, type ReactNode } from "react";
import { useQueries } from "@tanstack/react-query";
import { useAccount, useConfig } from "wagmi";
import { getTransactionReceipt } from "wagmi/actions";
import type { Hash } from "viem";
import { CHAIN_META, SUPPORTED_CHAINS, isSupportedChain, type SupportedChainId } from "@/lib/chains";
import { getAddresses } from "@/lib/contracts";
import { GAS_FAUCETS } from "@/lib/networks";
import { ACTIVITY_KEY, DISMISS_KEY, activityFor, checklistProgress, checklistSteps, parseActivity, shouldShowChecklist, writeDismissed } from "@/lib/activity";
import { STORAGE_KEY as BRIDGE_KEY, parseStored } from "@/lib/ccipStatus";
import { Card } from "./ui";
import { usePortfolio } from "./portfolio/usePortfolio";

/** Faucets that need no Ascend account. Some faucets ask for their own sign-in or a captcha; noted per link. */
export const FAUCETS = [
  { label: "Base Sepolia ETH (Coinbase CDP)", href: "https://portal.cdp.coinbase.com/products/faucet", note: "Coinbase sign-in" },
  { label: "Base Sepolia ETH (ethfaucet.com)", href: "https://ethfaucet.com", note: "address form" },
  { label: "Polygon Amoy POL", href: "https://faucet.polygon.technology", note: "Polygon faucet" },
  { label: "Testnet USDC (Circle)", href: "https://faucet.circle.com", note: "Base, Amoy, Sepolia, Arbitrum, OP & Linea testnets" },
  { label: "Testnet LINK (Chainlink)", href: "https://faucets.chain.link", note: "optional, only for paying bridge fees in LINK" },
] as const;

const subscribeLs = (cb: () => void) => {
  window.addEventListener("storage", cb);
  window.addEventListener("ascend-activity", cb);
  window.addEventListener("ascend-getstarted", cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener("ascend-activity", cb);
    window.removeEventListener("ascend-getstarted", cb);
  };
};
function useLocal(key: string): string | null {
  return useSyncExternalStore(subscribeLs, () => { try { return window.localStorage.getItem(key); } catch { return null; } }, () => null);
}

/** Receipts that actually succeeded on-chain (a rejected or reverted tx never ticks a step). */
function useConfirmedAny(candidates: { hash: Hash; chainId: SupportedChainId }[]): boolean | undefined {
  const config = useConfig();
  const qs = useQueries({
    queries: candidates.slice(0, 4).map((c) => ({
      queryKey: ["receipt-ok", c.chainId, c.hash],
      retry: 1,
      staleTime: Infinity,
      queryFn: async () => (await getTransactionReceipt(config, { chainId: c.chainId, hash: c.hash })).status === "success",
    })),
  });
  if (candidates.length === 0) return false;
  if (qs.some((q) => q.data === true)) return true;
  return qs.some((q) => q.isPending) ? undefined : false;
}

function Step({ n, done, checking, title, children, testId }: { n: number; done: boolean; checking?: boolean; title: string; children?: ReactNode; testId?: string }) {
  return (
    <li className="flex gap-3" data-testid={testId} data-done={done ? "true" : "false"}>
      <span
        aria-hidden
        className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${done ? "bg-mint/20 text-mint" : "border border-line text-slate"}`}
      >
        {done ? "✓" : n}
      </span>
      <div className="min-w-0 flex-1 text-sm">
        <p className={done ? "text-mint" : "text-sage"}>
          {title}
          <span className="sr-only">{done ? " (done)" : " (to do)"}</span>
          {checking && !done && <span className="ml-2 text-[11px] text-slate">checking…</span>}
        </p>
        {children && <div className="mt-0.5 text-xs leading-relaxed text-slate">{children}</div>}
      </div>
    </li>
  );
}

const linkCls = "inline-flex min-h-11 items-center underline hover:text-aqua sm:min-h-0";
const ctaCls = "mt-2 inline-flex min-h-11 items-center rounded-lg border border-line bg-white/[0.03] px-3 text-xs font-medium text-sage transition hover:border-cyan hover:bg-cyan/10 hover:text-aqua sm:min-h-8";

/** First-run checklist. Each step ticks itself from on-chain balances or verified transactions; dismissal is kept in localStorage. */
export function GetStarted() {
  const { address, isConnected } = useAccount();
  const { states, summary } = usePortfolio(address);
  const dismissed = useLocal(DISMISS_KEY) === "1";
  return <GetStartedInner address={address} isConnected={isConnected} states={states} loading={summary.loading} dismissed={dismissed} />;
}

function GetStartedInner({
  address, isConnected, states, loading, dismissed,
}: {
  address?: `0x${string}`; isConnected: boolean; states: ReturnType<typeof usePortfolio>["states"]; loading: boolean; dismissed: boolean;
}) {
  const actRaw = useLocal(ACTIVITY_KEY);
  const bridgeRaw = useLocal(BRIDGE_KEY);
  const acts = useMemo(() => parseActivity(actRaw), [actRaw]);
  const swapCandidates = useMemo(() => activityFor(acts, "swap", address).map((e) => ({ hash: e.hash, chainId: e.chainId })), [acts, address]);
  const bridgeCandidates = useMemo(
    () => [
      ...activityFor(acts, "bridge", address).map((e) => ({ hash: e.hash, chainId: e.chainId })),
      ...(isConnected ? parseStored(bridgeRaw).filter((t) => isSupportedChain(t.from)).map((t) => ({ hash: t.txHash as Hash, chainId: t.from as SupportedChainId })) : []),
    ],
    [acts, bridgeRaw, address, isConnected],
  );
  const swapDone = useConfirmedAny(isConnected ? swapCandidates : []);
  const bridgeDone = useConfirmedAny(isConnected ? bridgeCandidates : []);

  const ok = states.filter((s) => s.status === "ok");
  const fundedChains = ok.filter((s) => s.status === "ok" && s.holdings.native.balance > 0n).map((s) => s.chainId);
  const hasAsc = ok.some((s) => s.status === "ok" && (s.holdings.tokens.some((t) => t.token.symbol === "ASC" && t.balance > 0n) || !!s.holdings.stake || s.holdings.lps.some((l) => l.a.symbol === "ASC" || l.b.symbol === "ASC")));
  const ascChains = ok.filter((s) => s.status === "ok" && s.holdings.tokens.some((t) => t.token.symbol === "ASC" && t.balance > 0n)).map((s) => s.chainId);
  const steps = checklistSteps({ connected: isConnected, hasGas: fundedChains.length > 0, hasAsc, swapDone: swapDone === true, bridgeDone: bridgeDone === true });
  const done = (k: string) => steps.find((s) => s.key === k)!.done;
  const { done: nDone, total } = checklistProgress(steps);
  const checkingChain = isConnected && loading && ok.length === 0;

  if (!shouldShowChecklist(steps, dismissed)) return null;

  const swapChain = fundedChains.find((id) => getAddresses(id).dex) ?? 11155111;
  const bridgeChain = ascChains.find((id) => getAddresses(id).pool) ?? 80002;

  return (
    <Card
      title="Get started"
      right={
        <span className="flex items-center gap-2">
          <span className="text-[11px] text-slate" data-testid="get-started-progress">{nDone} of {total} done</span>
          <button
            type="button"
            data-testid="get-started-dismiss"
            onClick={() => writeDismissed(true)}
            className="inline-flex min-h-11 items-center rounded-lg border border-line px-3 text-xs text-slate transition hover:border-cyan hover:text-aqua sm:min-h-8"
          >
            Dismiss
          </button>
        </span>
      }
    >
      <p className="-mt-2 mb-3 text-[11px] text-slate">Testnets only · test tokens have no value · ticks itself from your on-chain balances and verified transactions</p>
      <ol className="space-y-3" data-testid="get-started">
        <Step n={1} done={done("connect")} title="Connect a wallet" testId="step-connect">
          Use the Connect button at the top. Ascend never holds your funds; every action is a transaction you sign.
        </Step>
        <Step n={2} done={done("gas")} checking={checkingChain} title="Get test ETH (or POL) for gas" testId="step-gas">
          {done("gas") ? (
            <>Funded on {fundedChains.map((id) => CHAIN_META[id].short).join(", ")}.</>
          ) : (
            <>
              Pick a network and use its faucet (some ask for a sign-in or captcha):
              <ul className="mt-1 grid gap-x-4 sm:grid-cols-2" data-testid="gas-faucets">
                {SUPPORTED_CHAINS.map((c) => {
                  const f = GAS_FAUCETS[c.id][0];
                  return (
                    <li key={c.id} className="flex flex-wrap items-center gap-x-1.5">
                      <a className={linkCls} href={f.href} target="_blank" rel="noreferrer">
                        {CHAIN_META[c.id].short} {CHAIN_META[c.id].nativeSymbol}
                      </a>
                      <span className="opacity-70">({f.note})</span>
                    </li>
                  );
                })}
              </ul>
              <Link className={linkCls} href="/networks">All faucets on the Networks page →</Link>
            </>
          )}
        </Step>
        <Step n={3} done={done("asc")} checking={checkingChain} title="Get some ASC" testId="step-asc">
          {done("asc") ? (
            <>You hold ASC{ascChains.length ? ` on ${ascChains.map((id) => CHAIN_META[id].short).join(", ")}` : ""}.</>
          ) : (
            <>
              ASC is a utility token (swap-fee discounts and testnet governance). Swap a little test ETH for ASC on a chain that has an ASC pool.
              <br />
              <Link className={ctaCls} href={`/swap?chain=${swapChain}`}>Open Swap on {CHAIN_META[swapChain].short}</Link>
            </>
          )}
        </Step>
        <Step n={4} done={done("swap")} checking={swapDone === undefined} title="Make your first swap" testId="step-swap">
          {done("swap") ? (
            <>Swap confirmed on-chain.</>
          ) : (
            <>
              Swap any pair that has a pool. Detected from swaps you send from this browser, verified on-chain.
              <br />
              <Link className={ctaCls} href={`/swap?chain=${swapChain}`}>Open Swap</Link>
            </>
          )}
        </Step>
        <Step n={5} done={done("bridge")} checking={bridgeDone === undefined} title="Make your first bridge" testId="step-bridge">
          {done("bridge") ? (
            <>Bridge transfer confirmed on its source chain.</>
          ) : (
            <>
              Bridge ASC between testnets over Chainlink CCIP. The fee is shown before you confirm.
              <br />
              <Link className={ctaCls} href={`/bridge?chain=${bridgeChain}`}>Open Bridge</Link>
            </>
          )}
        </Step>
      </ol>
    </Card>
  );
}

/** Link shown once the checklist has been dismissed, to bring it back. */
export function RestoreGetStarted() {
  const dismissed = useLocal(DISMISS_KEY) === "1";
  const restore = useCallback(() => writeDismissed(false), []);
  if (!dismissed) return null;
  return (
    <button type="button" data-testid="get-started-restore" onClick={restore} className="inline-flex min-h-11 items-center text-xs text-slate underline hover:text-aqua sm:min-h-0">
      Show the get-started checklist again
    </button>
  );
}
