"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { useAccount } from "wagmi";
import { CHAIN_META, type SupportedChainId } from "@/lib/chains";
import { actionsFor, isHolding, type ChainState, type PortfolioSummary, type ValuedRow } from "@/lib/portfolio";
import { shortAddr } from "@/lib/format";
import { Card, Notice, PageHeader } from "@/components/ui";
import { ConnectButton } from "@/components/Wallet";
import { GetStarted, RestoreGetStarted } from "@/components/GetStarted";
import { Pill } from "@/components/live/Live";
import { usePortfolio } from "./usePortfolio";

export function usdFull(v: number | undefined): string {
  if (v === undefined || !isFinite(v)) return "—";
  if (v === 0) return "$0.00";
  if (v < 0.01) return "<$0.01";
  return `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const actionCls =
  "inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-line bg-white/[0.03] px-3 text-xs font-medium text-sage transition hover:border-cyan hover:bg-cyan/10 hover:text-aqua sm:min-h-8";
const smallBtn =
  "inline-flex min-h-11 items-center justify-center rounded-lg border border-line bg-white/[0.03] px-3 text-xs text-sage transition hover:border-cyan hover:text-aqua disabled:opacity-60 sm:min-h-8";

function RowItem({ row, chainId }: { row: ValuedRow; chainId: SupportedChainId }) {
  const actions = isHolding(row) ? actionsFor(row, chainId) : actionsFor(row, chainId).filter((a) => a.action === "swap" || a.action === "liquidity");
  return (
    <li className="border-b border-white/5 py-3 last:border-b-0" data-testid={`row-${chainId}-${row.id}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-sage">
            {row.label}
            {row.sharePct !== undefined && <span className="ml-2 font-normal text-slate">{row.sharePct < 0.01 ? "<0.01" : row.sharePct.toFixed(row.sharePct < 1 ? 2 : 1)}% of pool</span>}
          </p>
          <p className="mt-0.5 break-words font-mono text-xs text-mint-soft">{row.detail}</p>
          {row.note && <p className="mt-0.5 text-[11px] text-slate">{row.note}</p>}
        </div>
        <div className="shrink-0 text-right">
          <p className="font-mono text-sm text-white" data-testid="row-usd">
            {row.usd === undefined ? "—" : `${row.partialUsd ? "≈ " : ""}${usdFull(row.usd)}`}
          </p>
          {row.usesAscConvention && row.usd !== undefined && <p className="text-[10px] text-slate">testnet price</p>}
        </div>
      </div>
      {actions.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {actions.map((a) => (
            <Link key={a.action} href={a.href} className={actionCls} data-testid={`action-${chainId}-${row.id}-${a.action}`}>
              {a.label}
            </Link>
          ))}
        </div>
      )}
    </li>
  );
}

