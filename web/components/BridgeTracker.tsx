"use client";

import { useQuery } from "@tanstack/react-query";
import { useState, useSyncExternalStore } from "react";
import { CHAIN_META, isSupportedChain } from "@/lib/chains";
import {
  HEX32, STAGES, STORAGE_KEY, addTransfer, networkLabel, parseStored, stageIndex, stageOf, stageText,
  type CcipMessage, type TrackedTransfer,
} from "@/lib/ccipStatus";
import { Card, btnGhostCls, inputCls } from "./ui";

// --- tiny localStorage store (per browser; nothing leaves the device except the lookup by hash) ---
const listeners = new Set<() => void>();
let cache: { raw: string | null; list: TrackedTransfer[] } = { raw: null, list: [] };
function read(): TrackedTransfer[] {
  const raw = typeof window === "undefined" ? null : window.localStorage.getItem(STORAGE_KEY);
  if (raw !== cache.raw) cache = { raw, list: parseStored(raw) };
  return cache.list;
}
function write(list: TrackedTransfer[]) {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  listeners.forEach((l) => l());
}
const EMPTY: TrackedTransfer[] = [];
export function useTrackedTransfers() {
  return useSyncExternalStore(
    (cb) => { listeners.add(cb); window.addEventListener("storage", cb); return () => { listeners.delete(cb); window.removeEventListener("storage", cb); }; },
    read,
    () => EMPTY,
  );
}
export function trackTransfer(t: TrackedTransfer) {
  write(addTransfer(read(), t));
}
function forget(txHash: string) {
  write(read().filter((t) => t.txHash !== txHash));
}

export function useCcipMessage(q: string | undefined) {
  return useQuery({
    queryKey: ["ccip", q],
    enabled: !!q && HEX32.test(q),
    queryFn: async (): Promise<CcipMessage | null> => {
      const r = await fetch(`/api/ccip?q=${q}`);
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(`CCIP lookup failed (${r.status})`);
      return r.json();
    },
    refetchInterval: (query) => {
      const s = stageOf(query.state.data ?? undefined);
      return s === "delivered" || s === "failed" ? false : 20_000;
    },
  });
}

function ago(ms: number) {
  const m = Math.max(0, Math.round((Date.now() - ms) / 60_000));
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
}

function Progress({ msg, loading }: { msg: CcipMessage | null | undefined; loading: boolean }) {
  const s = loading && msg === undefined ? "unknown" : stageOf(msg ?? undefined);
  const idx = stageIndex(s);
  return (
    <div>
      <ol className="mt-2 grid grid-cols-4 gap-1" aria-label="Transfer progress">
        {STAGES.map((st, i) => {
          const done = s !== "unknown" && i <= idx && !(s === "failed" && i === idx);
          const failedHere = s === "failed" && i === idx + 1;
          return (
            <li key={st.key} className="text-center">
              <div className={`h-1.5 rounded-full ${done ? "bg-mint" : failedHere ? "bg-danger" : "bg-white/10"} ${!done && i === idx + 1 && s !== "failed" ? "animate-pulse bg-cyan/40" : ""}`} />
              <span className={`mt-1 block text-[10px] leading-tight ${done ? "text-mint" : "text-slate"}`}>{st.label}</span>
            </li>
          );
        })}
      </ol>
      <p className={`mt-2 text-xs ${s === "failed" ? "text-danger" : s === "delivered" ? "text-mint" : "text-slate"}`} role="status">
        {msg === null ? "Not indexed by the CCIP Explorer yet (this can take a minute after sending)." : stageText(s)}
      </p>
    </div>
  );
}

function TransferRow({ t }: { t: TrackedTransfer }) {
  const { data, isLoading, isError } = useCcipMessage(t.txHash);
  const from = isSupportedChain(t.from) ? CHAIN_META[t.from] : undefined;
  const to = isSupportedChain(t.to) ? CHAIN_META[t.to] : undefined;
  const id = data?.messageId;
  return (
    <li className="rounded-xl border border-line bg-ink/50 p-3" data-testid="tracked-transfer">
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="text-sage">
          <b>{t.amount} ASC</b> · {from?.short ?? t.from} → {to?.short ?? t.to}
        </span>
        <span className="text-[11px] text-slate">{ago(t.sentAt)}</span>
      </div>
      <Progress msg={data} loading={isLoading} />
      {isError && <p className="mt-1 text-xs text-warn">Couldn&apos;t reach the CCIP Explorer; retrying.</p>}
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate">
        {from && <a className="underline hover:text-aqua" href={`${from.explorer}/tx/${t.txHash}`} target="_blank" rel="noreferrer">Source tx</a>}
        <a className="underline hover:text-aqua" href={id ? `https://ccip.chain.link/msg/${id}` : `https://ccip.chain.link/tx/${t.txHash}`} target="_blank" rel="noreferrer">
          CCIP Explorer{id ? ` · ${id.slice(0, 10)}…` : ""}
        </a>
        {to && data?.receiptTransactionHash && (
          <a className="underline hover:text-aqua" href={`${to.explorer}/tx/${data.receiptTransactionHash}`} target="_blank" rel="noreferrer">Destination tx</a>
        )}
        <button type="button" className="ml-auto underline hover:text-aqua" onClick={() => forget(t.txHash)}>Remove</button>
      </div>
    </li>
  );
}

function LookupResult({ q }: { q: string }) {
  const { data, isLoading } = useCcipMessage(q);
  return (
    <div className="mt-2 rounded-xl border border-line bg-ink/50 p-3 text-sm" data-testid="lookup-result">
      {data && (
        <p className="text-sage">
          {networkLabel(data.sourceNetworkName)} → {networkLabel(data.destNetworkName)}{" "}
          <a className="text-xs underline hover:text-aqua" href={`https://ccip.chain.link/msg/${data.messageId}`} target="_blank" rel="noreferrer">open</a>
        </p>
      )}
      <Progress msg={data} loading={isLoading} />
    </div>
  );
}

/** "Your transfers": live CCIP progress for transfers sent from this browser, plus lookup by tx hash / message id. */
export function BridgeTracker() {
  const list = useTrackedTransfers();
  const [q, setQ] = useState("");
  const valid = HEX32.test(q.trim());
  return (
    <Card title="Your transfers" right={<span className="text-[11px] text-slate">live from the CCIP Explorer</span>}>
      {list.length === 0 ? (
        <p className="text-xs text-slate">Transfers you send from this browser appear here with live progress (sent → finalized → committed → delivered).</p>
      ) : (
        <ul className="space-y-2">{list.map((t) => <TransferRow key={t.txHash} t={t} />)}</ul>
      )}
      <label htmlFor="ccip-lookup" className="mt-4 block text-xs text-slate">Track any transfer (source tx hash or CCIP message ID)</label>
      <div className="mt-1 flex gap-2">
        <input id="ccip-lookup" data-testid="ccip-lookup" className={inputCls} placeholder="0x…" value={q} onChange={(e) => setQ(e.target.value)} spellCheck={false} />
        {q && <button type="button" className={btnGhostCls} onClick={() => setQ("")}>Clear</button>}
      </div>
      {q && !valid && <p className="mt-1 text-xs text-warn">Paste a 0x-prefixed 64-character hash.</p>}
      {valid && <LookupResult q={q.trim()} />}
    </Card>
  );
}
