"use client";

import Link from "next/link";
import { useAccount, useSwitchChain } from "wagmi";
import { CHAIN_META, SUPPORTED_CHAINS, type SupportedChainId } from "@/lib/chains";
import { GAS_FAUCETS, LINK_FAUCET, USDC_FAUCET, allChainFeatures, hasUsdc, laneCount, type Availability, type ChainFeatures } from "@/lib/networks";
import { useNetworkPulse } from "@/components/live/hooks";
import { useViewChain } from "@/components/ViewChain";
import { PoolList } from "@/components/PoolList";
import { Card, PageHeader, btnGhostCls } from "@/components/ui";

const COLS: { key: keyof Omit<ChainFeatures, "id">; label: string; short?: string }[] = [
  { key: "swap", label: "Swap" },
  { key: "priceGuard", label: "Price guard", short: "Guard" },
  { key: "stake", label: "Stake" },
  { key: "bridge", label: "Bridge" },
  { key: "vault", label: "Vault" },
  { key: "messenger", label: "Position sync", short: "Sync" },
];

function Mark({ a }: { a: Availability }) {
  return (
    <span title={a.detail} className={a.ok ? "text-mint" : "text-slate"}>
      {a.ok ? "✓" : "—"}
      <span className="sr-only"> {a.detail}</span>
    </span>
  );
}

function Status({ id }: { id: SupportedChainId }) {
  const p = useNetworkPulse(id);
  if (p.rpcDown) return <span className="text-warn">RPC unreachable</span>;
  if (p.cursed) return <span className="text-danger">CCIP paused</span>;
  if (!p.blockNumber) return <span className="text-slate">checking…</span>;
  return <span className="text-mint">● live · block {p.blockNumber.toLocaleString("en-US")}</span>;
}

function UseButton({ id }: { id: SupportedChainId }) {
  const { isConnected } = useAccount();
  const { chainId, setSelected } = useViewChain();
  const { switchChain, isPending } = useSwitchChain();
  if (chainId === id) return <span className="rounded-lg bg-cyan/15 px-2 py-1 text-[11px] text-aqua">viewing</span>;
  return (
    <button
      type="button"
      className={`${btnGhostCls} px-3 py-1 text-xs sm:px-2`}
      disabled={isPending}
      onClick={() => (isConnected ? switchChain({ chainId: id }) : setSelected(id))}
    >
      {isConnected ? "Switch wallet" : "View"}
    </button>
  );
}

function ChainCard({ f }: { f: ChainFeatures }) {
  const m = CHAIN_META[f.id];
  return (
    <section className="glass rounded-2xl p-4" id={`chain-${f.id}`} data-testid={`network-${f.id}`}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="font-display text-base font-semibold text-sage">{m.name}</h2>
          <p className="text-[11px] text-slate">chain {f.id} · gas {m.nativeSymbol} · <Status id={f.id} /></p>
        </div>
        <UseButton id={f.id} />
      </div>
      <ul className="mt-3 space-y-1 text-xs">
        {COLS.map((c) => (
          <li key={c.key} className="flex gap-2">
            <span className="w-24 shrink-0 text-slate">{c.label}</span>
            <span className={f[c.key].ok ? "text-sage" : "text-slate"}>
              <Mark a={f[c.key]} /> {f[c.key].detail}
            </span>
          </li>
        ))}
      </ul>
      <h3 className="mt-3 text-[11px] font-semibold uppercase tracking-wide text-slate">Pools</h3>
      <div className="mt-1"><PoolList chainId={f.id} /></div>
      <h3 className="mt-3 text-[11px] font-semibold uppercase tracking-wide text-slate">Get test tokens</h3>
      <ul className="mt-1 space-y-0.5 text-xs">
        {GAS_FAUCETS[f.id].map((x) => (
          <li key={x.href}>
            <a className="underline hover:text-aqua" href={x.href} target="_blank" rel="noreferrer">{x.label}</a> <span className="text-slate">({m.nativeSymbol}; {x.note})</span>
          </li>
        ))}
        {hasUsdc(f.id) && (
          <li>
            <a className="underline hover:text-aqua" href={USDC_FAUCET.href} target="_blank" rel="noreferrer">{USDC_FAUCET.label}</a> <span className="text-slate">(USDC; {USDC_FAUCET.note})</span>
          </li>
        )}
        {m.hasVault && m.vaultAsset.toLowerCase() !== m.usdc.toLowerCase() && <li className="text-slate">Vault asset ({m.vaultAssetLabel}): {m.vaultAssetSource}</li>}
        <li className="text-slate">
          ASC: <Link className="underline hover:text-aqua" href="/swap">swap {m.wrappedNativeSymbol} for ASC</Link> or <Link className="underline hover:text-aqua" href="/bridge">bridge it in</Link>.
        </li>
      </ul>
    </section>
  );
}

export function NetworksView() {
  const all = allChainFeatures();
  return (
    <div>
      <PageHeader
        title="Networks"
        subtitle={`What works on each of Ascend's ${SUPPORTED_CHAINS.length} testnets, linked by ${laneCount()} Chainlink CCIP lanes. Testnet tokens have no monetary value.`}
      />
      <Card title="Feature availability">
        <div className="relative -mx-1 overflow-x-auto">
          <table className="w-full text-xs sm:min-w-[560px] sm:text-sm" data-testid="feature-matrix">
            <caption className="sr-only">Which Ascend features are available on each testnet</caption>
            <thead>
              <tr className="text-left text-xs text-slate">
                <th scope="col" className="px-0.5 py-2 font-medium sm:px-1">Network</th>
                {COLS.map((c) => <th key={c.key} scope="col" className="px-0.5 py-2 text-center text-[10px] font-medium leading-tight sm:px-1 sm:text-xs"><span className="sm:hidden">{c.short ?? c.label}</span><span className="hidden sm:inline">{c.label}</span></th>)}
              </tr>
            </thead>
            <tbody>
              {all.map((f) => (
                <tr key={f.id} className="border-t border-white/5">
                  <th scope="row" className="px-1 py-2 text-left font-medium text-sage">
                    <a className="inline-flex min-h-11 min-w-11 items-center hover:text-aqua" href={`#chain-${f.id}`}><span className="sm:hidden">{CHAIN_META[f.id].short}</span><span className="hidden sm:inline">{CHAIN_META[f.id].name}</span></a>
                  </th>
                  {COLS.map((c) => <td key={c.key} className="px-0.5 py-0 text-center sm:px-1 sm:py-2"><Mark a={f[c.key]} /></td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-slate">
          Hover a mark (or use a screen reader) for the reason. Robinhood Chain Testnet has no Chainlink testnet data feeds or Circle USDC, so its
          swaps are not oracle-guarded and the vault isn&apos;t offered there. Bridge fees are always paid by you to Chainlink; optional{" "}
          <a className="inline-flex min-h-11 min-w-11 items-center justify-center px-2 underline hover:text-aqua" href={LINK_FAUCET.href} target="_blank" rel="noreferrer">LINK</a> can pay them on most chains.
        </p>
      </Card>
      <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {all.map((f) => <ChainCard key={f.id} f={f} />)}
      </div>
    </div>
  );
}
