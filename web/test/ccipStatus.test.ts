import { describe, expect, it } from "vitest";
import { MAX_TRACKED, addTransfer, networkLabel, parseStored, stageIndex, stageOf } from "@/lib/ccipStatus";

const h = (n: number) => `0x${n.toString(16).padStart(64, "0")}`;

describe("stageOf", () => {
  it("walks sent -> finalized -> committed -> delivered", () => {
    expect(stageOf({ messageId: h(1), state: null })).toBe("sent");
    expect(stageOf({ messageId: h(1), state: null, sendFinalized: "t" })).toBe("finalized");
    expect(stageOf({ messageId: h(1), state: 1, sendFinalized: "t", commitBlockTimestamp: "t" })).toBe("committed");
    expect(stageOf({ messageId: h(1), state: 2 })).toBe("delivered");
    expect(stageOf({ messageId: h(1), state: null, receiptTransactionHash: h(2) })).toBe("delivered");
  });
  it("reports failures and unknowns", () => {
    expect(stageOf({ messageId: h(1), state: 3, commitBlockTimestamp: "t" })).toBe("failed");
    expect(stageOf(null)).toBe("unknown");
    expect(stageIndex("failed")).toBe(2);
  });
});

describe("tracked transfers", () => {
  it("dedupes by tx hash, newest first, capped", () => {
    let list = [] as ReturnType<typeof parseStored>;
    for (let i = 0; i < MAX_TRACKED + 3; i++) list = addTransfer(list, { txHash: h(i), from: 84532, to: 80002, amount: "1", sentAt: i });
    expect(list).toHaveLength(MAX_TRACKED);
    expect(list[0].txHash).toBe(h(MAX_TRACKED + 2));
    list = addTransfer(list, { txHash: h(MAX_TRACKED).toUpperCase().replace("0X", "0x"), from: 1, to: 2, amount: "2", sentAt: 99 });
    expect(list.filter((t) => t.txHash.toLowerCase() === h(MAX_TRACKED))).toHaveLength(1);
  });
  it("ignores corrupt storage", () => {
    expect(parseStored("not json")).toEqual([]);
    expect(parseStored(JSON.stringify([{ txHash: "0xbad" }, { txHash: h(5), from: 1, to: 2, amount: "1", sentAt: 1 }]))).toHaveLength(1);
    expect(parseStored(null)).toEqual([]);
  });
});

describe("networkLabel", () => {
  it("maps CCIP slugs to app names", () => {
    expect(networkLabel("ethereum-testnet-sepolia-linea-1")).toBe("Linea Sepolia");
    expect(networkLabel("polygon-testnet-amoy")).toBe("Polygon Amoy");
    expect(networkLabel("something-new")).toBe("something-new");
  });
});
