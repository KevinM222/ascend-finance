"use client";

import { useState } from "react";
import { erc20Abi, type Address } from "viem";
import { useAccount, useReadContract } from "wagmi";
import { CHAIN_META, type SupportedChainId } from "@/lib/chains";
import { etaLabel, receivedAmount, type FeeMode } from "@/lib/ccip";
import { fmt, parseAmount } from "@/lib/format";
import { Row, btnGhostCls, inputCls } from "@/components/ui";
import { usd, Pill } from "./Live";
import { useLaneQuote, useNetworkPulse, usePrices } from "./hooks";

/** Launch parameters from contracts/script/Deploy.s.sol and AscendDEX defaults. */
export const LAUNCH_PARAMS = {
  swapFeeBps: 30,
  oracleGuardBps: 300,
  tiers: [
    { minStake: 1_000, discountBps: 1_000 },
    { minStake: 10_000, discountBps: 2_500 },
    { minStake: 100_000, discountBps: 5_000 },
  ],
} as const;

/** Effective swap fee (bps, can be fractional) for a planned stake in whole ASC. */
export function feeForStake(stake: number): { feeBps: number; discountBps: number } {
  const tier = [...LAUNCH_PARAMS.tiers].reverse().find((t) => stake >= t.minStake);
  const discountBps = tier?.discountBps ?? 0;
  return { feeBps: LAUNCH_PARAMS.swapFeeBps - (LAUNCH_PARAMS.swapFeeBps * discountBps) / 10_000, discountBps };
}

export const pct = (bps: number) => `${Number((bps / 100).toFixed(3))}%`;

/** Reference USD prices (1e18) for the two launch tokens on this chain. */
function useRefTokens(chainId: SupportedChainId) {
  const m = CHAIN_META[chainId];
  const p = usePrices(chainId);
  return {
    tokens: [
      { symbol: "USDC", decimals: 6, usd: p.by.usdcUsd.usd },
      { symbol: m.wrappedNativeSymbol, decimals: 18, usd: p.nativeUsd },
    ],
    isLoading: p.isLoading,
  };
}

/** Swap preview: estimate at today's Chainlink price, minus the launch fee. */
export function SwapPreview({ chainId }: { chainId: SupportedChainId }) {
  const { tokens, isLoading } = useRefTokens(chainId);
  const [flip, setFlip] = useState(false);
  const [amount, setAmount] = useState("100");
  const tIn = tokens[flip ? 1 : 0];
  const tOut = tokens[flip ? 0 : 1];
  const amtIn = parseAmount(amount, tIn.decimals);
  let out: bigint | undefined;
  if (amtIn && tIn.usd && tOut.usd) {
    const gross = (amtIn * tIn.usd * 10n ** BigInt(tOut.decimals)) / (tOut.usd * 10n ** BigInt(tIn.decimals));
    out = gross - (gross * BigInt(LAUNCH_PARAMS.swapFeeBps)) / 10_000n;
  }
  return (
    <div data-testid="swap-preview">
      <label className="text-xs text-slate" htmlFor="pv-in">You pay</label>
      <div className="mt-1 flex items-center gap-2">
        <input id="pv-in" className={inputCls} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
        <span className="w-16 text-sm text-sage">{tIn.symbol}</span>
      </div>
      <div className="my-2 flex justify-center">
        <button className={btnGhostCls} aria-label="Flip" onClick={() => setFlip(!flip)}>⇅</button>
      </div>
      <label className="text-xs text-slate">You&apos;d receive (estimate at today&apos;s Chainlink price)</label>
      <div className="mt-1 flex items-center gap-2">
        <input className={inputCls} readOnly value={out !== undefined ? fmt(out, tOut.decimals, 6) : isLoading ? "…" : ""} placeholder="—" data-testid="swap-preview-out" />
        <span className="w-16 text-sm text-sage">{tOut.symbol}</span>
      </div>
      <div className="mt-3">
        <Row label={`${tokens[1].symbol} price (Chainlink)`} value={usd(tokens[1].usd)} />
        <Row label="Swap fee" value={`${pct(LAUNCH_PARAMS.swapFeeBps)} · ${pct(feeForStake(1e9).feeBps)} with max stake`} />
        <Row label="Price guard" value={`±${pct(LAUNCH_PARAMS.oracleGuardBps)} of Chainlink`} />
      </div>
    </div>
  );
}

/** Liquidity preview: the matching amount for a balanced deposit at today's reference price. */
export function LiquidityPreview({ chainId }: { chainId: SupportedChainId }) {
  const { tokens } = useRefTokens(chainId);
  const [amount, setAmount] = useState("100");
  const a = parseAmount(amount, 6);
  const [usdc, wn] = tokens;
  const other = a && usdc.usd && wn.usd ? (a * usdc.usd * 10n ** 12n) / wn.usd : undefined;
  return (
    <div data-testid="liquidity-preview">
      <label className="text-xs text-slate" htmlFor="pv-lp">Deposit USDC</label>
      <div className="mt-1 flex items-center gap-2">
        <input id="pv-lp" className={inputCls} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
        <span className="w-16 text-sm text-sage">USDC</span>
      </div>
      <div className="mt-3">
        <Row label={`Matching ${wn.symbol} at today's price`} value={other !== undefined ? `≈ ${fmt(other, 18, 6)} ${wn.symbol}` : "—"} />
        <Row label="Pools at launch" value={`USDC / ${wn.symbol}, ASC / ${wn.symbol}`} />
        <Row label="Removing liquidity" value="any time; no oracle, staking or admin dependency" />
      </div>
    </div>
  );
}

