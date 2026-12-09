"use client";

import { useState } from "react";
import { erc20Abi, type Address } from "viem";
import { useAccount, useBalance, useReadContract, useReadContracts, useSimulateContract } from "wagmi";
import { ascendMessengerAbi, ascendVaultAbi } from "@/lib/abis";
import { CHAIN_META, type SupportedChainId } from "@/lib/chains";
import { getAddresses } from "@/lib/contracts";
import { fmt, parseAmount, trimUnits } from "@/lib/format";
import { humanizeError, isRevertError } from "@/lib/errors";
import { planWithdraw, type WithdrawPlan } from "@/lib/vault";
import { nativeFeeShortfall } from "@/lib/bridge";
import { Card, PageHeader, Row, btnCls, btnGhostCls, inputCls } from "@/components/ui";
import { useViewChain } from "@/components/ViewChain";
import { NotOffered, RequireDeployed, WrongNetwork } from "@/components/Deployed";
import { chainsWith } from "@/lib/networks";
import { AaveMarketCard, PulseCard } from "@/components/live/Live";
import { VaultPreview } from "@/components/live/Previews";
import { ApproveGate, NeedsWallet, TxStatus, useAppWrite } from "@/components/Tx";

const ZERO: Address = "0x0000000000000000000000000000000000000000";

/** Preflight (eth_call from the user's own account) so a call that would revert is never sent. */
function DepositAction({ vault, chainId, account, assets, onWrite, pending }: { vault: Address; chainId: SupportedChainId; account: Address; assets: bigint; onWrite: () => void; pending: boolean }) {
  const sim = useSimulateContract({ address: vault, abi: ascendVaultAbi, functionName: "deposit", args: [assets, account], account, chainId });
  const blocked = sim.isError && isRevertError(sim.error);
  return (
    <div>
      <button className={btnCls} disabled={pending || blocked} onClick={onWrite}>
        {pending ? "Confirm in wallet…" : "Deposit"}
      </button>
      {blocked && <p className="mt-2 text-xs text-warn" role="alert">{humanizeError(sim.error)}</p>}
    </div>
  );
}

function WithdrawAction({ vault, chainId, account, plan, onWrite, pending }: { vault: Address; chainId: SupportedChainId; account: Address; plan: WithdrawPlan; onWrite: () => void; pending: boolean }) {
  const w = useSimulateContract({
    address: vault, abi: ascendVaultAbi, functionName: "withdraw",
    args: [plan.kind === "withdraw" ? plan.assets : 0n, account, account], account, chainId,
    query: { enabled: plan.kind === "withdraw" },
  });
  const r = useSimulateContract({
    address: vault, abi: ascendVaultAbi, functionName: "redeem",
    args: [plan.kind === "redeem" ? plan.shares : 0n, account, account], account, chainId,
    query: { enabled: plan.kind === "redeem" },
  });
  const sim = plan.kind === "redeem" ? r : w;
  const blocked = plan.kind !== "none" && sim.isError && isRevertError(sim.error);
  return (
    <div>
      <button className={btnGhostCls} disabled={plan.kind === "none" || pending || blocked} onClick={onWrite}>
        {pending ? "Confirm in wallet…" : "Withdraw"}
      </button>
      {blocked && <p className="mt-2 text-xs text-warn" role="alert">{humanizeError(sim.error)}</p>}
    </div>
  );
}

