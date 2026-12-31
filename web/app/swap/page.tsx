"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { erc20Abi, type Address } from "viem";
import { useAccount, useReadContract, useReadContracts, useSimulateContract } from "wagmi";
import { ascendDexAbi, priceFeedConsumerAbi } from "@/lib/abis";
import { poolHealth, widensGap } from "@/lib/poolHealth";
import { PoolHealthBanner } from "@/components/PoolHealthBanner";
import { classifyGuard, driftBps, GUARD_BPS } from "@/lib/guard";
import { humanizeError, isRevertError } from "@/lib/errors";
import { checkSwapInputs, flipPayAmount, impactTier, priceImpactBps } from "@/lib/swap";
import { getAddresses } from "@/lib/contracts";
import { defaultSwapPair, tokensFor } from "@/lib/tokens";
import { CHAIN_META } from "@/lib/chains";
import { fmtUsd, poolDepthUsd } from "@/lib/depth";
import { usdPriceOf } from "@/components/PoolList";
import { usePrices } from "@/components/live/hooks";
import { formatUnits } from "viem";
import { applySlippage, deadlineFromNow, fmt, fmtFeePips, parseAmount, trimUnits } from "@/lib/format";
import type { SupportedChainId } from "@/lib/chains";
import { zeroAddress } from "viem";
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
  const feePips = q?.[1];
  const { data: poolCfg } = useReadContract({
    address: dex,
    abi: ascendDexAbi,
    functionName: "poolConfig",
    args: [tIn.address, tOut.address],
    chainId,
    query: { enabled: !!dex && !same },
  });
  const baseFeePips = poolCfg?.[0];
  const isStablePool = poolCfg?.[2] ?? false;
  const minOut = quoteOut !== undefined ? applySlippage(quoteOut, slippageBps) : undefined;
  const { writeContract, data: hash, isPending, error, reset } = useAppWrite();
  const { data: balance } = useReadContract({
    address: tIn.address, abi: erc20Abi, functionName: "balanceOf", args: address ? [address] : undefined, chainId, query: { enabled: !!address },
  });
  const { data: outBalance } = useReadContract({
    address: tOut.address, abi: erc20Abi, functionName: "balanceOf", args: address ? [address] : undefined, chainId, query: { enabled: !!address && !same },
  });
  const { data: reserves, isLoading: reservesLoading } = useReadContract({
    address: dex, abi: ascendDexAbi, functionName: "getReserves", args: [tIn.address, tOut.address], chainId, query: { enabled: !!dex && !same },
  });
  // Chainlink guard: does the DEX have a price feed for both tokens, and how far is the pool from that price?
  const { data: feedAddrs, isLoading: feedsLoading } = useReadContracts({
    allowFailure: true,
    contracts: [tIn.address, tOut.address].map((t) => ({ address: dex, abi: ascendDexAbi, functionName: "priceFeeds", args: [t], chainId }) as const),
    query: { enabled: !!dex && !same, refetchInterval: 60_000 },
  });
  const feedIn = feedAddrs?.[0]?.status === "success" ? (feedAddrs[0].result as Address) : undefined;
  const feedOut = feedAddrs?.[1]?.status === "success" ? (feedAddrs[1].result as Address) : undefined;
  const guarded = !!feedIn && !!feedOut && feedIn !== zeroAddress && feedOut !== zeroAddress;
  const { data: oraclePrices, isLoading: pricesLoading } = useReadContracts({
    allowFailure: true,
    contracts: guarded
      ? ([feedIn, feedOut] as Address[]).map((a) => ({ address: a, abi: priceFeedConsumerAbi, functionName: "getPrice", chainId }) as const)
      : [],
    query: { enabled: guarded, refetchInterval: 60_000 },
  });
  const pIn = oraclePrices?.[0]?.status === "success" ? (oraclePrices[0].result as readonly [bigint, bigint])[0] : undefined;
  const pOut = oraclePrices?.[1]?.status === "success" ? (oraclePrices[1].result as readonly [bigint, bigint])[0] : undefined;
  const drift =
    reserves && pIn && pOut
      ? driftBps({ reserveIn: reserves[0], reserveOut: reserves[1], decimalsIn: tIn.decimals, decimalsOut: tOut.decimals, priceIn18: pIn, priceOut18: pOut })
      : undefined;
  const guard = classifyGuard(drift, guarded);
  const feedsSettled = !!feedAddrs && feedAddrs.every((f) => f.status === "success" || f.status === "failure");
  const healthLoading = reservesLoading || feedsLoading || (guarded && pricesLoading) || (!same && !!dex && !reserves) || (!same && !!dex && !feedsSettled);
  const hasPool = !!reserves && reserves[0] > 0n && reserves[1] > 0n;
  const health = poolHealth({ loading: healthLoading, hasPool, guarded, drift });
  // Past the 3% guard, only the direction that widens the gap reverts; block that one up front with an explanation.
  const guardBlocksDirection = health.level === "blocked" && drift !== undefined && widensGap(drift);
  const noFeedsOnChain = !CHAIN_META[chainId].hasVault;
  const prices = usePrices(chainId);
  const ethRef = usePrices(11155111); // Robinhood has no feeds; its gas token is ETH
  const nUsd = prices.nativeUsd ?? (CHAIN_META[chainId].nativeSymbol === "ETH" ? ethRef.nativeUsd : undefined);
  const nativeUsdNum = nUsd !== undefined ? Number(formatUnits(nUsd, 18)) : undefined;
  const depthUsd = reserves
    ? poolDepthUsd({
        reserveA: reserves[0], decimalsA: tIn.decimals, usdA: usdPriceOf(tIn, chainId, nativeUsdNum),
        reserveB: reserves[1], decimalsB: tOut.decimals, usdB: usdPriceOf(tOut, chainId, nativeUsdNum),
      })
    : undefined; // Robinhood testnet: no Chainlink feeds at all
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
          <PoolHealthBanner
            loading={healthLoading}
            hasPool={hasPool}
            guarded={guarded}
            drift={drift}
            same={same || !dex}
            pair={`${tIn.symbol} / ${tOut.symbol}`}
            noFeedsOnChain={noFeedsOnChain}
          />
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
                className={`${btnGhostCls} min-w-11`}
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
              <Row
                label={`Pool depth (${tIn.symbol} / ${tOut.symbol})`}
                value={reserves ? `${fmt(reserves[0], tIn.decimals, 4)} / ${fmt(reserves[1], tOut.decimals, 4)}${depthUsd !== undefined ? ` (≈ ${fmtUsd(depthUsd)})` : ""}` : "—"}
              />
              {!same && reserves && reserves[0] > 0n && reserves[1] > 0n && (
                <Row
                  label="Pool vs Chainlink price"
                  value={guard.kind === "unguarded" ? "not oracle-guarded" : `${guard.bps >= 0 ? "+" : ""}${(guard.bps / 100).toFixed(2)}%`}
                />
              )}
              <Row label="Price impact" value={amountIn && reserves ? `${(impact / 100).toFixed(2)}%` : "—"} />
              <Row label="Pool fee" value={baseFeePips !== undefined ? fmtFeePips(baseFeePips) + (isStablePool ? " (stable · flat)" : " (volatile)") : "—"} />
              <Row label="Your fee" value={feePips !== undefined ? fmtFeePips(feePips) : isStablePool && baseFeePips !== undefined ? fmtFeePips(baseFeePips) : "—"} />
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
            {!same && reserves && reserves[0] > 0n && reserves[1] > 0n && guard.kind === "unguarded" && (
              <p className="mt-2 text-xs text-slate" role="note" data-testid="unguarded-note">
                {noFeedsOnChain
                  ? "Chainlink publishes no testnet price feeds on this network, so swaps here are NOT oracle-guarded. The pool price is set only by its own reserves."
                  : "This pair includes ASC, which has no Chainlink feed, so this pool isn't oracle-guarded. The pool price is set only by its own reserves."}
              </p>
            )}
            {guard.kind === "blocked" && (
              <p className="mt-2 text-xs text-warn" role="alert" data-testid="guard-blocked">
                The pool is {(guard.bps / 100).toFixed(2)}% away from the Chainlink price (limit {GUARD_BPS / 100}%), so the price guard blocks this direction. Swap the other way, or wait for the pool to be rebalanced.
              </p>
            )}
            {guard.kind === "warn" && guard.harmful && (
              <p className="mt-2 text-xs text-warn" role="status" data-testid="guard-warn">
                The pool is {(guard.bps / 100).toFixed(2)}% away from the Chainlink price. Trades in this direction may be blocked by the {GUARD_BPS / 100}% guard.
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
            {address && balance === 0n && (
              <p className="mt-2 text-xs text-slate" data-testid="get-tokens-hint">
                No {tIn.symbol} in this wallet on {CHAIN_META[chainId].name} yet.{" "}
                {tIn.symbol === "ASC" ? (
                  <>Flip the pair to buy some with {CHAIN_META[chainId].wrappedNativeSymbol}, or <Link className="underline hover:text-aqua" href="/bridge">bridge ASC in</Link>.</>
                ) : (
                  <>
                    <Link className="underline hover:text-aqua" href={`/networks#chain-${chainId}`}>Get test tokens</Link> for this network.
                  </>
                )}
              </p>
            )}
            <div className="mt-4">
              <NeedsWallet>
                {guardBlocksDirection ? (
                  <>
                    <button className={btnCls} disabled data-testid="swap-guard-blocked">
                      Swap blocked by price guard
                    </button>
                    <p className="mt-2 text-xs text-danger" role="alert">
                      This pool is more than 3% away from Chainlink, so swaps in this direction revert until it is rebalanced. Swapping the other way moves it back toward the oracle.
                    </p>
                  </>
                ) : !check.ok && check.reason === "balance" ? (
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
