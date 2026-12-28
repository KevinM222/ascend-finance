import { formatUnits, parseUnits } from "viem";

export const BPS = 10_000n;
export const FEE_DENOM = 1_000_000n;

/** Safe user-input parsing: returns undefined for empty / malformed / negative input. */
export function parseAmount(input: string, decimals: number): bigint | undefined {
  const s = input.trim();
  if (!/^\d*\.?\d*$/.test(s) || s === "" || s === ".") return undefined;
  const [, frac = ""] = s.split(".");
  if (frac.length > decimals) return undefined;
  try {
    return parseUnits(s, decimals);
  } catch {
    return undefined;
  }
}

export function fmt(value: bigint | undefined, decimals: number, maxFrac = 4): string {
  if (value === undefined) return "—";
  const s = formatUnits(value, decimals);
  const [i, f = ""] = s.split(".");
  const trimmed = f.slice(0, maxFrac).replace(/0+$/, "");
  const int = i.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return trimmed ? `${int}.${trimmed}` : int;
}

/** Minimum acceptable output after slippage tolerance (in bps). */
export function applySlippage(amountOut: bigint, slippageBps: number): bigint {
  if (slippageBps < 0 || slippageBps > 5_000) throw new Error("slippage out of range");
  return (amountOut * (BPS - BigInt(slippageBps))) / BPS;
}

/** Unix-seconds deadline `minutes` from now. */
export function deadlineFromNow(minutes: number, nowMs: number = Date.now()): bigint {
  return BigInt(Math.floor(nowMs / 1000) + minutes * 60);
}

/** Mirror of AscendDEX.getAmountOut (x*y=k with fee in pips, 1e6 = 100%). */
export function getAmountOut(amountIn: bigint, reserveIn: bigint, reserveOut: bigint, feePips: bigint): bigint {
  if (amountIn <= 0n || reserveIn <= 0n || reserveOut <= 0n || feePips >= FEE_DENOM) return 0n;
  const inWithFee = amountIn * (FEE_DENOM - feePips);
  return (inWithFee * reserveOut) / (reserveIn * FEE_DENOM + inWithFee);
}

/** Format a fee in pips (1e6 = 100%, 3000 = 0.30%, 80 = 0.008%). */
export function fmtFeePips(feePips: bigint | number | undefined): string {
  if (feePips === undefined) return "—";
  const pct = Number(feePips) / 10_000;
  if (pct === 0) return "0%";
  const s = pct < 0.01 ? pct.toFixed(4) : pct.toFixed(3);
  const trimmed = s.replace(/0+$/, "").replace(/\.$/, "");
  const [, frac = ""] = trimmed.split(".");
  return frac.length < 2 ? pct.toFixed(2) + "%" : trimmed + "%";
}

export function shortAddr(a?: string): string {
  return a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "";
}

/** Decimal string for an input field (no thousands separators), trimmed to `maxFrac` digits. */
export function trimUnits(value: bigint, decimals: number, maxFrac = 6): string {
  const [i, f = ""] = formatUnits(value, decimals).split(".");
  const t = f.slice(0, maxFrac).replace(/0+$/, "");
  return t ? `${i}.${t}` : i;
}
