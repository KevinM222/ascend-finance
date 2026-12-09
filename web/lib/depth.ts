/** USD depth of a pool from whichever side has a USD price (pure; unit-tested). Both sides are equal value in a constant-product pool. */
export function poolDepthUsd(i: {
  reserveA: bigint; decimalsA: number; usdA?: number;
  reserveB: bigint; decimalsB: number; usdB?: number;
}): number | undefined {
  const side = (r: bigint, d: number, p?: number) => (p === undefined || r === 0n ? undefined : (Number(r) / 10 ** d) * p);
  const a = side(i.reserveA, i.decimalsA, i.usdA);
  const b = side(i.reserveB, i.decimalsB, i.usdB);
  const one = a ?? b;
  return one === undefined ? undefined : one * 2;
}

export function fmtUsd(v: number | undefined): string {
  if (v === undefined || !isFinite(v)) return "—";
  if (v < 1) return `$${v.toFixed(2)}`;
  if (v < 10_000) return `$${v.toLocaleString("en-US", { maximumFractionDigits: v < 100 ? 2 : 0 })}`;
  return `$${(v / 1000).toLocaleString("en-US", { maximumFractionDigits: 1 })}k`;
}
