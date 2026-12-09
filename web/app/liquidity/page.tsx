"use client";

import { useMemo, useState } from "react";
import { useAccount, useReadContract } from "wagmi";
import { ascendDexAbi } from "@/lib/abis";
import { getAddresses } from "@/lib/contracts";
import { defaultSwapPair, tokensFor } from "@/lib/tokens";
import { applySlippage, deadlineFromNow, fmt, parseAmount, trimUnits } from "@/lib/format";
import { Card, PageHeader, Row, btnCls, inputCls } from "@/components/ui";
import { useViewChain } from "@/components/ViewChain";
import { RequireDeployed, WrongNetwork } from "@/components/Deployed";
import { PriceCard, PulseCard } from "@/components/live/Live";
import { LiquidityPreview } from "@/components/live/Previews";
import { ApproveGate, NeedsWallet, TxStatus, WrapNativeHint, useAppWrite } from "@/components/Tx";
import { TokenSelect } from "@/components/TokenSelect";

export default function LiquidityPage() {
  const { chainId, wrongNetwork } = useViewChain();
  const { address } = useAccount();
  const dex = getAddresses(chainId).dex;
  const tokens = useMemo(() => tokensFor(chainId), [chainId]);
  // Start on the pair that has a pool on this chain (same default as Swap); reset when the chain changes.
  const defaults = useMemo(() => defaultSwapPair(tokens, chainId), [tokens, chainId]);
  const [aIdx, setA] = useState(defaults.inIdx);
  const [bIdx, setB] = useState(defaults.outIdx);
  const [seenChain, setSeenChain] = useState(chainId);
  if (seenChain !== chainId) {
    setSeenChain(chainId);
    setA(defaults.inIdx);
    setB(defaults.outIdx);
  }
  const [amtA, setAmtA] = useState("");
  const [amtB, setAmtB] = useState("");
  const [sharesIn, setSharesIn] = useState("");
  const tA = tokens[aIdx] ?? tokens[0];
  const tB = tokens[bIdx] ?? tokens[1];
  const same = tA.address === tB.address;
  const a = parseAmount(amtA, tA.decimals);
  const b = parseAmount(amtB, tB.decimals);
  const enabled = !!dex && !same;

  const { data: reserves } = useReadContract({ address: dex, abi: ascendDexAbi, functionName: "getReserves", args: [tA.address, tB.address], chainId, query: { enabled } });
  const { data: id } = useReadContract({ address: dex, abi: ascendDexAbi, functionName: "poolId", args: [tA.address, tB.address], chainId, query: { enabled } });
  const { data: myShares } = useReadContract({
    address: dex,
    abi: ascendDexAbi,
    functionName: "sharesOf",
    args: id && address ? [id, address] : undefined,
    chainId,
    query: { enabled: enabled && !!id && !!address },
  });
  const { data: pool } = useReadContract({ address: dex, abi: ascendDexAbi, functionName: "pools", args: id ? [id] : undefined, chainId, query: { enabled: enabled && !!id } });
  const totalShares = pool?.[2];
  const shares = parseAmount(sharesIn, 0);
  const add = useAppWrite();
  const rem = useAppWrite();

  // Existing pool: fill the other side at the current ratio so the 1% min-amount check passes.
  const hasPool = !!reserves && reserves[0] > 0n && reserves[1] > 0n;
  const onA = (v: string) => {
    setAmtA(v);
    const x = parseAmount(v, tA.decimals);
    if (hasPool && x) setAmtB(trimUnits((x * reserves![1]) / reserves![0], tB.decimals));
  };
  const onB = (v: string) => {
    setAmtB(v);
    const y = parseAmount(v, tB.decimals);
    if (hasPool && y) setAmtA(trimUnits((y * reserves![0]) / reserves![1], tA.decimals));
  };

  // Expected withdrawal for the entered shares, with 0.5% slippage tolerance
  const outA = shares && totalShares && reserves ? (shares * reserves[0]) / totalShares : undefined;
  const outB = shares && totalShares && reserves ? (shares * reserves[1]) / totalShares : undefined;

  return (
    <div>
      <PageHeader title="Liquidity" subtitle="Provide tokens to a pool and receive pool shares. You can remove your liquidity at any time — removal never depends on oracles, staking or any admin." />
      {wrongNetwork ? (
        <WrongNetwork />
      ) : (
        <RequireDeployed
          chainId={chainId}
          need={["dex"]}
          feature="Add liquidity"
          gate="liquidity"
          action="Add liquidity"
          summary="Deposit two tokens into a pool and receive pool shares you can redeem at any time."
          preview={<LiquidityPreview chainId={chainId} />}
          live={<><PriceCard chainId={chainId} /><PulseCard chainId={chainId} /></>}
        >
          <div className="grid gap-4 md:grid-cols-2">
            <Card title="Add liquidity">
              <div className="flex gap-2">
                <input className={inputCls} inputMode="decimal" placeholder="0.0" aria-label={`Amount ${tA.symbol}`} value={amtA} onChange={(e) => onA(e.target.value)} />
                <TokenSelect label="Token A" tokens={tokens} value={aIdx} onChange={setA} />
              </div>
              <div className="mt-2 flex gap-2">
                <input className={inputCls} inputMode="decimal" placeholder="0.0" aria-label={`Amount ${tB.symbol}`} value={amtB} onChange={(e) => onB(e.target.value)} />
                <TokenSelect label="Token B" tokens={tokens} value={bIdx} onChange={setB} />
              </div>
              <div className="mt-3">
                <Row label={`Pool reserves ${tA.symbol} / ${tB.symbol}`} value={reserves ? `${fmt(reserves[0], tA.decimals)} / ${fmt(reserves[1], tB.decimals)}` : "—"} />
                <Row label="Your pool shares" value={myShares !== undefined ? myShares.toString() : "—"} />
              </div>
              {same && <p className="text-xs text-warn">Choose two different tokens.</p>}
              <div className="mt-3 space-y-2">
                <NeedsWallet>
                  <ApproveGate token={tA.address} spender={dex} amount={a} chainId={chainId} symbol={tA.symbol}>
                    <ApproveGate token={tB.address} spender={dex} amount={b} chainId={chainId} symbol={tB.symbol}>
                      <button
                        className={btnCls}
                        disabled={!a || !b || same || add.isPending}
                        onClick={() =>
                          add.writeContract({
                            address: dex!,
                            abi: ascendDexAbi,
                            functionName: "addLiquidity",
                            args: [tA.address, tB.address, a!, b!, applySlippage(a!, 100), applySlippage(b!, 100), address!, deadlineFromNow(20)],
                            chainId,
                          })
                        }
                      >
                        {add.isPending ? "Confirm in wallet…" : "Add liquidity"}
                      </button>
                    </ApproveGate>
                  </ApproveGate>
                  <p className="text-[11px] text-slate">
                    {hasPool
                      ? "Amounts are matched to the pool's current ratio automatically; any excess of one token stays in your wallet."
                      : "No pool yet for this pair: your amounts set the starting price."}
                  </p>
                  <WrapNativeHint chainId={chainId} token={tA.address} needed={a} />
                  <WrapNativeHint chainId={chainId} token={tB.address} needed={b} />
                  <TxStatus hash={add.data} error={add.error} chainId={chainId} onRetry={add.reset} />
                </NeedsWallet>
              </div>
            </Card>
            <div id="remove" className="scroll-mt-24">
            <Card title="Remove liquidity">
              <input className={inputCls} inputMode="numeric" placeholder="shares" value={sharesIn} onChange={(e) => setSharesIn(e.target.value)} />
              <button className="mt-1 inline-flex min-h-11 items-center px-1 text-xs text-cyan underline" onClick={() => setSharesIn(myShares?.toString() ?? "")}>
                Use max
              </button>
              <div className="mt-3">
                <Row label={`You receive ~${tA.symbol}`} value={fmt(outA, tA.decimals)} />
                <Row label={`You receive ~${tB.symbol}`} value={fmt(outB, tB.decimals)} />
              </div>
              <div className="mt-3">
                <NeedsWallet>
                  <button
                    className={btnCls}
                    disabled={!shares || !outA || !outB || rem.isPending}
                    onClick={() =>
                      rem.writeContract({
                        address: dex!,
                        abi: ascendDexAbi,
                        functionName: "removeLiquidity",
                        args: [tA.address, tB.address, shares!, applySlippage(outA!, 50), applySlippage(outB!, 50), address!, deadlineFromNow(20)],
                        chainId,
                      })
                    }
                  >
                    {rem.isPending ? "Confirm in wallet…" : "Remove liquidity"}
                  </button>
                  <TxStatus hash={rem.data} error={rem.error} chainId={chainId} onRetry={rem.reset} />
                </NeedsWallet>
              </div>
            </Card>
            </div>
          </div>
        </RequireDeployed>
      )}
    </div>
  );
}
