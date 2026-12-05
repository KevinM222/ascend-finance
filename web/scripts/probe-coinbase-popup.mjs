import { chromium, devices } from "@playwright/test";
const url = process.argv[2] ?? "https://ascendfinance.technology/vault";
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--disable-dev-shm-usage", "--no-sandbox"] });
const ctx = await browser.newContext({ ...devices["Desktop Chrome"] });
const page = await ctx.newPage();
const logs = [];
page.on("console", (m) => { const t = m.text(); if (/coop|opener|coinbase|Cross-Origin/i.test(t)) logs.push(`[console ${m.type()}] ${t.slice(0, 300)}`); });
await page.goto(url, { waitUntil: "networkidle", timeout: 60000 });
// main-document response headers
const resp = await page.request.head(url);
console.log("HEAD", resp.status(), "COOP:", resp.headers()["cross-origin-opener-policy"] ?? "(none)", "| CSP:", (resp.headers()["content-security-policy"] ?? "").slice(0, 60));
await page.getByRole("button", { name: /connect wallet/i }).first().click();
const dlg = page.getByRole("dialog");
await dlg.waitFor({ timeout: 20000 });
console.log("wallet options:", (await dlg.innerText()).replace(/\s+/g, " ").slice(0, 200));
const popupP = page.waitForEvent("popup", { timeout: 25000 }).catch(() => null);
await dlg.getByText(/Coinbase Wallet/i).first().click();
const popup = await popupP;
if (!popup) { console.log("NO POPUP opened"); } else {
  await popup.waitForLoadState("domcontentloaded", { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(6000);
  const pu = popup.url();
  console.log("popup url:", pu.replace(/origin=[^&]+/, "origin=<o>").slice(0, 200));
  const q = new URL(pu).searchParams;
  console.log("popup coop param:", q.get("coop"), "sdk:", q.get("sdkVersion"));
  const txt = (await popup.locator("body").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 400);
  console.log("popup text:", txt);
  console.log("opener check from popup:", await popup.evaluate(() => { try { return window.opener ? "opener present" : "opener null"; } catch (e) { return "opener inaccessible: " + e.message; } }).catch((e) => "eval failed " + e.message));
}
console.log(logs.join("\n") || "(no coop/coinbase console messages)");
await browser.close();
