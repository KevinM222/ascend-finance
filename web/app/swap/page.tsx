"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { erc20Abi, type Address } from "viem";
import { useAccount, useReadContract, useSimulateContract } from "wagmi";
import { ascendDexAbi } from "@/lib/abis";
import { humanizeError, isRevertError } from "@/lib/errors";
import { checkSwapInputs, flipPayAmount, impactTier, priceImpactBps } from "@/lib/swap";
import { getAddresses } from "@/lib/contracts";
import { defaultSwapPair, tokensFor } from "@/lib/tokens";
import { applySlippage, deadlineFromNow, fmt, parseAmount, trimUnits } from "@/lib/format";
import type { SupportedChainId } from "@/lib/chains";
import { Card, PageHeader, Row, btnCls, btnGhostCls, inputCls } from "@/components/ui";
import { useViewChain } from "@/components/ViewChain";
import { RequireDeployed, WrongNetwork } from "@/components/Deployed";
import { PriceCard, PulseCard } from "@/components/live/Live";
import { SwapPreview } from "@/components/live/Previews";
import { ApproveGate, NeedsWallet, TxStatus, WrapNativeHint, useAppWrite } from "@/components/Tx";
import { TokenSelect } from "@/components/TokenSelect";

/**
 * Rendered only once allowance is sufficient. Simulates the exact swap from the user's account first:
 * if the pool/price guard would revert, we say why instead of letting a smart wallet fail with
 * "failed to estimate gas for user operation".
 */
function SwapAction({ dex, chainId, account, tIn, tOut, amountIn, minOut, onWrite, pending }: {
  dex: Address; chainId: SupportedChainId; account: Address; tIn: Address; tOut: Address; amountIn: bigint; minOut: bigint; onWrite: () => void; pending: boolean;
}) {
  // Far-off, memoised deadline for the simulation only (the real tx gets a fresh 20-minute one).
  const simDeadline = useMemo(() => deadlineFromNow(60), []);
  const sim = useSimulateContract({ address: dex, abi: ascendDexAbi, functionName: "swapExactIn", args: [tIn, tOut, amountIn, minOut, account, simDeadline], account, chainId });
  const blocked = sim.isError && isRevertError(sim.error);
  return (
    <div>
      <button className={btnCls} disabled={pending || blocked} onClick={onWrite}>
        {pending ? "Confirm in wallet…" : "Swap"}
      </button>
      {blocked && <p className="mt-2 text-xs text-warn" role="alert">{humanizeError(sim.error)}</p>}
    </div>
  );
}

