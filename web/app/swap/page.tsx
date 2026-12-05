"use client";

import { useMemo, useState } from "react";
import { useAccount, useReadContract, useWriteContract } from "wagmi";
import { ascendDexAbi } from "@/lib/abis";
import { getAddresses } from "@/lib/contracts";
import { defaultSwapPair, tokensFor } from "@/lib/tokens";
import { applySlippage, deadlineFromNow, fmt, parseAmount } from "@/lib/format";
import { Card, PageHeader, Row, btnCls, btnGhostCls, inputCls } from "@/components/ui";
import { useViewChain } from "@/components/ViewChain";
import { RequireDeployed, WrongNetwork } from "@/components/Deployed";
import { PriceCard, PulseCard } from "@/components/live/Live";
import { SwapPreview } from "@/components/live/Previews";
import { ApproveGate, NeedsWallet, TxStatus } from "@/components/Tx";
import { TokenSelect } from "@/components/TokenSelect";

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
  const tIn = tokens[inIdx] ?? tokens[0];
  const tOut = tokens[outIdx] ?? tokens[1];
  const amountIn = parseAmount(amount, tIn.decimals);
  const same = tIn.address === tOut.address;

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
  const { writeContract, data: hash, isPending, error } = useWriteContract();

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
            <label className="text-xs text-slate">You pay</label>
            <div className="mt-1 flex gap-2">
              <input className={inputCls} inputMode="decimal" placeholder="0.0" value={amount} onChange={(e) => setAmount(e.target.value)} />
              <TokenSelect label="Token in" tokens={tokens} value={inIdx} onChange={setIn} />
            </div>
            <div className="my-3 flex justify-center">
              <button className={btnGhostCls} aria-label="Flip" onClick={() => { setIn(outIdx); setOut(inIdx); }}>
                ⇅
              </button>
            </div>
            <label className="text-xs text-slate">You receive (estimate)</label>
            <div className="mt-1 flex gap-2">
              <input className={inputCls} readOnly value={quoteOut !== undefined ? fmt(quoteOut, tOut.decimals, 6) : ""} placeholder="—" />
              <TokenSelect label="Token out" tokens={tokens} value={outIdx} onChange={setOut} />
            </div>
            <div className="mt-4">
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
            {quoteError && amountIn && <p className="mt-2 text-xs text-danger">No quote: pool may be empty or missing.</p>}
            {same && <p className="mt-2 text-xs text-warn">Choose two different tokens.</p>}
            <div className="mt-4">
              <NeedsWallet>
                <ApproveGate token={tIn.address} spender={dex} amount={amountIn} chainId={chainId} symbol={tIn.symbol}>
                  <button
                    className={btnCls}
                    disabled={!amountIn || minOut === undefined || isPending || same}
                    onClick={() =>
                      writeContract({
                        address: dex!,
                        abi: ascendDexAbi,
                        functionName: "swapExactIn",
                        args: [tIn.address, tOut.address, amountIn!, minOut!, address!, deadlineFromNow(20)],
                        chainId,
                      })
                    }
                  >
                    {isPending ? "Confirm in wallet…" : "Swap"}
                  </button>
                </ApproveGate>
                <TxStatus hash={hash} error={error} chainId={chainId} />
              </NeedsWallet>
            </div>
          </Card>
        </RequireDeployed>
      )}
    </div>
  );
}