export default function VaultPage() {
  const { chainId, wrongNetwork } = useViewChain();
  const { address } = useAccount();
  const m = CHAIN_META[chainId];
  const remote = CHAIN_META[m.remote];
  const a = getAddresses(chainId);
  const u = address ?? ZERO;
  const [amount, setAmount] = useState("");
  const value = parseAmount(amount, 6);
  const { data: nativeBal } = useBalance({ address, chainId, query: { enabled: !!address } });

  const { data } = useReadContracts({
    allowFailure: true,
    contracts: [
      { address: m.vaultAsset, abi: erc20Abi, functionName: "balanceOf", args: [u], chainId },
      { address: a.vault ?? ZERO, abi: ascendVaultAbi, functionName: "maxWithdraw", args: [u], chainId },
      { address: a.vault ?? ZERO, abi: ascendVaultAbi, functionName: "totalAssets", chainId },
      { address: a.vault ?? ZERO, abi: ascendVaultAbi, functionName: "maxDeposit", args: [u], chainId },
      { address: a.vault ?? ZERO, abi: ascendVaultAbi, functionName: "balanceOf", args: [u], chainId },
      { address: a.vault ?? ZERO, abi: ascendVaultAbi, functionName: "availableLiquidity", chainId },
      { address: a.vault ?? ZERO, abi: ascendVaultAbi, functionName: "maxRedeem", args: [u], chainId },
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
  const dep = useAppWrite();
  const wd = useAppWrite();
  const { data: peer } = useReadContract({
    address: a.messenger,
    abi: ascendMessengerAbi,
    functionName: "peers",
    args: [remote.ccipSelector],
    chainId,
    query: { enabled: !!a.messenger },
  });
  const linked = peer !== undefined && peer !== ZERO;
  const sync = useAppWrite();
  const kind = useAppWrite();
  const shares = r(4);
  const position = r(1);
  const plan = planWithdraw({ amount: value, shares, maxWithdraw: position, maxRedeem: r(6) });
  const noPosition = !!address && shares === 0n;
  const overDeposit = !!(value && r(0) !== undefined && value > r(0)!);
  const syncFeeMsg = nativeFeeShortfall(syncFee, address ? nativeBal?.value : undefined, m.nativeSymbol);
  const depositMax = (() => {
    const bal = r(0);
    const room = r(3);
    return bal === undefined ? undefined : room === undefined ? bal : bal < room ? bal : room;
  })();
  const withdrawMsg =
    value && plan.kind === "none"
      ? plan.reason === "no-position"
        ? "This wallet has no vault balance yet — Deposit first (two steps: Approve, then Deposit). Withdraw unlocks once the Deposit confirms."
        : plan.reason === "no-liquidity"
          ? "The lending market has no spare cash right now. Use \u201cRedeem in kind\u201d below."
          : plan.reason === "over-max"
            ? `You can withdraw up to ${fmt(position, 6, 6)} USDC right now. Press \u201cMax withdraw\u201d.`
            : undefined
      : undefined;

  return (
    <div>
      <PageHeader
        title="USDC Vault"
        subtitle="A non-custodial ERC-4626 vault that supplies USDC to a lending market. Withdraw any time; no admin can move vault assets. Any interest is whatever the underlying market pays — variable, possibly zero, and not promised by Ascend."
      />
      {a.vault && (
      <div className={`mb-4 rounded-xl border px-4 py-3 text-sm ${m.lendingIsMock ? "border-warn/60 bg-warn/10 text-warn" : "border-line bg-ink/60 text-sage"}`}>
        <strong>Lending market on {m.name}:</strong> {m.lendingMarketLabel}.{" "}
        {m.lendingIsMock
          ? "Aave v3 is wired only on Base Sepolia, so on this chain the vault uses a clearly labelled mock market that only exists to exercise the flow. It accrues nothing on its own."
          : "Deposits are supplied to Aave v3's public testnet market; the vault holds the resulting aTokens."}{" "}
        Vault asset: <strong>{m.vaultAssetLabel}</strong> — get it from {m.vaultAssetSource}
      </div>
      )}
      {wrongNetwork ? (
        <WrongNetwork />
      ) : !m.hasVault ? (
        <NotOffered
          chainId={chainId}
          feature="The USDC vault"
          reason={`Chainlink publishes no testnet data feeds on ${m.name} and there is no Circle USDC there, so Ascend doesn't deploy the vault or the position messenger on it. Swaps, staking and bridging ASC work there.`}
          availableOn={chainsWith("vault")}
        />
      ) : (
        <RequireDeployed
          chainId={chainId}
          need={["vault", "messenger"]}
          feature="USDC vault"
          gate="vault"
          action="Deposit"
          summary="Deposit USDC into a non-custodial vault that supplies it to a lending market. Withdraw any time."
          preview={<VaultPreview chainId={chainId} />}
          live={chainId === 84532 ? <><AaveMarketCard /><PulseCard chainId={chainId} /></> : <PulseCard chainId={chainId} />}
        >
          <div className="grid gap-4 md:grid-cols-2">
            <div id="withdraw" className="scroll-mt-24"><Card title={`Vault on ${m.name}`}>
              <Row label={`Wallet ${m.vaultAssetLabel}`} value={fmt(r(0), 6)} />
              <Row label="Withdrawable now" value={fmt(position, 6, 6)} />
              <Row label="Vault total (incl. supplied)" value={fmt(r(2), 6, 2)} />
              <Row label="Market liquidity available to the vault" value={fmt(r(5), 6, 2)} />
              <Row label="Deposit room (testnet cap)" value={fmt(r(3), 6, 2)} />
              <input className={`${inputCls} mt-3`} inputMode="decimal" placeholder="USDC amount" value={amount} onChange={(e) => setAmount(e.target.value)} />
              <div className="mt-2 flex gap-2 text-xs">
                <button className={btnGhostCls} type="button" disabled={!depositMax} onClick={() => depositMax !== undefined && setAmount(trimUnits(depositMax, 6))}>
                  Max deposit
                </button>
                <button className={btnGhostCls} type="button" disabled={!position} onClick={() => position !== undefined && setAmount(trimUnits(position, 6))}>
                  Max withdraw
                </button>
              </div>
              {noPosition && !value && (
                <p className="mt-2 text-xs text-slate" role="note">
                  You have no vault balance yet. To deposit: enter an amount, press Approve, wait for it to confirm, then press Deposit. Withdraw unlocks after the Deposit confirms.
                </p>
              )}
              <div className="mt-3 grid grid-cols-2 items-start gap-2">
                <NeedsWallet>
                  {overDeposit ? (
                    <button className={btnCls} disabled>
                      Insufficient USDC balance
                    </button>
                  ) : (
                  <ApproveGate token={m.vaultAsset} spender={a.vault} amount={value} chainId={chainId} symbol="USDC">
                    {value && address ? (
                      <DepositAction
                        vault={a.vault!}
                        chainId={chainId}
                        account={address}
                        assets={value}
                        pending={dep.isPending}
                        onWrite={() => dep.writeContract({ address: a.vault!, abi: ascendVaultAbi, functionName: "deposit", args: [value, address], chainId })}
                      />
                    ) : (
                      <button className={btnCls} disabled>
                        Deposit
                      </button>
                    )}
                  </ApproveGate>
                  )}
                  {address && a.vault ? (
                    <WithdrawAction
                      vault={a.vault}
                      chainId={chainId}
                      account={address}
                      plan={plan}
                      pending={wd.isPending}
                      onWrite={() => {
                        if (plan.kind === "redeem") wd.writeContract({ address: a.vault!, abi: ascendVaultAbi, functionName: "redeem", args: [plan.shares, address, address], chainId });
                        else if (plan.kind === "withdraw") wd.writeContract({ address: a.vault!, abi: ascendVaultAbi, functionName: "withdraw", args: [plan.assets, address, address], chainId });
                      }}
                    />
                  ) : null}
                </NeedsWallet>
              </div>
              {withdrawMsg && (
                <p className="mt-2 text-xs text-warn" role="status">
                  {withdrawMsg}
                </p>
              )}
              <TxStatus hash={dep.data} error={dep.error} chainId={chainId} onRetry={dep.reset} />
              <TxStatus hash={wd.data} error={wd.error} chainId={chainId} onRetry={wd.reset} />
              <TxStatus hash={kind.data} error={kind.error} chainId={chainId} onRetry={kind.reset} />
              <details className="mt-3 text-xs text-slate">
                <summary className="cursor-pointer text-sage">Exit even if the market is fully borrowed</summary>
                <p className="mt-2">
                  If the lending market temporarily lacks cash, &ldquo;Withdrawable now&rdquo; can be lower than your position. &ldquo;Redeem in kind&rdquo; burns all your vault shares and sends you your
                  pro-rata receipt tokens (aTokens) directly, which you can redeem on the market later.
                </p>
                <NeedsWallet>
                  <button
                    className={`${btnGhostCls} mt-2`}
                    disabled={!shares || kind.isPending}
                    onClick={() => kind.writeContract({ address: a.vault!, abi: ascendVaultAbi, functionName: "redeemInKind", args: [shares!, address!, address!], chainId })}
                  >
                    Redeem all shares in kind
                  </button>
                </NeedsWallet>
              </details>
            </Card></div>
            <Card title="Cross-chain position (CCIP)">
              <Row label={`Mirrored from ${remote.name}: assets`} value={remotePos ? fmt(remotePos[1], 6) : "—"} />
              <Row label="Snapshot time" value={remotePos && remotePos[2] > 0n ? new Date(Number(remotePos[2]) * 1000).toLocaleString() : "—"} />
              <Row label={`Fee to publish this chain's position (${m.nativeSymbol})`} value={syncFee !== undefined ? fmt(syncFee, 18, 6) : "—"} />
              <div className="mt-3">
                <NeedsWallet>
                  <button
                    className={btnCls}
                    disabled={!linked || syncFee === undefined || sync.isPending || !!syncFeeMsg}
                    onClick={() => sync.writeContract({ address: a.messenger!, abi: ascendMessengerAbi, functionName: "syncPosition", args: [remote.ccipSelector], value: syncFee!, chainId })}
                  >
                    {syncFeeMsg ? `Need ${m.nativeSymbol} for the fee` : `Publish my position to ${remote.short}`}
                  </button>
                  {syncFeeMsg && (
                    <p className="mt-2 text-xs text-warn" role="alert">
                      {syncFeeMsg} The messenger charges this fee in {m.nativeSymbol} only (it cannot be paid in LINK).
                    </p>
                  )}
                  <TxStatus hash={sync.data} error={sync.error} chainId={chainId} ccip onRetry={sync.reset} />
                </NeedsWallet>
              </div>
              {peer !== undefined && !linked && <p className="mt-2 text-xs text-warn">Opens once {remote.name} is deployed and linked. Your deposits and withdrawals on this chain work now.</p>}
              <p className="mt-2 text-[11px] text-slate">Sends data only (your shares/assets snapshot). No tokens move across chains in this step.</p>
            </Card>
          </div>
        </RequireDeployed>
      )}
    </div>
  );
}
