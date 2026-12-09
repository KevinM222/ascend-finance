import { describe, expect, it } from "vitest";
import { ACTIVITY_FUNCTIONS, activityFor, addActivity, checklistProgress, checklistSteps, parseActivity, shouldShowChecklist, type ActivityEntry } from "@/lib/activity";

const H = (n: number) => `0x${n.toString(16).padStart(64, "0")}` as `0x${string}`;
const E = (kind: "swap" | "bridge", address: string, n: number): ActivityEntry => ({ kind, address, chainId: 84532, hash: H(n), ts: n });

describe("activity log", () => {
  it("maps the swap and CCIP send functions", () => {
    expect(ACTIVITY_FUNCTIONS.swapExactIn).toBe("swap");
    expect(ACTIVITY_FUNCTIONS.ccipSend).toBe("bridge");
    expect(ACTIVITY_FUNCTIONS.approve).toBeUndefined();
  });
  it("parses defensively", () => {
    expect(parseActivity(null)).toEqual([]);
    expect(parseActivity("not json")).toEqual([]);
    expect(parseActivity('{"a":1}')).toEqual([]);
    expect(parseActivity(JSON.stringify([E("swap", "0xabc", 1), { kind: "x" }, { kind: "swap", address: "0xabc", hash: "0x12", chainId: 1, ts: 1 }]))).toHaveLength(1);
  });
  it("dedupes by hash, lowercases addresses, newest first, caps length", () => {
    let l: ActivityEntry[] = [];
    l = addActivity(l, E("swap", "0xABC", 1));
    l = addActivity(l, E("swap", "0xABC", 1));
    l = addActivity(l, E("bridge", "0xABC", 2));
    expect(l.map((e) => e.kind)).toEqual(["bridge", "swap"]);
    expect(l[0].address).toBe("0xabc");
    for (let i = 3; i < 80; i++) l = addActivity(l, E("swap", "0xabc", i));
    expect(l).toHaveLength(50);
  });
  it("filters by kind and wallet (case-insensitive)", () => {
    const l = [E("swap", "0xabc", 1), E("swap", "0xdef", 2), E("bridge", "0xabc", 3)];
    expect(activityFor(l, "swap", "0xABC")).toHaveLength(1);
    expect(activityFor(l, "bridge", "0xabc")).toHaveLength(1);
    expect(activityFor(l, "swap", undefined)).toEqual([]);
  });
});

describe("checklist state", () => {
  it("is all-unchecked for a disconnected visitor, whatever else is true", () => {
    const s = checklistSteps({ connected: false, hasGas: true, hasAsc: true, swapDone: true, bridgeDone: true });
    expect(s.every((x) => !x.done)).toBe(true);
    expect(shouldShowChecklist(s, false)).toBe(true);
  });
  it("auto-ticks from detected state", () => {
    const s = checklistSteps({ connected: true, hasGas: true, hasAsc: false });
    expect(s.map((x) => [x.key, x.done])).toEqual([["connect", true], ["gas", true], ["asc", false], ["swap", false], ["bridge", false]]);
    expect(checklistProgress(s)).toEqual({ done: 2, total: 5 });
  });
  it("hides when dismissed or when everything is done", () => {
    const partial = checklistSteps({ connected: true, hasGas: true });
    expect(shouldShowChecklist(partial, true)).toBe(false);
    const all = checklistSteps({ connected: true, hasGas: true, hasAsc: true, swapDone: true, bridgeDone: true });
    expect(shouldShowChecklist(all, false)).toBe(false);
  });
});