export default function SwapPage() {
  const { chainId, wrongNetwork } = useViewChain();
  const { address } = useAccount();
  const dex = getAddresses(chainId).dex;
  const tokens = useMemo(() => tokensFor(chainId), [chainId]);
  const defaults = useMemo(() => defaultSwapPair(tokens, chainId), [tokens, chainId]);
  const [inIdx, setIn] = useState(defaults.inIdx);
  const [outIdx, setOut] = useState(defaults.outIdx);
  const [amount, setAmount] = useState("");
  // Re-apply defaults when the viewed chain changes (state otherwise stays at USDC/wrapped).
  // Adjusting state during render (not in an effect) is React's recommended pattern for this.
  const [seenChain, setSeenChain] = useState(chainId);
  if (seenChain !== chainId) {
    setSeenChain(chainId);
    setIn(defaults.inIdx);
    setOut(defaults.outIdx);
  }
  const [slippageBps, setSlippage] = useState(50);
  const [impactAck, setImpactAck] = useState(false);
  const [ackKey, setAckKey] = useState("");
  const tIn = tokens[inIdx] ?? tokens[0];
  const tOut = tokens[outIdx] ?? tokens[1];
  const amountIn = parseAmount(amount, tIn.decimals);
  const same = tIn.address === tOut.address;
  const impactKey = `${tIn.address}-${tOut.address}-${amount}`;
  if (ackKey !== impactKey) {
    setAckKey(impactKey);
    setImpactAck(false);
  }

  const { data: q, error: quoteError } = useReadContract({
    address: dex,
    abi: ascendDexAbi,
    functionName: "quote",
    args: amountIn && address ? [tIn.address, tOut.address, amountIn, address] : undefined,
    chainId,
    query: { enabled: !!dex && !!amountIn && !!address && !same },
  });
  const quoteOut = q?.[0];
  const feeBps = q?.[1];
  const minOut = quoteOut !== undefined ? applySlippage(quoteOut, slippageBps) : undefined;
  const { writeContract, data: hash, isPending, error, reset } = useAppWrite();
  const { data: balance } = useReadContract({
    address: tIn.address, abi: erc20Abi, functionName: "balanceOf", args: address ? [address] : undefined, chainId, query: { enabled: !!address },
  });
  const { data: outBalance } = useReadContract({
    address: tOut.address, abi: erc20Abi, functionName: "balanceOf", args: address ? [address] : undefined, chainId, query: { enabled: !!address && !same },
  });
  const { data: reserves } = useReadContract({
    address: dex, abi: ascendDexAbi, functionName: "getReserves", args: [tIn.address, tOut.address], chainId, query: { enabled: !!dex && !same },
  });
  const check = checkSwapInputs({ amountIn, balance, reserveIn: reserves?.[0], reserveOut: reserves?.[1] });
  const impact = amountIn && reserves ? priceImpactBps(amountIn, reserves[0]) : 0;
  const tier = impactTier(impact);
  const ready = !!amountIn && minOut !== undefined && !!address && !!dex && check.ok && !same && (tier !== "warn" || impactAck);

  return (
    <div className="mx-auto max-w-lg">
      <PageHeader title="Swap" subtitle="Constant-product swaps with slippage limits, deadlines and a Chainlink price-feed guard. Staked ASC lowers your swap fee." />
      {wrongNetwork ? (
        <WrongNetwork />
      ) : (
        <RequireDeployed
          chainId={chainId}
          need={["dex"]}
          feature="Swap"
          gate="swap"
          action="Swap"
          summary="Swap testnet tokens against Ascend pools, with a slippage limit, a deadline and a Chainlink price guard on every trade."
          preview={<SwapPreview chainId={chainId} />}
          live={<><PriceCard chainId={chainId} /><PulseCard chainId={chainId} /></>}
        >
          <Card>
            <label className="flex justify-between text-xs text-slate">
              <span>You pay</span>
              <span>
                Balance: {fmt(balance, tIn.decimals, 6)} {tIn.symbol}
                {balance !== undefined && balance > 0n && (
                  <button type="button" className="ml-2 underline hover:text-aqua" onClick={() => setAmount(trimUnits(balance, tIn.decimals, tIn.decimals))}>
                    Max
                  </button>
                )}
              </span>
            </label>
            <div className="mt-1 flex gap-2">
              <input className={inputCls} inputMode="decimal" placeholder="0.0" value={amount} onChange={(e) => setAmount(e.target.value)} />
              <TokenSelect label="Token in" tokens={tokens} value={inIdx} onChange={setIn} />
            </div>
            <div className="my-3 flex justify-center">
              <button
                className={btnGhostCls}
                aria-label="Flip"
                onClick={() => {
                  setAmount(flipPayAmount(quoteOut, tOut.decimals, outBalance));
                  setImpactAck(false);
                  setIn(outIdx);
                  setOut(inIdx);
                }}
              >
                ⇅
              </button>
            </div>
            <label className="text-xs text-slate">You receive (estimate)</label>
            <div className="mt-1 flex gap-2">
              <input className={inputCls} readOnly value={quoteOut !== undefined ? fmt(quoteOut, tOut.decimals, 6) : ""} placeholder="—" />
              <TokenSelect label="Token out" tokens={tokens} value={outIdx} onChange={setOut} />
            </div>
            <div className="mt-4">
              <Row label={`Pool depth (${tIn.symbol} / ${tOut.symbol})`} value={reserves ? `${fmt(reserves[0], tIn.decimals, 4)} / ${fmt(reserves[1], tOut.decimals, 4)}` : "—"} />
              <Row label="Price impact" value={amountIn && reserves ? `${(impact / 100).toFixed(2)}%` : "—"} />
              <Row label="Your fee" value={feeBps !== undefined ? `${(Number(feeBps) / 100).toFixed(2)}%` : "—"} />
              <Row label={`Minimum received (${slippageBps / 100}% slippage)`} value={minOut !== undefined ? fmt(minOut, tOut.decimals, 6) : "—"} />
              <div className="mt-2 flex items-center gap-2 text-xs text-slate">
                Slippage
                {[10, 50, 100].map((b) => (
                  <button key={b} className={`${btnGhostCls} ${slippageBps === b ? "border-cyan text-aqua" : ""}`} onClick={() => setSlippage(b)}>
                    {b / 100}%
                  </button>
                ))}
              </div>
            </div>
            {!same && reserves && reserves[0] === 0n && reserves[1] === 0n && (
              <p className="mt-2 text-xs text-warn" role="status" data-testid="no-pool">
                No pool yet for {tIn.symbol} / {tOut.symbol} on this network, so it can&apos;t be swapped. Pick a pair with liquidity, or{" "}
                <Link className="underline hover:text-aqua" href="/liquidity">add liquidity</Link> to create it.
              </p>
            )}
            {quoteError && amountIn && <p className="mt-2 text-xs text-danger">No quote: pool may be empty or missing.</p>}
            {!check.ok && check.reason === "balance" && <p className="mt-2 text-xs text-warn" role="alert">Your {tIn.symbol} balance is lower than this amount, so the swap would fail. Lower the amount or use Max.</p>}
            {!check.ok && check.reason === "pool" && <p className="mt-2 text-xs text-warn" role="alert">There is no liquidity for this pair on this network yet. Try the pair that has a pool.</p>}
            {!check.ok && check.reason === "impact" && (
              <p className="mt-2 text-xs text-danger" role="alert">
                Price impact is {(impact / 100).toFixed(1)}% (over 50%). This trade is blocked — try a much smaller amount.
              </p>
            )}
            {check.ok && tier === "warn" && (
              <div className="mt-2 text-xs text-danger" role="alert">
                <p>Price impact is about {(impact / 100).toFixed(1)}%. This is a large move relative to the pool.</p>
                <label className="mt-1 flex items-center gap-2">
                  <input type="checkbox" checked={impactAck} onChange={(e) => setImpactAck(e.target.checked)} />
                  I understand, and I still want to swap.
                </label>
              </div>
            )}
            {check.ok && tier === "ok" && impact > 500 && (
              <p className="mt-2 text-xs text-warn" role="status">This pool is small, so this trade moves the price by about {(impact / 100).toFixed(1)}%.</p>
            )}
            {same && <p className="mt-2 text-xs text-warn">Choose two different tokens.</p>}
            <div className="mt-4">
              <NeedsWallet>
                {!check.ok && check.reason === "balance" ? (
                  <button className={btnCls} disabled>
                    Insufficient {tIn.symbol} balance
                  </button>
                ) : (
                <ApproveGate token={tIn.address} spender={dex} amount={amountIn} chainId={chainId} symbol={tIn.symbol}>
                  {ready ? (
                    <SwapAction
                      dex={dex}
                      chainId={chainId}
                      account={address}
                      tIn={tIn.address}
                      tOut={tOut.address}
                      amountIn={amountIn}
                      minOut={minOut}
                      pending={isPending}
                      onWrite={() =>
                        writeContract({
                          address: dex,
                          abi: ascendDexAbi,
                          functionName: "swapExactIn",
                          args: [tIn.address, tOut.address, amountIn, minOut, address, deadlineFromNow(20)],
                          chainId,
                        })
                      }
                    />
                  ) : (
                    <button className={btnCls} disabled>
                      Swap
                    </button>
                  )}
                </ApproveGate>
                )}
                <WrapNativeHint chainId={chainId} token={tIn.address} needed={amountIn} />
                <TxStatus hash={hash} error={error} chainId={chainId} onRetry={reset} />
              </NeedsWallet>
            </div>
          </Card>
        </RequireDeployed>
      )}
    </div>
  );
}
