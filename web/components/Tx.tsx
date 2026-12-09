"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { erc20Abi, maxUint256, type Address, type Hash } from "viem";
import { useAccount, useBalance, useBlock, useBlockNumber, useReadContract, useWaitForTransactionReceipt, useWriteContract } from "wagmi";
import { CHAIN_META, type SupportedChainId } from "@/lib/chains";
import { humanizeError } from "@/lib/errors";
import { fmt } from "@/lib/format";
import { ACTIVITY_FUNCTIONS, recordActivity } from "@/lib/activity";
import { AMOY_CHAIN_ID, DROPPED_TX_MESSAGE, amoyFeeParams, isDroppedTx, wrapAmount } from "@/lib/tx";
import { btnCls, btnGhostCls } from "./ui";

const wrappedNativeAbi = [
  { type: "function" as const, name: "deposit", stateMutability: "payable" as const, inputs: [], outputs: [] },
];

/** useWriteContract that attaches EIP-1559 floors on Polygon Amoy (wagmi config does not set fees). */
export function useAppWrite() {
  const { data: block } = useBlock({ chainId: AMOY_CHAIN_ID, query: { refetchInterval: 15_000 } });
  const write = useWriteContract();
  const { address: account } = useAccount();
  const fees = useMemo(() => amoyFeeParams(block?.baseFeePerGas ?? undefined), [block?.baseFeePerGas]);
  const writeContract = useCallback(
    (args: { chainId?: number; functionName?: string } & Record<string, unknown>, options?: { onSuccess?: (...a: unknown[]) => void }) => {
      // Remember swaps / bridge sends (hash only, in this browser) so the "Get started" checklist can verify them on-chain.
      const kind = args.functionName ? ACTIVITY_FUNCTIONS[args.functionName] : undefined;
      const opts = {
        ...options,
        onSuccess: (hash: unknown, ...rest: unknown[]) => {
          if (kind && account && typeof hash === "string" && args.chainId) {
            recordActivity({ kind, address: account, chainId: args.chainId as never, hash: hash as never, ts: Date.now() });
          }
          options?.onSuccess?.(hash, ...rest);
        },
      };
      if (args.chainId === AMOY_CHAIN_ID) {
        return write.writeContract({ ...args, ...fees } as never, opts as never);
      }
      return write.writeContract(args as never, opts as never);
    },
    [write, fees, account],
  ) as typeof write.writeContract;
  return { ...write, writeContract };
}

export function TxStatus({
  hash,
  chainId,
  ccip,
  error,
  onRetry,
}: {
  hash?: Hash;
  chainId: SupportedChainId;
  ccip?: boolean;
  error?: unknown;
  onRetry?: () => void;
}) {
  const { isLoading, isSuccess, isError } = useWaitForTransactionReceipt({ hash, chainId, query: { enabled: !!hash } });
  const { data: nowBlock } = useBlockNumber({
    chainId,
    query: { enabled: !!hash && !isSuccess && !isError, refetchInterval: 4_000 },
  });
  const nowBlockRef = useRef(nowBlock);
  useEffect(() => {
    nowBlockRef.current = nowBlock;
  }, [nowBlock]);
  const [droppedHash, setDroppedHash] = useState<Hash | null>(null);
  useEffect(() => {
    if (!hash || isSuccess || isError) return;
    const startedAtMs = Date.now();
    let startBlock = nowBlockRef.current;
    const id = setInterval(() => {
      if (startBlock === undefined && nowBlockRef.current !== undefined) startBlock = nowBlockRef.current;
      if (isDroppedTx({ mined: false, startedAtMs, nowMs: Date.now(), startBlock, nowBlock: nowBlockRef.current })) {
        setDroppedHash(hash);
      }
    }, 2_000);
    return () => clearInterval(id);
  }, [hash, isSuccess, isError]);

  const qc = useQueryClient();
  useEffect(() => {
    if (isSuccess) void qc.invalidateQueries();
  }, [isSuccess, qc]);

  const dropped = !!hash && !isSuccess && !isError && droppedHash === hash;

  if (!hash) return error ? <p className="mt-2 text-xs text-danger" role="alert">{humanizeError(error)}</p> : null;
  const m = CHAIN_META[chainId];
  const step = isSuccess ? 2 : isError || dropped ? -1 : 1;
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
      {isLoading && !dropped && "Waiting for the block… "}
      {isSuccess && <span className="text-mint">Confirmed on {m.name}. </span>}
      {isError && <span className="text-danger">Transaction failed or reverted. Check the explorer for details. </span>}
      {dropped && (
        <p className="text-danger" role="alert" data-testid="tx-dropped">
          {DROPPED_TX_MESSAGE}{" "}
          {onRetry && (
            <button type="button" className={`${btnGhostCls} ml-1 px-2 py-1 text-xs`} onClick={onRetry}>
              Retry
            </button>
          )}
        </p>
      )}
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
  const { writeContract, data: hash, isPending, error, reset } = useAppWrite();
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
      <TxStatus hash={hash} chainId={chainId} onRetry={reset} />
      <p className="mt-1 text-[11px] text-slate">Exact-amount approval ({amount === maxUint256 ? "unlimited" : "this transaction only"}).</p>
    </div>
  );
}

export function NeedsWallet({ children }: { children: ReactNode }) {
  const { isConnected } = useAccount();
  if (!isConnected)
    return (
      <p className="rounded-xl border border-dashed border-line px-3 py-3 text-center text-sm text-slate">
        Connect a wallet (top right) to continue. Any EVM wallet works on Ascend&apos;s seven supported testnets.
      </p>
    );
  return <>{children}</>;
}

/** On Amoy, if the user needs more WPOL than they hold but has POL, offer to wrap it. */
export function WrapNativeHint({
  chainId,
  token,
  needed,
}: {
  chainId: SupportedChainId;
  token?: Address;
  needed?: bigint;
}) {
  const m = CHAIN_META[chainId];
  const { address } = useAccount();
  const isWrap = chainId === AMOY_CHAIN_ID && !!token && token.toLowerCase() === m.wrappedNative.toLowerCase();
  const { data: native } = useBalance({ address, chainId, query: { enabled: isWrap && !!address } });
  const { data: wrapped } = useReadContract({
    address: m.wrappedNative,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: address ? [address] : undefined,
    chainId,
    query: { enabled: isWrap && !!address },
  });
  const amount = wrapAmount(needed, wrapped, native?.value);
  const wr = useAppWrite();
  if (!isWrap || amount === undefined) return null;
  return (
    <div className="mt-2 rounded-xl border border-line bg-ink/40 px-3 py-2 text-xs text-sage" data-testid="wrap-hint">
      <p>
        You need {fmt(needed, 18, 6)} {m.wrappedNativeSymbol} but have {fmt(wrapped, 18, 6)}. You have{" "}
        {fmt(native?.value, 18, 6)} {m.nativeSymbol} — wrap it first, then approve.
      </p>
      <button
        type="button"
        className={`${btnGhostCls} mt-2`}
        disabled={wr.isPending}
        onClick={() =>
          wr.writeContract({
            address: m.wrappedNative,
            abi: wrappedNativeAbi,
            functionName: "deposit",
            args: [],
            value: amount,
            chainId,
          })
        }
      >
        {wr.isPending ? "Confirm in wallet…" : `Wrap ${fmt(amount, 18, 6)} ${m.nativeSymbol} to ${m.wrappedNativeSymbol}`}
      </button>
      <TxStatus hash={wr.data} error={wr.error} chainId={chainId} onRetry={wr.reset} />
    </div>
  );
}
