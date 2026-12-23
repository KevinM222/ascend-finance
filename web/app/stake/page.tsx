"use client";

import { useState } from "react";
import { erc20Abi, type Address } from "viem";
import { useAccount, useReadContract, useReadContracts } from "wagmi";
import { ascendDexAbi, ascendStakingAbi } from "@/lib/abis";
import { getAddresses } from "@/lib/contracts";
import { tokensFor } from "@/lib/tokens";
import { fmt, parseAmount } from "@/lib/format";
import { Card, Notice, PageHeader, Row, btnCls, btnGhostCls, inputCls } from "@/components/ui";
import { useViewChain } from "@/components/ViewChain";
import { RequireDeployed, WrongNetwork } from "@/components/Deployed";
import { PriceCard, PulseCard } from "@/components/live/Live";
import { StakePreview } from "@/components/live/Previews";
import { ApproveGate, NeedsWallet, TxStatus, useAppWrite } from "@/components/Tx";

const ZERO: Address = "0x0000000000000000000000000000000000000000";

export default function StakePage() {
  const { chainId, wrongNetwork } = useViewChain();
  const { address } = useAccount();
  const a = getAddresses(chainId);
  const u = address ?? ZERO;
  const [amount, setAmount] = useState("");
  const value = parseAmount(amount, 18);

  const { data } = useReadContracts({
    allowFailure: true,
    contracts: [
      { address: a.asc ?? ZERO, abi: erc20Abi, functionName: "balanceOf", args: [u], chainId },
      { address: a.staking ?? ZERO, abi: ascendStakingAbi, functionName: "balanceOf", args: [u], chainId },
      { address: a.staking ?? ZERO, abi: ascendStakingAbi, functionName: "discountBalanceOf", args: [u], chainId },
      { address: a.staking ?? ZERO, abi: ascendStakingAbi, functionName: "totalStaked", chainId },
      { address: a.dex ?? ZERO, abi: ascendDexAbi, functionName: "feeFor", args: [u], chainId },
      { address: a.dex ?? ZERO, abi: ascendDexAbi, functionName: "feeBps", chainId },
    ],
    query: { enabled: !!a.staking },
  });
  const r = (i: number) => (data?.[i]?.status === "success" ? (data[i].result as bigint) : undefined);
  const [wallet, staked, aged, total, myFee, baseFee] = [r(0), r(1), r(2), r(3), r(4), r(5)];

  const known = tokensFor(chainId);
  const { data: tiers } = useReadContract({ address: a.dex, abi: ascendDexAbi, functionName: "tiers", chainId, query: { enabled: !!a.dex } });
  const { data: earned, isSuccess: earnedLoaded } = useReadContracts({
    allowFailure: true,
    contracts: known.map((t) => ({ address: a.staking ?? ZERO, abi: ascendStakingAbi, functionName: "earned", args: [u, t.address], chainId }) as const),
    query: { enabled: !!a.staking && !!address },
  });
  // Keep Claim usable if the reads fail (never block a user on an RPC hiccup); disable it only when every balance is known to be 0.
  const hasClaimable = !earnedLoaded || !earned || earned.some((e) => e.status !== "success" || (e.result as bigint) > 0n);
  const stake = useAppWrite();
  const withdraw = useAppWrite();
  const claim = useAppWrite();

  return (
    <div>
      <PageHeader
        title="Stake ASC"
        subtitle="Stake your own ASC to unlock swap-fee discounts. Stakers also receive a pro-rata share of protocol-fee distributions when there are any — there is no fixed or promised rate. Withdraw any time."
      />
      {wrongNetwork ? (
        <WrongNetwork />
      ) : (
        <RequireDeployed
          chainId={chainId}
          need={["asc", "staking", "dex"]}
          feature="Stake ASC"
          gate="stake"
          action="Stake"
          summary="Stake ASC to lower your swap fee. The more you stake, the bigger the discount."
          preview={<StakePreview />}
          live={<><PriceCard chainId={chainId} /><PulseCard chainId={chainId} /></>}
        >
          <div className="grid gap-4 md:grid-cols-2">
            <Card title="Your stake">
              <Row label="Wallet ASC" value={fmt(wallet, 18)} />
              <Row label="Staked ASC" value={fmt(staked, 18)} />
              <Row label="Counts toward discount (aged ≥ 24h)" value={fmt(aged, 18)} />
              <Row label="Your swap fee" value={myFee !== undefined && baseFee !== undefined ? `${(Number(myFee) / 100).toFixed(2)}% (base ${(Number(baseFee) / 100).toFixed(2)}%)` : "—"} />
              <Row label="Total staked (all users)" value={fmt(total, 18, 0)} />
              <div className="mt-4 flex gap-2">
                <input className={inputCls} inputMode="decimal" placeholder="ASC amount" value={amount} onChange={(e) => setAmount(e.target.value)} />
                <button className={btnGhostCls} onClick={() => setAmount(wallet ? (Number(wallet) / 1e18).toString() : "")}>
                  Max
                </button>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <NeedsWallet>
                  <ApproveGate token={a.asc} spender={a.staking} amount={value} chainId={chainId} symbol="ASC">
                    <button className={btnCls} disabled={!value || stake.isPending} onClick={() => stake.writeContract({ address: a.staking!, abi: ascendStakingAbi, functionName: "stake", args: [value!], chainId })}>
                      Stake
                    </button>
                  </ApproveGate>
                  <button
                    className={btnGhostCls}
                    disabled={!value || withdraw.isPending}
                    onClick={() => withdraw.writeContract({ address: a.staking!, abi: ascendStakingAbi, functionName: "withdraw", args: [value!], chainId })}
                  >
                    Unstake
                  </button>
                </NeedsWallet>
              </div>
              <TxStatus hash={stake.data} error={stake.error} chainId={chainId} onRetry={stake.reset} />
              <TxStatus hash={withdraw.data} error={withdraw.error} chainId={chainId} onRetry={withdraw.reset} />
              <p className="mt-2 text-[11px] text-slate">Your existing aged stake keeps its discount when you top up; only the newly added amount ages for 24h (prevents flash-staking).</p>
            </Card>
            <Card title="Fee-discount tiers">
              {tiers && tiers.length > 0 ? (
                tiers.map((t, i) => <Row key={i} label={`≥ ${fmt(t.minStake, 18, 0)} ASC staked`} value={`${Number(t.discountBps) / 100}% off the swap fee`} />)
              ) : (
                <p className="text-sm text-slate">No tiers configured.</p>
              )}
              <h3 className="mt-5 text-sm font-semibold text-sage">Distributions you can claim</h3>
              {known.map((t, i) => (
                <Row key={t.address} label={t.symbol} value={earned?.[i]?.status === "success" ? fmt(earned[i].result as bigint, t.decimals, 6) : "—"} />
              ))}
              <div className="mt-3">
                <NeedsWallet>
                  <button className={btnCls} disabled={claim.isPending || !hasClaimable} onClick={() => claim.writeContract({ address: a.staking!, abi: ascendStakingAbi, functionName: "getReward", chainId })}>
                    {hasClaimable ? "Claim" : "Nothing to claim yet"}
                  </button>
                  <TxStatus hash={claim.data} error={claim.error} chainId={chainId} onRetry={claim.reset} />
                </NeedsWallet>
              </div>
              <div className="mt-4">
                <Notice>Distributions come only from actual protocol swap fees streamed over 7 days. They can be zero, vary week to week, and are a usage feature — not an investment product.</Notice>
              </div>
            </Card>
          </div>
        </RequireDeployed>
      )}
    </div>
  );
}
