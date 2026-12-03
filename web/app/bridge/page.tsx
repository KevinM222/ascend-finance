"use client";

import { useState } from "react";
import { erc20Abi, isAddress, type Address } from "viem";
import { useBalance, useConnection, useReadContract, useWriteContract } from "wagmi";
import { ccipRouterAbi } from "@/lib/abis";
import { CHAIN_META } from "@/lib/chains";
import { getAddresses } from "@/lib/contracts";
import { buildAscTransferMessage } from "@/lib/ccip";
import { fmt, parseAmount } from "@/lib/format";
import { Card, Notice, PageHeader, Row, btnCls, inputCls } from "@/components/ui";
import { useViewChain } from "@/components/ViewChain";
import { RequireDeployed, WrongNetwork } from "@/components/Deployed";
import { ApproveGate, NeedsWallet, TxStatus } from "@/components/Tx";

export default function BridgePage() {
  const { chainId, wrongNetwork } = useViewChain();
  const { address } = useConnection();
  const src = CHAIN_META[chainId];
  const dst = CHAIN_META[src.remote];
  const asc = getAddresses(chainId).asc;
  const [amount, setAmount] = useState("");
  const [to, setTo] = useState("");
  const value = parseAmount(amount, 18);
  const receiver = (to && isAddress(to) ? to : address) as Address | undefined;
  const message = asc && value && receiver ? buildAscTransferMessage(asc, value, receiver) : undefined;

  const { data: bal } = useReadContract({ address: asc, abi: erc20Abi, functionName: "balanceOf", args: address ? [address] : undefined, chainId, query: { enabled: !!asc && !!address } });
  const { data: gas } = useBalance({ address, chainId, query: { enabled: !!address } });
  const { data: fee, error: feeError } = useReadContract({
    address: src.ccipRouter,
    abi: ccipRouterAbi,
    functionName: "getFee",
    args: message ? [dst.ccipSelector, message] : undefined,
    chainId,
    query: { enabled: !!message },
  });
  const send = useWriteContract();

  return (
    <div className="mx-auto max-w-lg">
      <PageHeader title="Bridge ASC" subtitle="Move ASC between Base Sepolia and Polygon Amoy with Chainlink CCIP (burn on source, mint on destination, rate-limited token pools). You send directly to the Chainlink router — no Ascend contract holds your tokens." />
      {wrongNetwork ? (
        <WrongNetwork />
      ) : (
        <RequireDeployed chainId={chainId} need={["asc"]}>
          <Card>
            <Row label="From" value={src.name} />
            <Row label="To" value={dst.name} />
            <Row label="Your ASC" value={fmt(bal, 18)} />
            <input className={`${inputCls} mt-3`} inputMode="decimal" placeholder="ASC amount" value={amount} onChange={(e) => setAmount(e.target.value)} />
            <input className={`${inputCls} mt-2`} placeholder="Recipient on destination (default: you)" value={to} onChange={(e) => setTo(e.target.value)} />
            {to && !isAddress(to) && <p className="mt-1 text-xs text-danger">Invalid address.</p>}
            <div className="mt-3">
              <Row label={`CCIP fee (paid in ${src.nativeSymbol})`} value={fee !== undefined ? fmt(fee, 18, 6) : "—"} />
              <Row label={`Your ${src.nativeSymbol}`} value={gas ? fmt(gas.value, 18, 6) : "—"} />
            </div>
            {feeError && message && <p className="mt-2 text-xs text-danger">Fee quote failed — the ASC lane may not be configured yet or the amount exceeds the rate limit.</p>}
            <div className="mt-4">
              <NeedsWallet>
                <ApproveGate token={asc} spender={src.ccipRouter} amount={value} chainId={chainId} symbol="ASC">
                  <button
                    className={btnCls}
                    disabled={!message || fee === undefined || send.isPending || (to !== "" && !isAddress(to))}
                    onClick={() =>
                      send.writeContract({ address: src.ccipRouter, abi: ccipRouterAbi, functionName: "ccipSend", args: [dst.ccipSelector, message!], value: fee!, chainId })
                    }
                  >
                    {send.isPending ? "Confirm in wallet…" : `Bridge to ${dst.short}`}
                  </button>
                </ApproveGate>
                <TxStatus hash={send.data} chainId={chainId} ccip />
              </NeedsWallet>
            </div>
            <div className="mt-4">
              <Notice>Delivery typically takes several minutes on testnets. Transfers are subject to per-lane rate limits.</Notice>
            </div>
          </Card>
        </RequireDeployed>
      )}
    </div>
  );
}
