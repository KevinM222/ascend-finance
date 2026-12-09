import { NextResponse, type NextRequest } from "next/server";
import { HEX32, type CcipMessage } from "@/lib/ccipStatus";

/**
 * Read-only proxy of the public CCIP Explorer (it sends no CORS headers, so the browser can't call it directly).
 * GET /api/ccip?q=<source tx hash | CCIP message id>  ->  CcipMessage | 404. No keys, no state, input is a 32-byte hex only.
 */
const BASE = "https://ccip.chain.link/api/h/atlas";
const KEYS: (keyof CcipMessage)[] = [
  "messageId", "state", "sourceNetworkName", "destNetworkName", "sendTransactionHash", "sendTimestamp", "sendFinalized",
  "commitBlockTimestamp", "receiptTransactionHash", "receiptTimestamp",
];

async function getJson(url: string) {
  const r = await fetch(url, { headers: { accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(8000) });
  if (!r.ok) return undefined;
  return r.json().catch(() => undefined);
}

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get("q") ?? "";
  if (!HEX32.test(q)) return NextResponse.json({ error: "q must be a 0x-prefixed 32-byte hex (tx hash or message id)" }, { status: 400 });
  try {
    let id = q;
    let msg = await getJson(`${BASE}/message/${q}`);
    if (!msg?.messageId) {
      const s = await getJson(`${BASE}/search?msgIdOrTxnHash=${q}`);
      id = s?.transactionHash?.[0]?.messageId ?? s?.messageId?.[0]?.messageId ?? "";
      msg = HEX32.test(id) ? await getJson(`${BASE}/message/${id}`) : undefined;
    }
    if (!msg?.messageId) {
      return NextResponse.json({ error: "not indexed yet" }, { status: 404, headers: { "cache-control": "public, s-maxage=10" } });
    }
    const out = Object.fromEntries(KEYS.map((k) => [k, msg[k] ?? null]));
    const done = msg.state === 2 || msg.state === 3;
    return NextResponse.json(out, { headers: { "cache-control": `public, s-maxage=${done ? 3600 : 15}` } });
  } catch {
    return NextResponse.json({ error: "CCIP Explorer unreachable" }, { status: 502 });
  }
}
