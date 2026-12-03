"use client";

import { useEffect, type ReactNode } from "react";
import { erc20Abi, maxUint256, type Address, type Hash } from "viem";
import { useConnection, useReadContract, useWaitForTransactionReceipt, useWriteContract } from "wagmi";
import { CHAIN_META, type SupportedChainId } from "@/lib/chains";
import { btnCls } from "./ui";

export function TxStatus({ hash, chainId, ccip }: { hash?: Hash; chainId: SupportedChainId; ccip?: boolean }) {
  const { isLoading, isSuccess, isError } = useWaitForTransactionReceipt({ hash, chainId, query: { enabled: !!hash } });
  if (!hash) return null;
  const m = CHAIN_META[chainId];
  return (
    <p className="mt-2 text-xs text-slate">
      {isLoading && "Waiting for confirmation… "}
      {isSuccess && <span className="text-mint">Confirmed. </span>}
      {isError && <span className="text-danger">Failed. </span>}
      <a className="underline hover:text-aqua" href={`${m.explorer}/tx/${hash}`} target="_blank" rel="noreferrer">
        View on explorer
      </a>
      {ccip && (
        <>
          {" · "}
          <a className="underline hover:text-aqua" href={`${m.ccipExplorer}/tx/${hash}`} target="_blank" rel="noreferrer">
            Track on CCIP Explorer
          </a>
        </>
      )}
    </p>
  );
}

/**
 * Renders an "Approve" step when `spender` lacks allowance for `amount`, otherwise `children`.
 * Approves the exact amount by default (safer than unlimited).
 */
export function ApproveGate({
  token,
  spender,
  amount,
  chainId,
  symbol,
  children,
}: {
  token?: Address;
  spender?: Address;
  amount?: bigint;
  chainId: SupportedChainId;
  symbol: string;
  children: ReactNode;
}) {
  const { address } = useConnection();
  const enabled = !!token && !!spender && !!address;
  const { data: allowance, refetch } = useReadContract({
    address: token,
    abi: erc20Abi,
    functionName: "allowance",
    args: address && spender ? [address, spender] : undefined,
    chainId,
    query: { enabled },
  });
  const { writeContract, data: hash, isPending } = useWriteContract();
  const { isSuccess } = useWaitForTransactionReceipt({ hash, chainId, query: { enabled: !!hash } });
  useEffect(() => {
    if (isSuccess) void refetch();
  }, [isSuccess, refetch]);

  if (!enabled || amount === undefined || amount === 0n || (allowance ?? 0n) >= amount) return <>{children}</>;
  return (
    <div>
      <button
        className={btnCls}
        disabled={isPending}
        onClick={() => writeContract({ address: token!, abi: erc20Abi, functionName: "approve", args: [spender!, amount], chainId })}
      >
        {isPending ? "Confirm in wallet…" : `Approve ${symbol}`}
      </button>
      <TxStatus hash={hash} chainId={chainId} />
      <p className="mt-1 text-[11px] text-slate">Exact-amount approval ({amount === maxUint256 ? "unlimited" : "this transaction only"}).</p>
    </div>
  );
}

export function NeedsWallet({ children }: { children: ReactNode }) {
  const { isConnected } = useConnection();
  if (!isConnected) return <p className="text-sm text-slate">Connect a wallet to continue.</p>;
  return <>{children}</>;
}
