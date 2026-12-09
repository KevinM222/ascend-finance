"use client";

import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { CHAIN_META, SUPPORTED_CHAINS, type SupportedChainId } from "@/lib/chains";
import { laneCount } from "@/lib/networks";
import { useFeatureLiveChains, type FeatureKey } from "@/components/Deployed";
import { Pill, usd } from "@/components/live/Live";
import { useNetworkPulse, usePrices } from "@/components/live/hooks";
import { GetStarted } from "@/components/GetStarted";

const iconProps = { width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

const TILES: { key: FeatureKey; href: string; title: string; line: string; icon: ReactNode }[] = [
  {
    key: "swap",
    href: "/swap",
    title: "Swap",
    line: "Trade tokens straight from your wallet. Pairs with a Chainlink feed are guarded against live prices; the app says when a pair isn't.",
    icon: (
      <svg {...iconProps}>
        <path d="M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7" />
      </svg>
    ),
  },
  {
    key: "stake",
    href: "/stake",
    title: "Stake ASC",
    line: "Stake your own ASC to unlock lower swap fees. Withdraw whenever you like.",
    icon: (
      <svg {...iconProps}>
        <path d="M12 3 4 7v5c0 4.5 3.2 7.8 8 9 4.8-1.2 8-4.5 8-9V7l-8-4Z" />
        <path d="m9 12 2 2 4-4" />
      </svg>
    ),
  },
  {
    key: "bridge",
    href: "/bridge",
    title: "Bridge",
    line: "Move ASC across seven testnets over Chainlink CCIP, with the fee shown before you confirm and live delivery tracking.",
    icon: (
      <svg {...iconProps}>
        <path d="M3 17c0-5 4-9 9-9s9 4 9 9M3 17h4M17 17h4M12 8V5M7 17v-3M17 17v-3" />
      </svg>
    ),
  },
  {
    key: "vault",
    href: "/vault",
    title: "USDC Vault",
    line: "Supply USDC to a lending market and withdraw it any time. No admin can move your assets.",
    icon: (
      <svg {...iconProps}>
        <rect x="4" y="5" width="16" height="14" rx="3" />
        <circle cx="12" cy="12" r="3" />
        <path d="M12 9v-1M12 16v-1M9 12H8M16 12h-1" />
      </svg>
    ),
  },
];

function Stat({ label, value, sub, testId, className = "" }: { label: string; value: ReactNode; sub?: ReactNode; testId: string; className?: string }) {
  return (
    <div data-testid={testId} className={`glass rounded-2xl px-4 py-3 ${className}`}>
      <div className="text-xs text-slate">{label}</div>
      <div className="mt-1 font-mono text-lg font-semibold text-mint-soft sm:text-xl">{value}</div>
      {sub && <div className="mt-0.5 text-[11px] text-slate">{sub}</div>}
    </div>
  );
}

const Dash = <span className="text-slate">—</span>;

function ChainStat({ chainId }: { chainId: SupportedChainId }) {
  const m = CHAIN_META[chainId];
  const p = useNetworkPulse(chainId);
  return (
    <Stat
      testId={`stat-block-${chainId}`}
      label={`${m.name} block`}
      value={p.blockNumber ? p.blockNumber.toLocaleString("en-US") : Dash}
      sub={p.rpcDown ? "RPC unreachable, retrying" : <span className="text-mint">● live</span>}
    />
  );
}

function PriceStat({ chainId }: { chainId: SupportedChainId }) {
  const m = CHAIN_META[chainId];
  const { nativeUsd } = usePrices(chainId);
  return <Stat testId={`stat-price-${chainId}`} label={`${m.nativeSymbol} / USD`} value={usd(nativeUsd)} sub="Chainlink feed" />;
}

function LaneStat() {
  const base = useNetworkPulse(84532);
  const amoy = useNetworkPulse(80002);
  const paused = [base, amoy].some((s) => s.cursed);
  return (
    <Link href="/networks" className="col-span-2 lg:col-span-1">
      <Stat
        testId="stat-lanes"
        className="h-full transition hover:border-cyan"
        label={`CCIP mesh · ${SUPPORTED_CHAINS.length} testnets`}
        value={paused ? <span className="text-warn">paused</span> : <span>{laneCount()} lanes</span>}
        sub={<span className="underline">see what works where →</span>}
      />
    </Link>
  );
}

/** "live on Base & Polygon" for a few chains, "live on 6 of 7 testnets" / "live on all 7 testnets" for many. */
export function liveLabel(ids: SupportedChainId[]): string {
  const total = SUPPORTED_CHAINS.length;
  if (ids.length <= 3) return `live on ${ids.map((id) => CHAIN_META[id].short).join(" & ")}`;
  return ids.length === total ? `live on all ${total} testnets` : `live on ${ids.length} of ${total} testnets`;
}

function FeatureTile({ t }: { t: (typeof TILES)[number] }) {
  const liveOn = useFeatureLiveChains(t.key).map((id) => ({ id }));
  return (
    <Link href={t.href} className="glass glass-float group flex flex-col rounded-2xl p-5">
      <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-cyan/10 text-aqua ring-1 ring-cyan/25 transition group-hover:bg-cyan/20">{t.icon}</span>
      <h3 className="mt-4 font-display text-lg font-semibold text-sage">{t.title}</h3>
      <p className="mt-1.5 flex-1 text-sm leading-relaxed text-slate">{t.line}</p>
      <div className="mt-4 flex items-center justify-between gap-2">
        {liveOn.length ? <Pill>{liveLabel(liveOn.map((c) => c.id))}</Pill> : <Pill tone="warn">launching soon</Pill>}
        <span className="text-sm text-aqua transition group-hover:translate-x-0.5" aria-hidden="true">
          →
        </span>
      </div>
    </Link>
  );
}

const TRUST: { title: string; body: string }[] = [
  { title: "Non-custodial", body: "Ascend never holds your keys or funds. Every action is a transaction you sign yourself." },
  { title: "Chainlink under the hood", body: "Price Feeds protect swaps from stale or manipulated prices, and CCIP carries ASC between chains with rate limits." },
  { title: "ASC is a utility token", body: "ASC unlocks swap-fee discounts and limited technical governance. It is not an investment." },
];

export function Landing() {
  return (
    <div className="space-y-12 sm:space-y-16">
      {/* Hero */}
      <section className="grid items-center gap-8 pt-2 lg:grid-cols-[1.35fr_1fr] lg:pt-6" aria-labelledby="hero-title">
        <div>
          <span className="inline-flex items-center gap-2 rounded-full border border-cyan/30 bg-cyan/10 px-3 py-1 text-xs font-medium text-aqua">
            <span className="h-1.5 w-1.5 rounded-full bg-mint shadow-[0_0_8px_var(--color-mint)]" aria-hidden="true" />
            Live on {SUPPORTED_CHAINS.length} testnets · Base, Polygon, Ethereum, Arbitrum, OP, Linea &amp; Robinhood
          </span>
          <h1 id="hero-title" className="mt-5 font-display text-4xl font-semibold leading-[1.08] tracking-tight text-white sm:text-5xl lg:text-6xl">
            Multichain DeFi tools, <span className="brand-text">fully in your hands.</span>
          </h1>
          <p className="mt-5 max-w-xl text-base leading-relaxed text-[#c3d3d0] sm:text-lg">
            Swap with Chainlink price protection, bridge ASC across seven testnets over Chainlink CCIP, and stake your own ASC for lower swap fees. Non-custodial from the first click to the last.
          </p>
          <div className="mt-7 flex flex-col gap-3 sm:flex-row">
            <Link href="/dashboard" data-testid="cta-primary" className="brand-gradient btn-glow rounded-xl px-6 py-3 text-center font-semibold text-ink transition hover:brightness-110">
              Explore the live testnet
            </Link>
            <Link href="/about" className="rounded-xl border border-line-strong bg-white/[0.04] px-6 py-3 text-center font-semibold text-sage transition hover:border-cyan hover:bg-cyan/10 hover:text-aqua">
              How it works
            </Link>
          </div>
          <p className="mt-4 text-xs text-slate">Testnet only. Test tokens have no monetary value, and ASC is a utility token, not an investment.</p>
        </div>
        <div className="relative mx-auto hidden aspect-square w-full max-w-sm lg:block" aria-hidden="true">
          <div className="hero-orbit absolute inset-0 rounded-full border border-cyan/20" />
          <div className="hero-orbit hero-orbit-2 absolute inset-[12%] rounded-full border border-dashed border-orchid/25" />
          <div className="absolute inset-[22%] rounded-full bg-cyan/10 blur-3xl" />
          <Image src="/logo-mark.webp" alt="" width={256} height={256} className="logo-glow relative mx-auto h-full w-[62%] object-contain" priority />
        </div>
      </section>

      {/* Live stats */}
      <section aria-labelledby="stats-title">
        <div className="mb-3 flex items-center gap-2">
          <h2 id="stats-title" className="text-sm font-semibold text-sage">
            Live from the testnets
          </h2>
          <Pill>reading the chains now</Pill>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5" data-testid="live-stats">
          <ChainStat chainId={84532} />
          <ChainStat chainId={80002} />
          <PriceStat chainId={84532} />
          <PriceStat chainId={80002} />
          <LaneStat />
        </div>
      </section>

      {/* First steps (hidden once dismissed or complete) */}
      <section aria-label="Get started" className="mx-auto w-full max-w-3xl empty:hidden">
        <GetStarted />
      </section>

      {/* Features */}
      <section aria-labelledby="features-title">
        <h2 id="features-title" className="font-display text-2xl font-semibold tracking-tight text-white sm:text-3xl">
          Everything you need, nothing you have to hand over
        </h2>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="landing-tiles">
          {TILES.map((t) => (
            <FeatureTile key={t.key} t={t} />
          ))}
        </div>
      </section>

      {/* Trust */}
      <section aria-labelledby="trust-title" className="glass rounded-3xl p-6 sm:p-8">
        <h2 id="trust-title" className="font-display text-xl font-semibold tracking-tight text-white sm:text-2xl">
          Built to be checked, not trusted
        </h2>
        <div className="mt-5 grid gap-6 md:grid-cols-3">
          {TRUST.map((t) => (
            <div key={t.title}>
              <h3 className="font-semibold text-mint-soft">{t.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate">{t.body}</p>
            </div>
          ))}
        </div>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/dashboard" className="brand-gradient btn-glow rounded-xl px-5 py-2.5 text-sm font-semibold text-ink transition hover:brightness-110">
            Open the dashboard
          </Link>
          <Link href="/about" className="rounded-xl border border-line-strong px-5 py-2.5 text-sm font-semibold text-sage transition hover:border-cyan hover:text-aqua">
            Read the details
          </Link>
        </div>
      </section>
    </div>
  );
}
