import { test as base, expect, type Page } from "@playwright/test";
import { mockWalletScript } from "./mock-wallet";

export const DEV = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
export const RPC = { 80002: "http://127.0.0.1:8545", 84532: "http://127.0.0.1:8546" };

/** Same banned list as web/test/language.test.ts, applied to the RENDERED pages. */
export const BANNED = [/\bAPY\b/i, /\bAPR\b/i, /guaranteed/i, /passive income/i, /revenue[- ]share/i, /\bprofit/i, /\bearn (up to|yield)/i, /\bdividend/i, /moon/i, /guarantee/i, /risk[- ]free/i, /high[- ]yield/i, /\bfixed (rate|return)/i, /\breturns? on (your )?investment/i];

export const test = base.extend<{ wallet: Page }>({
  wallet: async ({ page }, use) => {
    await page.addInitScript({ content: mockWalletScript({ account: DEV, rpc: RPC, startChainId: 80002 }) });
    await use(page);
  },
});
export { expect };

export async function connect(page: Page, chainId: 80002 | 84532 | 11155111 | 421614 | 11155420 | 59141 | 46630 | 1301 | 763373 = 80002) {
  await page.getByRole("button", { name: "Connect wallet" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByText(/E2E Wallet|Browser Wallet|Injected/i).first().click();
  await expect(page.getByRole("button", { name: /0xf3.*2266/i }).first()).toBeVisible();
  // RainbowKit asks the wallet to switch to its initial chain on connect; move to the test's chain.
  const net = page.getByLabel("Network", { exact: true });
  if ((await net.inputValue()) !== String(chainId)) await net.selectOption(String(chainId));
  await expect(net).toHaveValue(String(chainId));
}

/** Clicks through any "Approve …" steps, then the action button (UI may re-render while quotes load). */
export async function approveAndRun(page: Page, action: RegExp, scope = page.locator("main")) {
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    const approve = scope.getByRole("button", { name: /^Approve / }).first();
    const btn = scope.getByRole("button", { name: action }).first();
    if (await approve.isVisible({ timeout: 250 }).catch(() => false)) {
      const label = (await approve.innerText({ timeout: 3_000 }).catch(() => "")).trim();
      if (label && (await approve.click({ timeout: 3_000 }).then(() => true, () => false))) {
        await expect(scope.getByRole("button", { name: label, exact: true })).toHaveCount(0, { timeout: 60_000 });
      }
      continue;
    }
    if ((await btn.isVisible({ timeout: 250 }).catch(() => false)) && (await btn.isEnabled().catch(() => false))) {
      if (await btn.click({ timeout: 3_000 }).then(() => true, () => false)) return;
    }
    await page.waitForTimeout(250);
  }
  throw new Error(`approveAndRun: ${action} never became clickable`);
}

export async function anvil(method: string, params: unknown[] = [], chain: 80002 | 84532 = 80002) {
  const r = await fetch(RPC[chain], { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  return (await r.json()).result;
}

/** Numeric value of a <Row label=…> on the page (commas stripped). */
export async function rowNumber(page: Page, label: string): Promise<number> {
  const row = page.locator("main div.justify-between").filter({ has: page.locator("span", { hasText: new RegExp(`^${label}$`) }) }).first();
  const txt = (await row.locator("span").nth(1).innerText()).replace(/,/g, "");
  return Number.parseFloat(txt);
}
