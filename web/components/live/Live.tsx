"use client";

import { useState, type ReactNode } from "react";
import { formatUnits, type Address } from "viem";
import { CHAIN_META, SUPPORTED_CHAINS, type SupportedChainId } from "@/lib/chains";
import { etaLabel, type FeeMode } from "@/lib/ccip";
import { ago } from "@/lib/live";
import { fmt } from "@/lib/format";
import { Card, Row } from "@/components/ui";
import { FAUCETS } from "@/components/GetStarted";
import { useAaveMarket, useLaneQuote, useNetworkPulse, usePrices, useWalletBalances } from "./hooks";

/** USD (1e18) → "$1,234.56" / "$0.0671" */
export function usd(v?: bigint): string {
  if (v === undefined) return "—";
  const n = Number(formatUnits(v, 18));
  const digits = n >= 100 ? 2 : n >= 1 ? 3 : 4;
  return `$${n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

export function Pill({ tone = "ok", children, testId }: { tone?: "ok" | "warn" | "bad" | "muted"; children: ReactNode; testId?: string }) {
  const cls =
    tone === "ok" ? "bg-mint/15 text-mint" : tone === "warn" ? "bg-warn/15 text-warn" : tone === "bad" ? "bg-danger/15 text-danger" : "bg-panel-2 text-slate";
  return (
    <span data-testid={testId} className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] ${cls}`}>
      {children}
    </span>
  );
}

function Skeleton() {
  return <span className="inline-block h-3 w-16 animate-pulse rounded bg-panel-2 align-middle" aria-label="loading" />;
}

/** Live Chainlink prices on one chain. */
export function PriceCard({ chainId }: { chainId: SupportedChainId }) {
  const m = CHAIN_META[chainId];
  const { by, nativeUsd, isLoading, isError } = usePrices(chainId);
  const v = (x?: bigint) => (isLoading ? <Skeleton /> : usd(x));
  const fresh = by.ethUsd.updatedAt;
  return (
    <Card
      title={`Chainlink prices · ${m.short}`}
      right={isError ? <Pill tone="bad">feed RPC unreachable</Pill> : fresh ? <Pill>updated {ago(fresh)}</Pill> : <Pill tone="muted">loading</Pill>}
    >
      <div data-testid={`prices-${chainId}`}>
        <Row label={`${m.nativeSymbol} / USD${m.nativeSymbol === "POL" ? " (derived: LINK/USD ÷ LINK/POL)" : ""}`} value={v(nativeUsd)} />
        {m.nativeSymbol !== "ETH" && <Row label="ETH / USD" value={v(by.ethUsd.usd)} />}
        <Row label="LINK / USD" value={v(by.linkUsd.usd)} />
        <Row label="USDC / USD" value={v(by.usdcUsd.usd)} />
      </div>
      {Object.values(by).some((r) => r.stale) && <p className="mt-2 text-[11px] text-warn">One feed is older than its heartbeat; testnet feeds update less often.</p>}
    </Card>
  );
}

/** Block, gas and CCIP lane health for one chain. */
export function PulseCard({ chainId }: { chainId: SupportedChainId }) {
  const m = CHAIN_META[chainId];
  const p = useNetworkPulse(chainId);
  const gwei = p.gasPrice !== undefined ? Number(formatUnits(p.gasPrice, 9)) : undefined;
  return (
    <Card
      title={m.name}
      right={p.rpcDown ? <Pill tone="bad">RPC unreachable, retrying</Pill> : p.blockNumber ? <Pill testId={`pulse-${chainId}`}>live · block {p.blockNumber.toString()}</Pill> : <Pill tone="muted">connecting…</Pill>}
    >
      <Row label="Gas price" value={gwei === undefined ? <Skeleton /> : `${gwei < 1 ? gwei.toFixed(4) : gwei.toFixed(1)} gwei`} />
      <Row label="Last block" value={p.blockTime ? ago(p.blockTime) : <Skeleton />} />
      <Row
        label={`CCIP lane → ${CHAIN_META[m.remote].short}`}
        value={p.laneOpen === undefined ? <Skeleton /> : p.cursed ? "paused by Chainlink RMN" : p.laneOpen ? "open" : "not available"}
      />
    </Card>
  );
}

