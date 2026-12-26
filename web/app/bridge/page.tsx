"use client";

import { useEffect, useRef, useState } from "react";
import {
  erc20Abi,
  formatUnits,
  isAddress,
  zeroAddress,
  type Address,
} from "viem";
import {
  useBalance,
  useAccount,
  useReadContract,
} from "wagmi";
import { ccipRouterAbi } from "@/lib/abis";
import { tokenPoolAbi } from "@/lib/tokenPoolAbi";
import { CHAIN_META, type SupportedChainId } from "@/lib/chains";
import { getAddresses } from "@/lib/contracts";
import {
  ESTIMATED_ARRIVAL,
  buildAscTransferMessage,
  etaLabel,
  receivedAmount,
  type FeeMode,
} from "@/lib/ccip";
import { humanizeError } from "@/lib/errors";
import { bridgeBlocker } from "@/lib/bridge";
import { fmt, parseAmount } from "@/lib/format";
import { Card, PageHeader, Row, btnCls, inputCls } from "@/components/ui";
import { useViewChain } from "@/components/ViewChain";
import { RequireDeployed, WrongNetwork } from "@/components/Deployed";
import { PulseCard } from "@/components/live/Live";
import { BridgePreview } from "@/components/live/Previews";
import { ApproveGate, NeedsWallet, TxStatus, useAppWrite } from "@/components/Tx";
import { BridgeTracker, trackTransfer } from "@/components/BridgeTracker";