function ChainCard({ state, address, showZero, onRetry }: { state: ChainState; address: string; showZero: boolean; onRetry: () => void }) {
  const m = CHAIN_META[state.chainId];
  const head = (right: React.ReactNode) => (
    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-display text-base font-semibold text-sage">{m.name}</h3>
      {right}
    </div>
  );
  if (state.status === "loading") {
    return (
      <section id={`chain-${state.chainId}`} className="glass scroll-mt-24 rounded-2xl p-4" data-testid={`pf-chain-${state.chainId}`} data-state="loading" aria-busy="true">
        {head(<span className="text-xs text-slate">reading…</span>)}
        <div className="space-y-2" aria-hidden>
          {[0, 1, 2].map((i) => <div key={i} className="h-10 animate-pulse rounded-lg bg-white/[0.05]" />)}
        </div>
      </section>
    );
  }
  if (state.status === "unavailable") {
    return (
      <section id={`chain-${state.chainId}`} className="glass scroll-mt-24 rounded-2xl border border-warn/40 p-4" data-testid={`pf-chain-${state.chainId}`} data-state="unavailable">
        {head(<Pill tone="warn">unavailable</Pill>)}
        <p className="text-sm text-warn">{m.name}&rsquo;s RPC isn&rsquo;t answering right now, so its balances can&rsquo;t be shown. Your other chains are unaffected and the total excludes this one.</p>
        <button type="button" className={`${smallBtn} mt-3`} onClick={onRetry}>Retry {m.short}</button>
      </section>
    );
  }
  const shown = state.valued.rows.filter((r) => showZero || isHolding(r));
  const value = state.valued.rows.some(isHolding);
  return (
    <section id={`chain-${state.chainId}`} className="glass scroll-mt-24 rounded-2xl p-4" data-testid={`pf-chain-${state.chainId}`} data-state="ok">
      {head(
        <span className="flex items-center gap-2">
          <span className="font-mono text-sm text-white" data-testid="chain-total">{value ? usdFull(state.valued.totalUsd) : "$0.00"}</span>
          {state.holdings.partial.length > 0 && <Pill tone="warn">{state.holdings.partial.join(", ")} unavailable</Pill>}
        </span>,
      )}
      {state.valued.referencePrice && <p className="mb-1 text-[11px] text-slate">No Chainlink feeds on this testnet: ETH is valued with Ethereum Sepolia&rsquo;s ETH/USD feed.</p>}
      {state.valued.staleFeed && <p className="mb-1 text-[11px] text-warn">A price feed on this network is stale; USD values may be out of date.</p>}
      {shown.length === 0 || !value ? (
        <div className="py-3 text-sm text-slate" data-testid={`pf-empty-${state.chainId}`}>
          Nothing on {m.short} yet.{" "}
          <Link href={`/networks#chain-${state.chainId}`} className="inline-flex min-h-11 items-center underline hover:text-aqua sm:min-h-0">Get test tokens</Link>
          {showZero && shown.length > 0 && (
            <ul className="mt-1">{shown.map((r) => <RowItem key={r.id} row={r} chainId={state.chainId} />)}</ul>
          )}
        </div>
      ) : (
        <ul>{shown.map((r) => <RowItem key={r.id} row={r} chainId={state.chainId} />)}</ul>
      )}
      <a className="mt-1 inline-flex min-h-11 items-center text-[11px] text-slate underline hover:text-aqua sm:min-h-0" href={`${m.explorer}/address/${address}`} target="_blank" rel="noreferrer">
        View {shortAddr(address)} on {m.short} explorer
      </a>
    </section>
  );
}

function Breakdown({ summary }: { summary: PortfolioSummary }) {
  return (
    <ul className="mt-4 space-y-1" data-testid="pf-breakdown" aria-label="Value per chain">
      {summary.perChain.map((c) => (
        <li key={c.chainId}>
          <a href={`#chain-${c.chainId}`} className="block rounded-lg px-2 py-2 hover:bg-white/5 sm:py-1.5" data-testid={`breakdown-${c.chainId}`}>
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="text-sage">{CHAIN_META[c.chainId].name}</span>
              <span className="font-mono text-xs text-mint-soft">
                {c.status === "loading" ? "reading…" : c.status === "unavailable" ? <span className="text-warn">unavailable</span> : usdFull(c.usd)}
              </span>
            </div>
            <div className="mt-1 h-1 overflow-hidden rounded-full bg-white/[0.06]" aria-hidden>
              <div className="brand-gradient h-full rounded-full" style={{ width: `${Math.max(c.sharePct, c.usd ? 2 : 0)}%` }} />
            </div>
          </a>
        </li>
      ))}
    </ul>
  );
}

const subscribeNoop = () => () => {};