/** Stake preview: tier table and the fee a planned stake unlocks. */
export function StakePreview() {
  const [amount, setAmount] = useState("10000");
  const n = Number(amount) || 0;
  const { feeBps, discountBps } = feeForStake(n);
  return (
    <div data-testid="stake-preview">
      <label className="text-xs text-slate" htmlFor="pv-stake">ASC you plan to stake</label>
      <input id="pv-stake" className={`${inputCls} mt-1`} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
      <div className="mt-3">
        <Row label="Your swap fee" value={<span data-testid="stake-preview-fee">{pct(feeBps)}{discountBps ? ` (${discountBps / 100}% off)` : " (no discount yet)"}</span>} />
        {LAUNCH_PARAMS.tiers.map((t) => (
          <Row key={t.minStake} label={`≥ ${t.minStake.toLocaleString("en-US")} ASC staked`} value={`${t.discountBps / 100}% off → ${pct(feeForStake(t.minStake).feeBps)}`} />
        ))}
      </div>
      <p className="mt-2 text-[11px] text-slate">Stake must be 24h old to count. Unstake any time.</p>
    </div>
  );
}

/** Bridge preview: today's live CCIP fee for this lane, in the fee token the user picks. */
export function BridgePreview({ chainId }: { chainId: SupportedChainId }) {
  const { address } = useAccount();
  const src = CHAIN_META[chainId];
  const dst = CHAIN_META[src.remote];
  const [mode, setMode] = useState<FeeMode>("native");
  const [amount, setAmount] = useState("10");
  const amt = parseAmount(amount, 18);
  const q = useLaneQuote(chainId, mode, address);
  const prices = usePrices(chainId);
  const pulse = useNetworkPulse(chainId);
  const feeUsdPrice = mode === "link" ? prices.by.linkUsd.usd : prices.nativeUsd;
  const feeUsd = q.fee !== undefined && feeUsdPrice ? (q.fee * feeUsdPrice) / 10n ** 18n : undefined;
  const { data: linkBal } = useReadContract({
    address: src.link,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: [address as Address],
    chainId,
    query: { enabled: !!address && mode === "link" },
  });
  return (
    <div data-testid="bridge-preview">
      <div className="mb-3 flex items-center justify-between text-xs text-slate">
        <span>
          {src.name} → {dst.name}
        </span>
        {pulse.laneOpen === undefined ? <Pill tone="muted">checking lane…</Pill> : pulse.cursed ? <Pill tone="bad">lane paused</Pill> : pulse.laneOpen ? <Pill testId="lane-open">lane open</Pill> : <Pill tone="bad">lane unavailable</Pill>}
      </div>
      <label className="text-xs text-slate" htmlFor="pv-br">Amount</label>
      <div className="mt-1 flex items-center gap-2">
        <input id="pv-br" className={inputCls} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
        <span className="w-16 text-sm text-sage">ASC</span>
      </div>
      <div className="mt-3 flex items-center gap-2 text-xs text-slate" role="radiogroup" aria-label="Pay fee in">
        Pay fee in
        {(["native", "link"] as const).map((f) => (
          <button key={f} role="radio" aria-checked={mode === f} data-testid={`pv-fee-${f}`} className={`${btnGhostCls} ${mode === f ? "!border-cyan bg-cyan/15 !text-aqua" : ""}`} onClick={() => setMode(f)}>
            {f === "native" ? src.nativeSymbol : "LINK"}
          </button>
        ))}
      </div>
      <div className="mt-3">
        <Row
          label="CCIP fee (live quote)"
          value={<span data-testid="pv-fee">{q.isLoading ? "…" : q.fee !== undefined ? `${fmt(q.fee, 18, 6)} ${q.symbol}${feeUsd !== undefined ? ` (≈ ${usd(feeUsd)})` : ""}` : "unavailable"}</span>}
        />
        <Row label={`You'd receive on ${dst.short}`} value={amt ? `${fmt(receivedAmount(amt), 18, 6)} ASC` : "—"} />
        <Row label="Typical arrival" value={etaLabel(chainId)} />
        {mode === "link" && address && <Row label="Your LINK" value={linkBal !== undefined ? fmt(linkBal, 18, 4) : "—"} />}
      </div>
      <p className="mt-2 text-[11px] text-slate">
        Quoted now by the Chainlink router for the same kind of burn &amp; mint transfer. You pay this fee to Chainlink when you send; Ascend adds nothing and holds nothing.
      </p>
    </div>
  );
}

/** Vault preview: what you'd deposit and where it goes. */
export function VaultPreview({ chainId }: { chainId: SupportedChainId }) {
  const { address } = useAccount();
  const m = CHAIN_META[chainId];
  const { data: bal } = useReadContract({
    address: m.vaultAsset,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: [address as Address],
    chainId,
    query: { enabled: !!address },
  });
  return (
    <div data-testid="vault-preview">
      <Row label="Deposit asset" value={m.vaultAssetLabel} />
      <Row label="Your balance" value={address ? (bal !== undefined ? `${fmt(bal, 6, 2)} USDC` : "…") : "connect a wallet"} />
      <Row label="Supplied to" value={!m.hasVault ? "not offered on this network" : m.lendingIsMock ? "labelled mock market (testnet only)" : "Aave v3 Base Sepolia"} />
      <Row label="Withdraw" value="any time, up to the market's available liquidity" />
      {m.hasVault && m.lendingIsMock && (
        <p className="mt-2 text-xs text-warn">Aave v3 is wired only on Base Sepolia, so on {m.name} the vault uses a clearly labelled mock market that only exercises the flow.</p>
      )}
      {address && bal === 0n && (
        <p className="mt-2 text-xs text-slate">
          No {m.vaultAssetLabel} yet. Get some from {m.vaultAssetSource}
        </p>
      )}
    </div>
  );
}