export default function BridgePage() {
  const { chainId, wrongNetwork } = useViewChain();
  const { address } = useAccount();
  const src = CHAIN_META[chainId];
  const [dstSel, setDstSel] = useState<SupportedChainId | null>(null);
  const dst = CHAIN_META[dstSel !== null && src.lanes.includes(dstSel) ? dstSel : src.remote];
  const { asc, pool } = getAddresses(chainId);
  const [amount, setAmount] = useState("");
  const [to, setTo] = useState("");
  const [feeModeSel, setFeeMode] = useState<FeeMode>("native");
  const feeMode: FeeMode = src.link === zeroAddress ? "native" : feeModeSel; // no LINK on Linea / Robinhood testnets
  const value = parseAmount(amount, 18);
  const badRecipient = to !== "" && !isAddress(to);
  const receiver = (to && isAddress(to) ? to : address) as Address | undefined;
  const feeToken = feeMode === "link" ? src.link : zeroAddress;
  const feeSymbol = feeMode === "link" ? "LINK" : src.nativeSymbol;
  const message =
    asc && value && receiver
      ? buildAscTransferMessage(asc, value, receiver, feeToken)
      : undefined;

  const { data: bal } = useReadContract({
    address: asc,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: address ? [address] : undefined,
    chainId,
    query: { enabled: !!asc && !!address },
  });
  const { data: gas } = useBalance({
    address,
    chainId,
    query: { enabled: !!address },
  });
  const { data: linkBal } = useReadContract({
    address: src.link,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: address ? [address] : undefined,
    chainId,
    query: { enabled: !!address },
  });
  const { data: rateState } = useReadContract({
    address: pool,
    abi: tokenPoolAbi,
    functionName: "getCurrentRateLimiterState",
    args: [dst.ccipSelector, false],
    chainId,
    query: { enabled: !!pool },
  });
  const bucket = rateState?.[0];
  const {
    data: fee,
    error: feeError,
    isFetching: feeLoading,
  } = useReadContract({
    address: src.ccipRouter,
    abi: ccipRouterAbi,
    functionName: "getFee",
    args: message ? [dst.ccipSelector, message] : undefined,
    chainId,
    query: { enabled: !!message, refetchInterval: 30_000 },
  });
  const send = useAppWrite();

  const blocker = bridgeBlocker({
    amount: value,
    ascBalance: address ? bal : undefined,
    fee,
    feeMode,
    nativeBalance: gas?.value,
    linkBalance: linkBal,
    rateLimitTokens: bucket?.tokens,
    rateLimitEnabled: bucket?.isEnabled,
    badRecipient,
    nativeSymbol: src.nativeSymbol,
  });

  // Remember what was sent so the tracker can label it once the wallet returns the tx hash.
  const pendingSend = useRef<{ from: number; to: number; amount: string } | null>(null);
  useEffect(() => {
    if (send.data && pendingSend.current) {
      trackTransfer({ txHash: send.data, ...pendingSend.current, sentAt: Date.now() });
      pendingSend.current = null;
    }
  }, [send.data]);
  const doSend = () => {
    pendingSend.current = { from: chainId, to: dst.id, amount: value ? fmt(value, 18) : amount };
    send.writeContract({
      address: src.ccipRouter,
      abi: ccipRouterAbi,
      functionName: "ccipSend",
      args: [dst.ccipSelector, message!],
      ...(feeMode === "native" ? { value: fee! } : {}),
      chainId,
    });
  };

  const sendButton = (
    <button
      className={btnCls}
      data-testid="bridge-send"
      disabled={!message || !!blocker || send.isPending}
      onClick={doSend}
    >
      {send.isPending ? "Confirm in wallet…" : `Bridge to ${dst.short}`}
    </button>
  );

  return (
    <div className="mx-auto max-w-lg">
      <PageHeader
        title="Bridge ASC"
        subtitle="Move ASC between Ascend's nine testnets with Chainlink CCIP (burn on source, mint on destination, rate-limited token pools). You send directly to the Chainlink router; no Ascend contract holds your tokens."
      />
      {wrongNetwork ? (
        <WrongNetwork />
      ) : (
        <RequireDeployed
          chainId={chainId}
          need={["asc"]}
          feature="Bridge ASC"
          gate="bridge"
          action="Bridge"
          summary="Move ASC between Ascend's nine testnets with Chainlink CCIP, straight from your wallet."
          preview={<BridgePreview chainId={chainId} />}
          live={<><PulseCard chainId={chainId} /><PulseCard chainId={dst.id} /></>}
        >
          <Card>
            <Row label="From" value={src.name} />
            <div className="flex items-center justify-between gap-3 py-1 text-sm">
              <label htmlFor="bridge-dest" className="text-slate">To</label>
              <select
                id="bridge-dest"
                data-testid="bridge-dest"
                aria-label="Destination chain"
                className="min-h-11 rounded-xl border border-line bg-black/35 px-3 py-1.5 text-sm text-sage outline-none focus:border-cyan"
                value={dst.id}
                onChange={(e) => setDstSel(Number(e.target.value) as SupportedChainId)}
              >
                {src.lanes.map((id) => (
                  <option key={id} value={id}>{CHAIN_META[id].name}</option>
                ))}
              </select>
            </div>
            <Row
              label="Your ASC"
              value={address ? fmt(bal, 18) : "connect wallet"}
            />
            <label
              className="mt-3 block text-xs text-slate"
              htmlFor="bridge-amount"
            >
              Amount (ASC)
            </label>
            <div className="mt-1 flex gap-2">
              <input
                id="bridge-amount"
                data-testid="bridge-amount"
                className={inputCls}
                inputMode="decimal"
                placeholder="0.0"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
              {bal !== undefined && bal > 0n && (
                <button
                  className="rounded-xl border border-line px-3 text-xs text-sage hover:border-cyan"
                  onClick={() => setAmount(formatUnits(bal, 18))}
                >
                  Max
                </button>
              )}
            </div>
            <label
              className="mt-3 block text-xs text-slate"
              htmlFor="bridge-to"
            >
              Recipient on {dst.name} (optional)
            </label>
            <input
              id="bridge-to"
              className={`${inputCls} mt-1`}
              placeholder="Defaults to your own address"
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
            {badRecipient && (
              <p className="mt-1 text-xs text-danger">
                That isn&apos;t a valid address.
              </p>
            )}

            <fieldset className="mt-4">
              <legend className="text-xs text-slate">
                Pay the CCIP fee with
              </legend>
              <div className="mt-1 grid grid-cols-2 gap-2" role="radiogroup">
                {(src.link === zeroAddress ? (["native"] as const) : (["native", "link"] as const)).map((m) => (
                  <button
                    key={m}
                    role="radio"
                    aria-checked={feeMode === m}
                    data-testid={`fee-${m}`}
                    onClick={() => setFeeMode(m)}
                    className={`min-h-11 rounded-xl border px-3 py-2 text-sm transition ${feeMode === m ? "border-cyan bg-cyan/10 text-aqua" : "border-line text-slate hover:text-sage"}`}
                  >
                    {m === "native" ? `${src.nativeSymbol} (default)` : "LINK"}
                  </button>
                ))}
              </div>
            </fieldset>

            <div
              className="mt-4 rounded-xl border border-line bg-ink/60 p-3"
              data-testid="bridge-summary"
            >
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate">
                Before you confirm
              </p>
              <Row
                label="You send"
                value={value ? `${fmt(value, 18)} ASC` : "—"}
              />
              <Row
                label={`You'll receive on ${dst.short}`}
                value={value ? `${fmt(receivedAmount(value), 18)} ASC` : "—"}
              />
              <Row
                label="CCIP fee (paid by you)"
                value={
                  !message
                    ? "—"
                    : feeLoading && fee === undefined
                      ? "quoting…"
                      : fee !== undefined
                        ? `${fmt(fee, 18, 6)} ${feeSymbol}`
                        : "unavailable"
                }
              />
              <Row
                label={`Your ${feeSymbol}`}
                value={
                  feeMode === "link"
                    ? fmt(linkBal, 18, 4)
                    : gas
                      ? fmt(gas.value, 18, 6)
                      : "—"
                }
              />
              <Row label="Estimated arrival" value={etaLabel(chainId)} />
              {bucket?.isEnabled && (
                <Row
                  label="Bridge capacity right now"
                  value={`${fmt(bucket.tokens, 18, 0)} ASC`}
                />
              )}
              <p className="mt-2 text-[11px] text-slate">
                The fee is quoted live from the Chainlink router (getFee) and
                goes to Chainlink, not Ascend. ASC arrives 1:1 with no bridge
                cut. {ESTIMATED_ARRIVAL[chainId].note}
              </p>
            </div>
            {feeError && message && (
              <p className="mt-2 text-xs text-danger">
                Fee quote failed: {humanizeError(feeError)} The ASC lane may not
                be configured yet.
              </p>
            )}
            {blocker && value !== undefined && (
              <p
                className="mt-2 text-xs text-warn"
                data-testid="bridge-blocker"
              >
                {blocker}
              </p>
            )}

            <div className="mt-4">
              <NeedsWallet>
                {blocker ? (
                  // Don't ask for approvals while something else would still block the transfer.
                  sendButton
                ) : (
                  <ApproveGate
                    token={asc}
                    spender={src.ccipRouter}
                    amount={value}
                    chainId={chainId}
                    symbol="ASC"
                  >
                    {feeMode === "link" ? (
                      <ApproveGate
                        token={src.link}
                        spender={src.ccipRouter}
                        amount={fee}
                        chainId={chainId}
                        symbol="LINK for the fee"
                      >
                        {sendButton}
                      </ApproveGate>
                    ) : (
                      sendButton
                    )}
                  </ApproveGate>
                )}
                <TxStatus hash={send.data} error={send.error} chainId={chainId} ccip onRetry={send.reset} />
                {send.data && (
                  <p className="mt-1 text-xs text-slate">
                    Sent from {src.name}. Your ASC should arrive on {dst.name}{" "}
                    in {etaLabel(chainId)}. Live progress is under &ldquo;Your
                    transfers&rdquo; below.
                  </p>
                )}
              </NeedsWallet>
            </div>
          </Card>
        </RequireDeployed>
      )}
      <div className="mt-4">
        <BridgeTracker />
      </div>
    </div>
  );
}
