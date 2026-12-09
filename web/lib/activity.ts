import type { Address, Hash } from "viem";
import type { SupportedChainId } from "./chains";

/**
 * Tiny per-browser activity log used by the "Get started" checklist: the hash of each swap / bridge
 * transaction this browser submitted. The checklist verifies the receipt on-chain before ticking a
 * step, so a rejected or reverted transaction never counts. Nothing leaves the device.
 */
export const ACTIVITY_KEY = "ascend.activity.v1";
export type ActivityKind = "swap" | "bridge";
export interface ActivityEntry { kind: ActivityKind; address: string; chainId: SupportedChainId; hash: Hash; ts: number }

/** Contract function names that count as each activity. */
export const ACTIVITY_FUNCTIONS: Record<string, ActivityKind> = { swapExactIn: "swap", ccipSend: "bridge" };

export function parseActivity(raw: string | null): ActivityEntry[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw);
    if (!Array.isArray(v)) return [];
    return v.filter((e): e is ActivityEntry => !!e && (e.kind === "swap" || e.kind === "bridge") && typeof e.address === "string" && typeof e.hash === "string" && /^0x[0-9a-fA-F]{64}$/.test(e.hash) && typeof e.chainId === "number" && typeof e.ts === "number");
  } catch {
    return [];
  }
}

export function addActivity(list: ActivityEntry[], e: ActivityEntry, max = 50): ActivityEntry[] {
  const next = list.filter((x) => x.hash.toLowerCase() !== e.hash.toLowerCase());
  next.unshift({ ...e, address: e.address.toLowerCase() });
  return next.slice(0, max);
}

export function activityFor(list: ActivityEntry[], kind: ActivityKind, address: Address | string | undefined): ActivityEntry[] {
  if (!address) return [];
  const a = address.toLowerCase();
  return list.filter((e) => e.kind === kind && e.address === a);
}

export function readActivity(): ActivityEntry[] {
  if (typeof window === "undefined") return [];
  try { return parseActivity(window.localStorage.getItem(ACTIVITY_KEY)); } catch { return []; }
}

export function recordActivity(e: ActivityEntry): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(ACTIVITY_KEY, JSON.stringify(addActivity(readActivity(), e)));
    window.dispatchEvent(new Event("ascend-activity"));
  } catch { /* storage unavailable (private mode): the checklist just won't tick from activity */ }
}

// ---- checklist dismissal (localStorage) ----
export const DISMISS_KEY = "ascend.getstarted.dismissed.v1";
export function readDismissed(): boolean {
  if (typeof window === "undefined") return false;
  try { return window.localStorage.getItem(DISMISS_KEY) === "1"; } catch { return false; }
}
export function writeDismissed(v: boolean): void {
  try {
    if (v) window.localStorage.setItem(DISMISS_KEY, "1"); else window.localStorage.removeItem(DISMISS_KEY);
    window.dispatchEvent(new Event("ascend-getstarted"));
  } catch { /* ignore */ }
}

// ---- checklist state (pure) ----
export interface ChecklistInput {
  connected: boolean;
  /** native balance > 0 on at least one chain (or undefined while unknown) */
  hasGas?: boolean;
  hasAsc?: boolean;
  swapDone?: boolean;
  bridgeDone?: boolean;
}
export type StepKey = "connect" | "gas" | "asc" | "swap" | "bridge";
export interface ChecklistStep { key: StepKey; done: boolean }
export function checklistSteps(i: ChecklistInput): ChecklistStep[] {
  return [
    { key: "connect", done: i.connected },
    { key: "gas", done: !!i.connected && !!i.hasGas },
    { key: "asc", done: !!i.connected && !!i.hasAsc },
    { key: "swap", done: !!i.connected && !!i.swapDone },
    { key: "bridge", done: !!i.connected && !!i.bridgeDone },
  ];
}
export const checklistProgress = (steps: ChecklistStep[]) => ({ done: steps.filter((s) => s.done).length, total: steps.length });
/** Show the checklist for new / empty wallets: not dismissed and not everything done. */
export const shouldShowChecklist = (steps: ChecklistStep[], dismissed: boolean) => !dismissed && steps.some((s) => !s.done);
