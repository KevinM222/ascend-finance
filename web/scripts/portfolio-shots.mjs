// Portfolio state screenshots (read-only; transactions/signing are hard-blocked in the mock wallet).
//   node scripts/portfolio-shots.mjs --base http://127.0.0.1:3111 --out DIR
import { chromium, devices } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { mockWalletScript } from "../e2e/mock-wallet.ts";

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg("base", "http://127.0.0.1:3111");
const OUT = arg("out", "/tmp/pf-shots");
const FUNDED = arg("funded", "0xd034068854612f7e98ea839df62B73ef5D464998"); // public deployer address (holds test ASC / LP / vault / stake)
const EMPTY = "0x5a1d00000000000000000000000000000000c0de";
mkdirSync(OUT, { recursive: true });
// wallet-side RPCs differ from the app's own default RPCs so a blocked app RPC never breaks the mock wallet
const walletRpc = { 80002: "https://polygon-amoy-bor-rpc.publicnode.com", 84532: "https://base-sepolia-rpc.publicnode.com", 11155111: "https://ethereum-sepolia-rpc.publicnode.com", 421614: "https://sepolia-rollup.arbitrum.io/rpc", 11155420: "https://sepolia.optimism.io", 59141: "https://rpc.sepolia.linea.build", 46630: "https://rpc.testnet.chain.robinhood.com" };
const browser = await chromium.launch({ args: ["--disable-dev-shm-usage"] });

async function session(view, account, { block = [] } = {}) {
  const ctx = await browser.newContext(view === "mobile" ? { ...devices["Pixel 7"], viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 } : { viewport: { width: 1360, height: 900 } });
  const page = await ctx.newPage();
  if (account) {
    await page.addInitScript({ content: mockWalletScript({ account, rpc: walletRpc, startChainId: 84532 }) });
    await page.addInitScript(() => {
      const bad = new Set(["eth_sendTransaction", "personal_sign", "eth_sign", "eth_signTypedData_v4", "eth_sendRawTransaction"]);
      const wrap = () => { const e = window.ethereum; if (!e || e.__g) return; const r = e.request.bind(e); e.request = async (a) => { if (bad.has(a.method)) throw Object.assign(new Error("blocked"), { code: 4001 }); return r(a); }; e.__g = true; };
      wrap(); setTimeout(wrap, 0);
    });
  }
  for (const pat of block) await page.route(pat, (r) => r.abort());
  return { ctx, page };
}
async function connect(page) {
  await page.getByRole("button", { name: "Connect wallet" }).first().waitFor({ state: "visible", timeout: 15000 });
  await page.getByRole("button", { name: "Connect wallet" }).first().click();
  await page.getByRole("dialog").getByText(/E2E Wallet|Browser Wallet|Injected/i).first().click();
  await page.getByRole("button", { name: /0x[0-9a-f]{2,6}.{1,3}[0-9a-f]{4}/i }).first().waitFor({ timeout: 20000 });
}
async function settle(page, ms = 12000) { await page.waitForLoadState("networkidle").catch(() => {}); await page.waitForTimeout(ms); }

for (const view of ["desktop", "mobile"]) {
  // disconnected
  { const { ctx, page } = await session(view, null); await page.goto(`${BASE}/portfolio`); await settle(page, 2500); await page.screenshot({ path: `${OUT}/${view}-portfolio-disconnected.png`, fullPage: true }); await ctx.close(); }
  // funded
  { const { ctx, page } = await session(view, FUNDED); await page.goto(`${BASE}/portfolio`); await connect(page); await settle(page);
    await page.screenshot({ path: `${OUT}/${view}-portfolio-funded.png`, fullPage: true });
    await page.getByTestId("get-started").locator("xpath=ancestor::section[1]").screenshot({ path: `${OUT}/${view}-checklist.png` });
    await ctx.close(); }
  // empty wallet
  { const { ctx, page } = await session(view, EMPTY); await page.goto(`${BASE}/portfolio`); await connect(page); await settle(page);
    await page.screenshot({ path: `${OUT}/${view}-portfolio-empty.png`, fullPage: true }); await ctx.close(); }
  // one chain's RPC down (Base Sepolia's default RPC is blocked for the app only)
  { const { ctx, page } = await session(view, FUNDED, { block: ["**://sepolia.base.org/**"] }); await page.goto(`${BASE}/portfolio`); await connect(page); await settle(page, 20000);
    await page.screenshot({ path: `${OUT}/${view}-portfolio-rpc-failure.png`, fullPage: true }); await ctx.close(); }
}
await browser.close();
console.log("done");
