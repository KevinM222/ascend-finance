"use client";

import { useState } from "react";
import { erc20Abi, type Address } from "viem";
import { useConnection, useReadContract, useReadContracts, useWriteContract } from "wagmi";
import { ascendMessengerAbi, ascendVaultAbi } from "@/lib/abis";
import { CHAIN_META } from "@/lib/chains";
import { getAddresses } from "@/lib/contracts";
import { fmt, parseAmount } from "@/lib/format";
import { Card, PageHeader, Row, btnCls, btnGhostCls, inputCls } from "@/components/ui";
import { useViewChain } from "@/components/ViewChain";
import { RequireDeployed, WrongNetwork } from "@/components/Deployed";
import { ApproveGate, NeedsWallet, TxStatus } from "@/components/Tx";

const ZERO: Address = "0x0000000000000000000000000000000000000000";

export default function VaultPage() {
  const { chainId, wrongNetwork } = useViewChain();
  const { address } = useConnection();
  const m = CHAIN_META[chainId];
  const remote = CHAIN_META[m.remote];
  const a = getAddresses(chainId);
  const u = address ?? ZERO;
  const [amount, setAmount] = useState("");
  const value = parseAmount(amount, 6);

  const { data } = useReadContracts({
    allowFailure: true,
    contracts: [
      { address: m.usdc, abi: erc20Abi, functionName: "balanceOf", args: [u], chainId },
      { address: a.vault ?? ZERO, abi: ascendVaultAbi, functionName: "maxWithdraw", args: [u], chainId },
      { address: a.vault ?? ZERO, abi: ascendVaultAbi, functionName: "totalAssets", chainId },
      { address: a.vault ?? ZERO, abi: ascendVaultAbi, functionName: "maxDeposit", args: [u], chainId },
    ],
    query: { enabled: !!a.vault },
  });
  const r = (i: number) => (data?.[i]?.status === "success" ? (data[i].result as bigint) : undefined);
  const { data: remotePos } = useReadContract({
    address: a.messenger,
    abi: ascendMessengerAbi,
    functionName: "remotePositions",
    args: address ? [address, remote.ccipSelector] : undefined,
    chainId,
    query: { enabled: !!a.messenger && !!address },
  });
  const { data: syncFee } = useReadContract({
    address: a.messenger,
    abi: ascendMessengerAbi,
    functionName: "quoteSync",
    args: address ? [remote.ccipSelector, address] : undefined,
    chainId,
    query: { enabled: !!a.messenger && !!address },
  });
  const dep = useWriteContract();
  const wd = useWriteContract();
  const sync = useWriteContract();

  return (
    <div>
      <PageHeader title="USDC Vault" subtitle="A non-custodial ERC-4626 vault: deposit USDC, withdraw any time. No admin can move vault assets. Optionally mirror your position to the other chain via Chainlink CCIP (data only)." />
      {wrongNetwork ? (
        <WrongNetwork />
      ) : (
        <RequireDeployed chainId={chainId} need={["vault", "messenger"]}>
          <div className="grid gap-4 md:grid-cols-2">
            <Card title={`Vault on ${m.name}`}>
              <Row label="Wallet USDC" value={fmt(r(0), 6)} />
              <Row label="Your withdrawable USDC" value={fmt(r(1), 6)} />
              <Row label="Vault total" value={fmt(r(2), 6, 2)} />
              <Row label="Deposit room (testnet cap)" value={fmt(r(3), 6, 2)} />
              <input className={`${inputCls} mt-3`} inputMode="decimal" placeholder="USDC amount" value={amount} onChange={(e) => setAmount(e.target.value)} />
              <div className="mt-3 grid grid-cols-2 gap-2">
                <NeedsWallet>
                  <ApproveGate token={m.usdc} spender={a.vault} amount={value} chainId={chainId} symbol="USDC">
                    <button className={btnCls} disabled={!value || dep.isPending} onClick={() => dep.writeContract({ address: a.vault!, abi: ascendVaultAbi, functionName: "deposit", args: [value!, address!], chainId })}>
                      Deposit
                    </button>
                  </ApproveGate>
                  <button className={btnGhostCls} disabled={!value || wd.isPending} onClick={() => wd.writeContract({ address: a.vault!, abi: ascendVaultAbi, functionName: "withdraw", args: [value!, address!, address!], chainId })}>
                    Withdraw
                  </button>
                </NeedsWallet>
              </div>
              <TxStatus hash={dep.data ?? wd.data} chainId={chainId} />
            </Card>
            <Card title="Cross-chain position (CCIP)">
              <Row label={`Mirrored from ${remote.name}: assets`} value={remotePos ? fmt(remotePos[1], 6) : "—"} />
              <Row label="Snapshot time" value={remotePos && remotePos[2] > 0n ? new Date(Number(remotePos[2]) * 1000).toLocaleString() : "—"} />
              <Row label={`Fee to publish this chain's position (${m.nativeSymbol})`} value={syncFee !== undefined ? fmt(syncFee, 18, 6) : "—"} />
              <div className="mt-3">
                <NeedsWallet>
                  <button
                    className={btnCls}
                    disabled={syncFee === undefined || sync.isPending}
                    onClick={() => sync.writeContract({ address: a.messenger!, abi: ascendMessengerAbi, functionName: "syncPosition", args: [remote.ccipSelector], value: syncFee!, chainId })}
                  >
                    Publish my position to {remote.short}
                  </button>
                  <TxStatus hash={sync.data} chainId={chainId} ccip />
                </NeedsWallet>
              </div>
              <p className="mt-2 text-[11px] text-slate">Sends data only (your shares/assets snapshot). No tokens move across chains in this step.</p>
            </Card>
          </div>
        </RequireDeployed>
      )}
    </div>
  );
}
