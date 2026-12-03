"use client";

import { erc20Abi, formatUnits, type Address } from "viem";
import { useBalance, useConnection, useReadContracts, useBlockNumber } from "wagmi";
import { CHAIN_META, SUPPORTED_CHAINS, type SupportedChainId } from "@/lib/chains";
import { getAddresses } from "@/lib/contracts";
import { ascendStakingAbi, ascendVaultAbi } from "@/lib/abis";
import { fmt } from "@/lib/format";
import { Card, Notice, PageHeader, Row } from "@/components/ui";
import { useViewChain } from "@/components/ViewChain";
import { WrongNetwork } from "@/components/Deployed";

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
      title={m.name}
      right={
        <span className={`rounded-full px-2 py-0.5 text-[11px] ${rpcDown ? "bg-danger/15 text-danger" : "bg-mint/15 text-mint"}`}>
          {rpcDown ? "RPC unreachable" : block ? `block ${block.toString()}` : "…"}
        </span>
      }
    >
      <Row label="Network status" value={a.asc ? "Ascend deployed" : "Ascend not deployed yet"} />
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

export default function Dashboard() {
  const { address } = useConnection();
  const { wrongNetwork } = useViewChain();
  return (
    <div>
      <PageHeader
        title="Dashboard"
        subtitle="Status and balances across both supported testnets. Everything shown is read directly from the chain; Ascend runs no custodial backend."
      />
      {wrongNetwork && <WrongNetwork />}
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        {SUPPORTED_CHAINS.map((c) => (
          <ChainCard key={c.id} chainId={c.id} user={address} />
        ))}
      </div>
      <div className="mt-6">
        <Notice>
          Need testnet funds? Use the official faucets for Base Sepolia ETH, Polygon Amoy POL, testnet USDC (Circle) and LINK (Chainlink). Testnet tokens have no value.
        </Notice>
      </div>
    </div>
  );
}
