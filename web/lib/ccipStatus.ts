/** CCIP transfer tracking helpers (pure; unit-tested). Data comes from /api/ccip, a thin proxy of the public CCIP Explorer. */

export const HEX32 = /^0x[0-9a-fA-F]{64}$/;

/** What /api/ccip returns for one message (subset of the CCIP Explorer's message record). */
export interface CcipMessage {
  messageId: string;
  state: number | null; // CCIP Explorer: 2 = success, 3 = failure; null/other = still in progress
  sourceNetworkName?: string | null;
  destNetworkName?: string | null;
  sendTransactionHash?: string | null;
  sendTimestamp?: string | null;
  sendFinalized?: string | null;
  commitBlockTimestamp?: string | null;
  receiptTransactionHash?: string | null;
  receiptTimestamp?: string | null;
}

export type Stage = "sent" | "finalized" | "committed" | "delivered" | "failed" | "unknown";

export const STAGES: { key: Exclude<Stage, "failed" | "unknown">; label: string }[] = [
  { key: "sent", label: "Sent on source" },
  { key: "finalized", label: "Source finalized" },
  { key: "committed", label: "Committed by Chainlink" },
  { key: "delivered", label: "Delivered" },
];

export function stageOf(m: CcipMessage | null | undefined): Stage {
  if (!m) return "unknown";
  if (m.state === 2 || m.receiptTransactionHash) return "delivered";
  if (m.state === 3) return "failed";
  if (m.commitBlockTimestamp) return "committed";
  if (m.sendFinalized) return "finalized";
  return "sent";
}

/** 0..3 position in STAGES (failed counts as committed so the bar shows how far it got). */
export function stageIndex(s: Stage): number {
  return { sent: 0, finalized: 1, committed: 2, delivered: 3, failed: 2, unknown: 0 }[s];
}

export function stageText(s: Stage): string {
  switch (s) {
    case "delivered": return "Delivered. The ASC is on the destination chain.";
    case "failed": return "Execution failed on the destination. It can be retried (manual execution) from the CCIP Explorer.";
    case "committed": return "Chainlink has committed the message; it executes on the destination shortly.";
    case "finalized": return "The source chain finalized your transaction; Chainlink is committing it.";
    case "sent": return "Sent. Waiting for the source chain to finalize (most of the wait).";
    default: return "Looking up your transfer on the CCIP Explorer…";
  }
}

/** A transfer the user sent from this browser (kept in localStorage, no server state). */
export interface TrackedTransfer {
  txHash: string;
  from: number;
  to: number;
  amount: string; // display string, e.g. "12.5"
  sentAt: number; // ms
  messageId?: string;
}

export const STORAGE_KEY = "ascend.bridge.transfers.v1";
export const MAX_TRACKED = 8;

export function addTransfer(list: TrackedTransfer[], t: TrackedTransfer): TrackedTransfer[] {
  const rest = list.filter((x) => x.txHash.toLowerCase() !== t.txHash.toLowerCase());
  return [t, ...rest].slice(0, MAX_TRACKED);
}

export function parseStored(raw: string | null): TrackedTransfer[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x) => x && typeof x.txHash === "string" && HEX32.test(x.txHash)).slice(0, MAX_TRACKED) : [];
  } catch {
    return [];
  }
}

/** CCIP Explorer network slugs -> the names the app uses. */
const NET_NAMES: Record<string, string> = {
  "ethereum-testnet-sepolia-base-1": "Base Sepolia",
  "polygon-testnet-amoy": "Polygon Amoy",
  "ethereum-testnet-sepolia": "Ethereum Sepolia",
  "ethereum-testnet-sepolia-arbitrum-1": "Arbitrum Sepolia",
  "ethereum-testnet-sepolia-optimism-1": "OP Sepolia",
  "ethereum-testnet-sepolia-linea-1": "Linea Sepolia",
  "robinhood-testnet": "Robinhood Chain Testnet",
  "ethereum-testnet-sepolia-unichain-1": "Unichain Sepolia",
  "ink-testnet-sepolia": "Ink Sepolia",
};
export function networkLabel(slug: string | null | undefined): string {
  if (!slug) return "?";
  return NET_NAMES[slug] ?? slug;
}
