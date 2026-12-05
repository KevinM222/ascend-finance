"use client";

import { useEffect, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { erc20Abi, maxUint256, type Address, type Hash } from "viem";
import { useAccount, useReadContract, useWaitForTransactionReceipt, useWriteContract } from "wagmi";
import { CHAIN_META, type SupportedChainId } from "@/lib/chains";
import { humanizeError } from "@/lib/errors";
import { btnCls } from "./ui";

export function TxStatus({ hash, chainId, ccip, error }: { hash?: Hash; chainId: SupportedChainId; ccip?: boolean; error?: unknown }) {
  const { isLoading, isSuccess, isError } = useWaitForTransactionReceipt({ hash, chainId, query: { enabled: !!hash } });
  const qc = useQueryClient();
  // Refresh every on-chain read (balances, stakes, reserves, allowances) once a tx is mined.
  useEffect(() => {
    if (isSuccess) void qc.invalidateQueries();
  }, [isSuccess, qc]);
  if (!hash) return error ? <p className="mt-2 text-xs text-danger" role="alert">{humanizeError(error)}</p> : null;
  const m = CHAIN_META[chainId];
  const step = isSuccess ? 2 : isError ? -1 : 1;
  return (
    <div className="mt-2 text-xs text-slate" role="status" aria-live="polite" data-testid="tx-status">
      <ol className="mb-1 flex items-center gap-2">
        {["Signed", "Submitted", "Confirmed"].map((label, i) => (
          <li key={label} className={`flex items-center gap-1 ${step === -1 && i === 2 ? "text-danger" : i <= step ? "text-mint" : "text-slate"}`}>
            <span aria-hidden>{step === -1 && i === 2 ? "✕" : i <= step ? "●" : "○"}</span>
            {step === -1 && i === 2 ? "Failed" : label}
          </li>
        ))}
      </ol>
      {isLoading && "Waiting for the block… "}
      {isSuccess && <span className="text-mint">Confirmed on {m.name}. </span>}
      {isError && <span className="text-danger">Transaction failed or reverted. Check the explorer for details. </span>}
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
    </div>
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
  const { address } = useAccount();
  const enabled = !!token && !!spender && !!address;
  const { data: allowance, isLoading, refetch } = useReadContract({
    address: token,
    abi: erc20Abi,
    functionName: "allowance",
    args: address && spender ? [address, spender] : undefined,
    chainId,
    query: { enabled },
  });
  const { writeContract, data: hash, isPending, error } = useWriteContract();
  const { isSuccess } = useWaitForTransactionReceipt({ hash, chainId, query: { enabled: !!hash } });
  useEffect(() => {
    if (isSuccess) void refetch();
  }, [isSuccess, refetch]);

  // Unknown allowance must not look like "needs approval": a false Approve button can flash (or trap
  // clicks) while the read is in flight, especially after a successful approve refetch or a remount
  // when the user switches fee mode.
  if (!enabled || amount === undefined || amount === 0n || (allowance ?? 0n) >= amount) return <>{children}</>;
  if (allowance === undefined && isLoading) {
    return (
      <button className={btnCls} disabled>
        Checking allowance…
      </button>
    );
  }
  return (
    <div>
      <button
        className={btnCls}
        disabled={isPending}
        onClick={() => writeContract({ address: token!, abi: erc20Abi, functionName: "approve", args: [spender!, amount], chainId })}
      >
        {isPending ? "Confirm in wallet…" : `Approve ${symbol}`}
      </button>
      {error && <p className="mt-2 text-xs text-danger">{humanizeError(error)}</p>}
      <TxStatus hash={hash} chainId={chainId} />
      <p className="mt-1 text-[11px] text-slate">Exact-amount approval ({amount === maxUint256 ? "unlimited" : "this transaction only"}).</p>
    </div>
  );
}

export function NeedsWallet({ children }: { children: ReactNode }) {
  const { isConnected } = useAccount();
  if (!isConnected)
    return (
      <p className="rounded-xl border border-dashed border-line px-3 py-3 text-center text-sm text-slate">
        Connect a wallet (top right) to continue. Any EVM wallet works on Base Sepolia and Polygon Amoy.
      </p>
    );
  return <>{children}</>;
}
