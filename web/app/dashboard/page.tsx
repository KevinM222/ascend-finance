"use client";

import { erc20Abi, formatUnits, type Address } from "viem";
import { useBalance, useAccount, useReadContracts, useBlockNumber } from "wagmi";
import { CHAIN_META, SUPPORTED_CHAINS, type SupportedChainId } from "@/lib/chains";
import { getAddresses } from "@/lib/contracts";
import { ascendStakingAbi, ascendVaultAbi } from "@/lib/abis";
import { fmt } from "@/lib/format";
import { Card, PageHeader, Row } from "@/components/ui";
import { useViewChain } from "@/components/ViewChain";
import { WrongNetwork } from "@/components/Deployed";
import { GetStarted } from "@/components/GetStarted";
import Link from "next/link";
import { useFeatureLiveChains, type FeatureKey } from "@/components/Deployed";
import { LaneQuoteCard, Pill, PriceCard, PulseCard, WalletCard } from "@/components/live/Live";
import { CrossChainStatus } from "@/components/CrossChainStatus";

const FEATURES: { key: FeatureKey; href: string; title: string; line: string }[] = [
  { key: "swap", href: "/swap", title: "Swap", line: "Trade with a Chainlink price guard" },
  { key: "liquidity", href: "/liquidity", title: "Liquidity", line: "Pool tokens, remove any time" },
  { key: "stake", href: "/stake", title: "Stake", line: "Stake ASC for lower swap fees" },
  { key: "bridge", href: "/bridge", title: "Bridge", line: "Move ASC with Chainlink CCIP" },
  { key: "vault", href: "/vault", title: "Vault", line: "Supply USDC to a lending market" },
];

function FeatureCard({ f }: { f: (typeof FEATURES)[number] }) {
  const liveOn = useFeatureLiveChains(f.key);
  return (
    <Link href={f.href} className="block rounded-xl border border-line bg-panel/70 p-3 transition hover:border-cyan">
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold text-sage">{f.title}</span>
      </div>
      <p className="mt-1 text-xs text-slate">{f.line}</p>
      <div className="mt-2">
        {liveOn.length ? <Pill>live on {liveOn.map((id) => CHAIN_META[id].short).join(" & ")}</Pill> : <Pill tone="warn">launching soon</Pill>}
      </div>
    </Link>
  );
}

function FeatureGrid() {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5" data-testid="feature-grid">
      {FEATURES.map((f) => (
        <FeatureCard key={f.key} f={f} />
      ))}
    </div>
  );
}

const ZERO: Address = "0x0000000000000000000000000000000000000000";

function ChainCard({ chainId, user }: { chainId: SupportedChainId; user?: Address }) {
  const m = CHAIN_META[chainId];
  const a = getAddresses(chainId);
  const { data: block, isError: rpcDown } = useBlockNumber({ chainId, watch: false });
  const { data: native } = useBalance({ address: user, chainId, query: { enabled: !!user } });
  const u = user ?? ZERO;
  const { data } = useReadContracts({
    allowFailure: true,
    contracts: [
      { address: m.usdc, abi: erc20Abi, functionName: "balanceOf", args: [u], chainId },
      { address: a.asc ?? ZERO, abi: erc20Abi, functionName: "balanceOf", args: [u], chainId },
      { address: a.staking ?? ZERO, abi: ascendStakingAbi, functionName: "balanceOf", args: [u], chainId },
      { address: a.vault ?? ZERO, abi: ascendVaultAbi, functionName: "maxWithdraw", args: [u], chainId },
      { address: a.asc ?? ZERO, abi: erc20Abi, functionName: "totalSupply", chainId },
    ],
    query: { enabled: true },
  });
  const v = (i: number) => (data?.[i]?.status === "success" ? (data[i].result as bigint) : undefined);
  return (
    <Card
      title={`Your Ascend positions · ${m.name}`}
      right={
        <span className={`rounded-full px-2 py-0.5 text-[11px] ${rpcDown ? "bg-danger/15 text-danger" : "bg-mint/15 text-mint"}`}>
          {rpcDown ? "RPC unreachable, retrying" : block ? `live · block ${block.toString()}` : "connecting…"}
        </span>
      }
    >
      <Row label="ASC role on this chain" value={m.isAscHomeChain ? "home chain (supply origin)" : "CCIP burn & mint"} />
      {user ? (
        <>
          <Row label={`${m.nativeSymbol} (gas)`} value={native ? Number(formatUnits(native.value, 18)).toFixed(4) : "—"} />
          <Row label="USDC" value={fmt(v(0), 6)} />
          <Row label="ASC" value={a.asc ? fmt(v(1), 18) : "—"} />
          <Row label="Staked ASC" value={a.staking ? fmt(v(2), 18) : "—"} />
          <Row label="Vault (USDC withdrawable)" value={a.vault ? fmt(v(3), 6) : "—"} />
        </>
      ) : (
        <p className="mt-2 text-sm text-slate">Connect a wallet to see your balances.</p>
      )}
      {a.asc && <Row label="ASC supply on this chain" value={fmt(v(4), 18, 0)} />}
    </Card>
  );
}

export default function DashboardPage() {
  const { address } = useAccount();
  const { wrongNetwork } = useViewChain();
  const anyDeployed = SUPPORTED_CHAINS.some((c) => !!getAddresses(c.id).asc);
  return (
    <div>
      <PageHeader
        title="Dashboard"
        subtitle="Live testnet status, prices and your balances on all nine supported testnets, read straight from the chain. Ascend runs no custodial backend."
      />
      {wrongNetwork && <WrongNetwork />}
      <FeatureGrid />
      <CrossChainStatus />
      <h2 className="mt-6 mb-2 text-sm font-semibold text-sage">Networks right now</h2>
      <div className="grid gap-4 md:grid-cols-2">
        {SUPPORTED_CHAINS.map((c) => (
          <PulseCard key={c.id} chainId={c.id} />
        ))}
        {SUPPORTED_CHAINS.map((c) => (
          <PriceCard key={c.id} chainId={c.id} />
        ))}
        {SUPPORTED_CHAINS.map((c) => (
          <LaneQuoteCard key={c.id} source={c.id} />
        ))}
      </div>
      <h2 className="mt-6 mb-2 text-sm font-semibold text-sage">You</h2>
      <div className="grid gap-4 md:grid-cols-2">
        <WalletCard address={address} />
        <GetStarted />
      </div>
      {anyDeployed && (
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {SUPPORTED_CHAINS.filter((c) => !!getAddresses(c.id).asc).map((c) => (
            <ChainCard key={c.id} chainId={c.id} user={address} />
          ))}
        </div>
      )}
    </div>
  );
}