export function PortfolioView() {
  const { address, isConnected, status } = useAccount();
  const { states, summary, refetch, refetchChain, refreshing, updatedAt } = usePortfolio(address);
  const [showZero, setShowZero] = useState(false);
  // wagmi's status differs between the server render ("disconnected") and the first client render
  // ("reconnecting"), so only show the restoring state after mount to avoid hydration error #418.
  const mounted = useSyncExternalStore(subscribeNoop, () => true, () => false);

  const header = (
    <PageHeader
      title="Portfolio"
      subtitle="Your balances, liquidity, vault and staking positions across all seven testnets in one read-only view, straight from the chain. Nothing here moves funds."
    />
  );

  if (!isConnected) {
    const restoring = mounted && (status === "connecting" || status === "reconnecting");
    return (
      <div>
        {header}
        <div className="grid gap-4 md:grid-cols-2">
          <Card title={restoring ? "Restoring your wallet…" : "Connect a wallet"}>
            <p className="text-sm text-slate" data-testid="pf-disconnected">
              Connect a wallet to see your ETH / POL, ASC, WETH / WPOL and USDC balances, liquidity positions, vault shares and staked ASC on Base, Polygon Amoy, Ethereum, Arbitrum, OP, Linea and Robinhood Chain testnets, with USD values.
            </p>
            <div className="mt-4"><ConnectButton /></div>
            <p className="mt-3 text-[11px] text-slate">Read-only: connecting just lets the page read public balances. Ascend never holds your funds or keys.</p>
          </Card>
          <GetStarted />
        </div>
        <div className="mt-3"><RestoreGetStarted /></div>
      </div>
    );
  }

  return (
    <div>
      {header}
      <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
        <Card
          title="Total value"
          right={<Pill tone="muted">testnet pricing</Pill>}
        >
          <p className="font-display text-4xl font-semibold tracking-tight text-white" data-testid="pf-total">
            {summary.loading && summary.totalUsd === 0 ? <span className="text-slate">…</span> : usdFull(summary.totalUsd)}
          </p>
          <p className="mt-1 text-xs text-slate">
            {summary.loading ? "Reading seven chains…" : summary.partialTotal ? `Lower bound: ${summary.unavailable.map((id) => CHAIN_META[id].short).join(", ")} unavailable.` : "Across all seven testnets."}
            {" "}Wallet {shortAddr(address)}
          </p>
          {summary.partialTotal && (
            <div className="mt-3" data-testid="pf-partial"><Notice tone="warn">{summary.unavailable.length === 1 ? "One chain isn’t answering" : `${summary.unavailable.length} chains aren’t answering`}: the total above leaves out {summary.unavailable.map((id) => CHAIN_META[id].name).join(", ")}. Everything else is shown normally.</Notice></div>
          )}
          <Breakdown summary={summary} />
          <p className="mt-3 text-[11px] leading-relaxed text-slate" data-testid="pf-pricing-note">
            USD values use Chainlink data feeds where a testnet has them. <strong className="font-medium text-sage">ASC has no market price</strong>: it is shown at the testnet convention of $0.05, so treat any ASC value as a label, not a price. Test tokens have no real-world value.
            {summary.unpriced && " Some holdings have no price source and are left out of the total."}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button type="button" className={smallBtn} onClick={refetch} disabled={refreshing} data-testid="pf-refresh">{refreshing ? "Refreshing…" : "Refresh"}</button>
            <button type="button" className={smallBtn} onClick={() => setShowZero((v) => !v)} aria-pressed={showZero} data-testid="pf-show-zero">
              {showZero ? "Hide empty balances" : "Show empty balances"}
            </button>
            {updatedAt > 0 && <span className="text-[11px] text-slate">updated {new Date(updatedAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}</span>}
          </div>
        </Card>
        <div className="space-y-4">
          {summary.empty && (
            <Notice tone="info"><span data-testid="pf-empty">This wallet is empty on all seven testnets. Test tokens are free: follow the checklist to get started.</span></Notice>
          )}
          <GetStarted />
          <RestoreGetStarted />
        </div>
      </div>

      <h2 className="mb-2 mt-8 text-sm font-semibold text-sage">By chain</h2>
      <div className="grid gap-4 md:grid-cols-2" data-testid="pf-chains">
        {states.map((s) => (
          <ChainCard key={s.chainId} state={s} address={address!} showZero={showZero} onRetry={() => refetchChain(s.chainId)} />
        ))}
      </div>
    </div>
  );
}
