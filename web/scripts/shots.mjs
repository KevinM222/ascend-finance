// Screenshot + mobile-audit helper (read-only; never sends a transaction).
//   node scripts/shots.mjs --base https://ascendfinance.technology --out DIR --view mobile --pages swap,liquidity --account 0x... --chain 84532 [--noconn]
// A mock injected wallet is installed; eth_sendTransaction / signing are hard-blocked here.
import { chromium, devices } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { mockWalletScript } from "../e2e/mock-wallet.ts";

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg("base", "http://127.0.0.1:3100");
const OUT = arg("out", "/tmp/shots");
const VIEW = arg("view", "mobile");
const PAGES = arg("pages", "swap,liquidity,bridge,networks").split(",");
const ACCOUNT = arg("account", "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266");
const CHAIN = Number(arg("chain", "84532"));
const NOCONN = process.argv.includes("--noconn");
const WAIT = Number(arg("wait", "7000"));
const TAG = arg("tag", "");
const rpc = {
  80002: "https://polygon-amoy-bor-rpc.publicnode.com", 84532: "https://sepolia.base.org",
  11155111: "https://ethereum-sepolia-rpc.publicnode.com", 421614: "https://sepolia-rollup.arbitrum.io/rpc",
  11155420: "https://sepolia.optimism.io", 59141: "https://rpc.sepolia.linea.build", 46630: "https://rpc.testnet.chain.robinhood.com",
};
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ args: ["--disable-dev-shm-usage"], ...(process.env.E2E_CHROME ? { executablePath: process.env.E2E_CHROME } : {}) });
const ctx = await browser.newContext(VIEW === "mobile" ? { ...devices["Pixel 7"], viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 } : { viewport: { width: Number(arg("width", "1360")), height: 900 } });
const page = await ctx.newPage();
if (!NOCONN) {
  await page.addInitScript({ content: mockWalletScript({ account: ACCOUNT, rpc, startChainId: CHAIN }) });
  await page.addInitScript(() => {
    const block = new Set(["eth_sendTransaction", "personal_sign", "eth_sign", "eth_signTypedData_v4", "eth_sendRawTransaction"]);
    const wrap = () => { const e = window.ethereum; if (!e || e.__guard) return; const r = e.request.bind(e); e.request = async (a) => { if (block.has(a.method)) throw Object.assign(new Error("blocked in screenshot run"), { code: 4001 }); return r(a); }; e.__guard = true; };
    wrap(); setTimeout(wrap, 0);
  });
}
const audit = [];
async function connect() {
  if (!(await page.getByRole("button", { name: "Connect wallet" }).first().waitFor({ state: "visible", timeout: 10000 }).then(() => true, () => false))) return;
  await page.getByRole("button", { name: "Connect wallet" }).first().click();
  await page.getByRole("dialog").getByText(/E2E Wallet|Browser Wallet|Injected/i).first().click();
  await page.getByRole("button", { name: /0x[0-9a-f]{2,6}.{1,3}[0-9a-f]{4}/i }).first().waitFor({ timeout: 20000 });
  const net = page.getByLabel(/^(Viewing )?network$/i).first();
  if (await net.isVisible().catch(() => false)) await net.selectOption(String(CHAIN)).catch(() => {});
}
async function measure(name) {
  const r = await page.evaluate((mobile) => {
    // mobile emulation grows the layout viewport when content overflows, so measure against the real 390px
    const vw = mobile ? 390 : window.innerWidth;
    const over = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - vw;
    const small = [];
    for (const el of document.querySelectorAll("a[href],button,select,input,[role=button],summary")) {
      const b = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      if (b.width === 0 || b.height === 0 || cs.visibility === "hidden" || cs.display === "none") continue;
      if (el.closest("[aria-hidden=true]") || el.closest("nextjs-portal")) continue;
      if (b.bottom < 0) continue;
      if (b.height < 44 - 0.5 || b.width < 44 - 0.5) {
        // inline links inside prose are exempt (WCAG 2.5.8 inline exception)
        const inProse = el.tagName === "A" && el.closest("p, li") && getComputedStyle(el).display === "inline";
        if (!inProse) small.push({ tag: el.tagName.toLowerCase(), text: (el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 40), w: Math.round(b.width), h: Math.round(b.height) });
      }
    }
    const clipped = [];
    for (const el of document.querySelectorAll("main *")) {
      if (el.children.length) continue;
      const cs = getComputedStyle(el);
      if (!el.closest(".sr-only") && el.scrollWidth > el.clientWidth + 1 && (cs.overflow === "hidden" || cs.textOverflow === "ellipsis") && el.textContent.trim()) clipped.push((el.textContent || "").trim().slice(0, 50));
    }
    const wide = [];
    for (const el of document.querySelectorAll("main *")) { const b = el.getBoundingClientRect(); if (b.right > vw + 1 && b.width > 0) wide.push((el.tagName + " " + (el.textContent || "").trim().slice(0, 30))); }
    return { overflowPx: over, smallTargets: small.slice(0, 40), nSmall: small.length, clipped: clipped.slice(0, 15), wide: wide.slice(0, 10) };
  }, VIEW === "mobile");
  audit.push({ page: name, ...r });
}
for (const p of PAGES) {
  const [path, q] = p.split("?");
  const url = `${BASE}/${path}${q ? "?" + q : ""}`;
  await page.goto(url);
  if (!NOCONN) await connect();
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(WAIT);
  await measure(p);
  await page.screenshot({ path: `${OUT}/${VIEW}${TAG}-${path}${q ? "-" + q.replace(/\W+/g, "_") : ""}.png`, fullPage: true });
  console.log("shot", p);
}
writeFileSync(`${OUT}/audit-${VIEW}${TAG}.json`, JSON.stringify(audit, null, 1));
for (const a of audit) console.log(a.page, "overflowPx", a.overflowPx, "smallTargets", a.nSmall, "clipped", a.clipped.length);
await browser.close();