/** Live CCIP fee quotes (native and LINK) for a sample 1-token transfer from `source`. */
export function LaneQuoteCard({ source, receiver }: { source: SupportedChainId; receiver?: Address }) {
  const src = CHAIN_META[source];
  const dst = CHAIN_META[src.remote];
  const native = useLaneQuote(source, "native", receiver);
  const link = useLaneQuote(source, "link", receiver);
  const show = (q: ReturnType<typeof useLaneQuote>) => (q.isLoading ? <Skeleton /> : q.fee !== undefined ? `${fmt(q.fee, 18, 6)} ${q.symbol}` : "unavailable");
  return (
    <Card title={`CCIP fee today · ${src.short} → ${dst.short}`}>
      <div data-testid={`lane-quote-${source}`}>
        <Row label={`Pay in ${src.nativeSymbol}`} value={show(native)} />
        <Row label="Pay in LINK" value={show(link)} />
        <Row label="Typical arrival" value={etaLabel(source)} />
      </div>
      <p className="mt-2 text-[11px] text-slate">
        Live quote from the Chainlink router for a sample 1-token burn &amp; mint transfer (Chainlink&apos;s CCIP test token, same lane ASC uses). The sender pays this fee to Chainlink; Ascend adds nothing.
      </p>
    </Card>
  );
}

/** Aave v3 Base Sepolia USDC market snapshot. */
export function AaveMarketCard() {
  const a = useAaveMarket();
  const v = (x?: bigint) => (a.isLoading ? <Skeleton /> : x === undefined ? "—" : `${fmt(x, 6, 0)} USDC`);
  return (
    <Card title="Aave v3 · Base Sepolia USDC market" right={a.isError ? <Pill tone="bad">unreachable</Pill> : <Pill>live</Pill>}>
      <div data-testid="aave-market">
        <Row label="Total supplied" value={v(a.supplied)} />
        <Row label="Available to withdraw" value={v(a.cash)} />
        <Row label="Utilization" value={a.utilisationBps === undefined ? <Skeleton /> : `${(a.utilisationBps / 100).toFixed(1)}%`} />
      </div>
      <p className="mt-2 text-[11px] text-slate">Read directly from Aave&apos;s testnet contracts. Interest, if any, is set by Aave&apos;s market and is variable.</p>
    </Card>
  );
}

/** The connected wallet's real balances on the selected testnet. */
export function WalletCard({ address }: { address?: Address }) {
  const [chain, setChain] = useState<SupportedChainId>(SUPPORTED_CHAINS[0].id);
  const m = CHAIN_META[chain];
  const w = useWalletBalances(chain, address);
  const empty = !w.isLoading && w.native === 0n && w.tokens.every((t) => !t.balance);
  return (
    <Card
      title="Your testnet wallet"
      right={
        <div className="flex flex-wrap gap-1" role="tablist">
          {SUPPORTED_CHAINS.map((c) => (
            <button
              key={c.id}
              role="tab"
              aria-selected={chain === c.id}
              onClick={() => setChain(c.id)}
              className={`min-h-11 min-w-11 rounded-lg px-3 text-xs sm:min-h-0 sm:px-2 sm:py-0.5 ${chain === c.id ? "bg-panel-2 text-aqua" : "text-slate hover:text-sage"}`}
            >
              {CHAIN_META[c.id].short}
            </button>
          ))}
        </div>
      }
    >
      {!address ? (
        <p className="text-sm text-slate">Connect a wallet to see your balances on Ascend&apos;s supported testnets.</p>
      ) : (
        <div data-testid={`wallet-${chain}`}>
          <Row label={`${m.nativeSymbol} (gas)`} value={w.native === undefined ? <Skeleton /> : fmt(w.native, 18, 5)} />
          {w.tokens.map((t) => (
            <Row key={t.address} label={t.note ? `${t.symbol} (${t.note})` : t.symbol} value={t.balance === undefined ? <Skeleton /> : fmt(t.balance, t.decimals, 4)} />
          ))}
          {empty && (
            <p className="mt-2 text-xs text-slate">
              No test tokens here yet.{" "}
              <a className="underline hover:text-aqua" href={chain === 80002 ? FAUCETS[2].href : FAUCETS[1].href} target="_blank" rel="noreferrer">
                Get free {m.nativeSymbol}
              </a>{" "}
              ·{" "}
              <a className="underline hover:text-aqua" href={FAUCETS[3].href} target="_blank" rel="noreferrer">
                test USDC
              </a>
            </p>
          )}
        </div>
      )}
    </Card>
  );
}

/** Small helper so feature previews can show a fee in the chosen mode. */
export function useFeeModeQuote(source: SupportedChainId, mode: FeeMode, receiver?: Address) {
  return useLaneQuote(source, mode, receiver);
}
