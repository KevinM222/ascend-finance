/** CCIP lane + bridge rate-limit health for the /dashboard strip (pure; unit-tested). */

export interface LaneBucket {
  tokens: bigint;
  isEnabled: boolean;
  capacity: bigint;
}

export interface LaneState {
  /** Remote chain id. */
  to: number;
  /** Is the lane configured on the ASC token pool (getSupportedChains)? undefined = read failed. */
  configured: boolean | undefined;
  outbound?: LaneBucket;
  inbound?: LaneBucket;
}

export type LaneHealthKind = "loading" | "ok" | "warn" | "fail" | "unavailable" | "none";

export interface LaneHealth {
  kind: LaneHealthKind;
  configured: number;
  expected: number;
  /** Lanes whose outbound bucket is below LOW_FRACTION of capacity. */
  lowOutbound: number;
  /** Lowest outbound fill, 0..1, across enabled buckets. */
  minOutboundFill?: number;
  minInboundFill?: number;
}

/** Below this share of capacity a lane's bridge allowance counts as "running low". */
export const LOW_FRACTION = 0.1;

const fill = (b: LaneBucket | undefined): number | undefined =>
  !b || !b.isEnabled || b.capacity === 0n ? undefined : Number((b.tokens * 10_000n) / b.capacity) / 10_000;

export function laneHealth(lanes: LaneState[] | undefined, opts: { loading: boolean; failed: boolean }): LaneHealth {
  const base = { configured: 0, expected: lanes?.length ?? 0, lowOutbound: 0 };
  if (opts.failed) return { kind: "unavailable", ...base };
  if (!lanes) return { kind: opts.loading ? "loading" : "unavailable", ...base };
  if (lanes.length === 0) return { kind: "none", ...base };
  const known = lanes.filter((l) => l.configured !== undefined);
  if (known.length === 0) return { kind: "unavailable", ...base };
  const configured = lanes.filter((l) => l.configured === true).length;
  const outFills = lanes.map((l) => fill(l.outbound)).filter((f): f is number => f !== undefined);
  const inFills = lanes.map((l) => fill(l.inbound)).filter((f): f is number => f !== undefined);
  const lowOutbound = outFills.filter((f) => f < LOW_FRACTION).length;
  const r: LaneHealth = {
    kind: "ok",
    configured,
    expected: lanes.length,
    lowOutbound,
    minOutboundFill: outFills.length ? Math.min(...outFills) : undefined,
    minInboundFill: inFills.length ? Math.min(...inFills) : undefined,
  };
  if (configured < lanes.length) r.kind = "fail";
  else if (lowOutbound > 0 || (r.minInboundFill !== undefined && r.minInboundFill < LOW_FRACTION)) r.kind = "warn";
  return r;
}
