import { describe, expect, it } from "vitest";
import {
  AMOY_FALLBACK_MAX_FEE_WEI,
  AMOY_MIN_PRIORITY_WEI,
  DROPPED_AFTER_BLOCKS,
  DROPPED_AFTER_MS,
  amoyFeeParams,
  isDroppedTx,
  wrapAmount,
} from "../lib/tx";

describe("isDroppedTx (hash submitted but never mined)", () => {
  const start = 1_000_000;
  it("waits until about 90s or about 30 blocks, then flags the hash as dropped", () => {
    expect(isDroppedTx({ mined: false, startedAtMs: start, nowMs: start + DROPPED_AFTER_MS - 1, startBlock: 10n, nowBlock: 39n })).toBe(false);
    expect(isDroppedTx({ mined: false, startedAtMs: start, nowMs: start + DROPPED_AFTER_MS, startBlock: 10n, nowBlock: 10n })).toBe(true);
    expect(isDroppedTx({ mined: false, startedAtMs: start, nowMs: start + 1_000, startBlock: 10n, nowBlock: 10n + DROPPED_AFTER_BLOCKS })).toBe(true);
  });
  it("does not flag a mined tx", () => {
    expect(isDroppedTx({ mined: true, startedAtMs: start, nowMs: start + DROPPED_AFTER_MS * 2, startBlock: 1n, nowBlock: 1n + DROPPED_AFTER_BLOCKS * 2n })).toBe(false);
  });
});

describe("amoyFeeParams", () => {
  it("uses a 30 gwei tip and 2× base fee plus the tip", () => {
    const base = 177n * 10n ** 9n;
    expect(amoyFeeParams(base)).toEqual({
      maxPriorityFeePerGas: AMOY_MIN_PRIORITY_WEI,
      maxFeePerGas: base * 2n + AMOY_MIN_PRIORITY_WEI,
    });
  });
  it("falls back to 400 gwei max fee when the base fee is unknown", () => {
    expect(amoyFeeParams(undefined).maxFeePerGas).toBe(AMOY_FALLBACK_MAX_FEE_WEI);
    expect(amoyFeeParams(0n).maxFeePerGas).toBe(AMOY_FALLBACK_MAX_FEE_WEI);
  });
});

describe("wrapAmount", () => {
  const eth = 10n ** 18n;
  it("returns the WPOL shortfall when the user has enough POL", () => {
    expect(wrapAmount(20n * eth, 0n, 50n * eth)).toBe(20n * eth);
  });
  it("wraps whatever POL they have if it is less than the gap", () => {
    expect(wrapAmount(20n * eth, 0n, 5n * eth)).toBe(5n * eth);
  });
  it("is silent when WPOL already covers the amount, or they have no POL", () => {
    expect(wrapAmount(1n, 1n, 10n)).toBeUndefined();
    expect(wrapAmount(5n, 0n, 0n)).toBeUndefined();
    expect(wrapAmount(undefined, 0n, 1n)).toBeUndefined();
  });
});
