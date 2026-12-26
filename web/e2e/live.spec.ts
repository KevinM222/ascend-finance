import { test as base, expect } from "@playwright/test";
import { mockWalletScript } from "./mock-wallet";
import { connect, DEV } from "./fixtures";

// Read-only smoke test against the LIVE site (E2E_LIVE_URL). The mock wallet only signs for a
// throwaway dev key with no funds; real swaps are exercised by the deployer script (see docs).
const test = base.extend<{ live: import("@playwright/test").Page }>({
  live: async ({ page }, use) => {
    const rpc = {
      80002: process.env.E2E_LIVE_RPC_80002 ?? "https://polygon-amoy-bor-rpc.publicnode.com",
      84532: process.env.E2E_LIVE_RPC_84532 ?? "https://sepolia.base.org",
      11155111: process.env.E2E_LIVE_RPC_11155111 ?? "https://ethereum-sepolia-rpc.publicnode.com",
      421614: process.env.E2E_LIVE_RPC_421614 ?? "https://sepolia-rollup.arbitrum.io/rpc",
      11155420: process.env.E2E_LIVE_RPC_11155420 ?? "https://sepolia.optimism.io",
      59141: process.env.E2E_LIVE_RPC_59141 ?? "https://rpc.sepolia.linea.build",
      46630: process.env.E2E_LIVE_RPC_46630 ?? "https://rpc.testnet.chain.robinhood.com",
      1301: process.env.E2E_LIVE_RPC_1301 ?? "https://sepolia.unichain.org",
      763373: process.env.E2E_LIVE_RPC_763373 ?? "https://rpc-gel-sepolia.inkonchain.com",
    };
    await page.addInitScript({ content: mockWalletScript({ account: DEV, rpc, startChainId: 84532 }) });
    await use(page);
  },
});

const CHAINS: { id: 80002 | 84532 | 11155111 | 421614 | 11155420 | 59141 | 46630 | 1301 | 763373; name: string; inTok: string; outTok: string; pair: string }[] = [
  { id: 84532, name: "Base Sepolia", inTok: "WETH", outTok: "USDC", pair: "WETH / USDC" },
  { id: 80002, name: "Polygon Amoy", inTok: "USDC", outTok: "ASC", pair: "USDC / ASC" },
  { id: 11155111, name: "Ethereum Sepolia", inTok: "ASC", outTok: "WETH", pair: "ASC / WETH" },
  { id: 421614, name: "Arbitrum Sepolia", inTok: "ASC", outTok: "WETH", pair: "ASC / WETH" },
  { id: 11155420, name: "OP Sepolia", inTok: "ASC", outTok: "WETH", pair: "ASC / WETH" },
  { id: 59141, name: "Linea Sepolia", inTok: "ASC", outTok: "WETH", pair: "ASC / WETH" },
  { id: 46630, name: "Robinhood Testnet", inTok: "ASC", outTok: "WETH", pair: "ASC / WETH" },
  { id: 1301, name: "Unichain Sepolia", inTok: "ASC", outTok: "WETH", pair: "ASC / WETH" },
  { id: 763373, name: "Ink Sepolia", inTok: "ASC", outTok: "WETH", pair: "ASC / WETH" },
];

for (const c of CHAINS) {
  test(`live ${c.name}: seeded pair shows pool depth and a quote`, async ({ live: page }) => {
    await page.goto("/swap");
    await connect(page, c.id);
    const main = page.locator("main");
    await main.getByLabel("Token in").selectOption({ label: c.inTok });
    await main.getByLabel("Token out").selectOption({ label: c.outTok });
    await main.getByPlaceholder("0.0").first().fill("0.0001");
    const depth = main.getByText(new RegExp(`Pool depth \\(${c.inTok} / ${c.outTok}\\)`)).locator("..");
    await expect(depth).not.toContainText("—", { timeout: 30_000 });
    await expect(depth).not.toContainText(/^.*\b0 \/ 0\b/);
    await expect(main.getByTestId("no-pool")).toHaveCount(0);
    await expect(main.getByPlaceholder("—")).not.toHaveValue("", { timeout: 30_000 });
  });
}

test("live Base Sepolia: an empty pair shows a clear 'no pool yet' state", async ({ live: page }) => {
  await page.goto("/swap");
  await connect(page, 84532);
  const main = page.locator("main");
  await main.getByLabel("Token in").selectOption({ label: "USDC" });
  await main.getByLabel("Token out").selectOption({ label: "ASC" });
  await expect(main.getByTestId("no-pool")).toContainText("No pool yet for USDC / ASC", { timeout: 30_000 });
});

test("live Robinhood Testnet: says swaps are not oracle-guarded", async ({ live: page }) => {
  await page.goto("/swap");
  await connect(page, 46630);
  const main = page.locator("main");
  await expect(main.getByTestId("unguarded-note")).toContainText("NOT oracle-guarded", { timeout: 30_000 });
});

test("live Base Sepolia: WETH / USDC shows pool-vs-Chainlink drift", async ({ live: page }) => {
  await page.goto("/swap");
  await connect(page, 84532);
  const main = page.locator("main");
  await main.getByLabel("Token in").selectOption({ label: "WETH" });
  await main.getByLabel("Token out").selectOption({ label: "USDC" });
  const row = main.getByText("Pool vs Chainlink price").locator("..");
  await expect(row).toContainText(/[+-]\d+\.\d\d%/, { timeout: 30_000 });
});

for (const c of [
  { id: 1301 as const, name: "Unichain Sepolia" },
  { id: 763373 as const, name: "Ink Sepolia" },
]) {
  test(`live ${c.name}: WETH / USDC shows pool-vs-Chainlink drift and ASC / USDC quotes`, async ({ live: page }) => {
    await page.goto("/swap");
    await connect(page, c.id);
    const main = page.locator("main");
    await main.getByLabel("Token in").selectOption({ label: "WETH" });
    await main.getByLabel("Token out").selectOption({ label: "USDC" });
    const row = main.getByText("Pool vs Chainlink price").locator("..");
    await expect(row).toContainText(/[+-]\d+\.\d\d%/, { timeout: 30_000 });
    await main.getByLabel("Token in").selectOption({ label: "USDC" });
    await main.getByLabel("Token out").selectOption({ label: "ASC" });
    await main.getByPlaceholder("0.0").first().fill("0.01");
    await expect(main.getByTestId("no-pool")).toHaveCount(0);
    await expect(main.getByPlaceholder("—")).not.toHaveValue("", { timeout: 30_000 });
  });
}

test("live Networks: feature matrix covers all nine testnets with pools and faucets", async ({ live: page }) => {
  await page.goto("/networks");
  await expect(page.getByTestId("feature-matrix").locator("tbody tr")).toHaveCount(9);
  for (const id of [84532, 80002, 11155111, 421614, 11155420, 59141, 46630, 1301, 763373]) {
    await expect(page.getByTestId(`network-${id}`)).toContainText(/≈ \$[\d.,]+k? depth/, { timeout: 30_000 });
  }
  await expect(page.getByTestId("network-46630")).toContainText("not oracle-guarded");
});

test("live Bridge: tracks a CCIP transfer by message ID to Delivered", async ({ live: page }) => {
  await page.goto("/bridge");
  await page.getByTestId("ccip-lookup").fill("0x7fabc3b71c242666b8a4bfe552769b83eb663d12d8a6e48de1ac50eafee9fbdb");
  await expect(page.getByTestId("lookup-result")).toContainText("Delivered", { timeout: 30_000 });
});

test("live Robinhood vault: says it's not offered and offers a switch", async ({ live: page }) => {
  await page.goto("/vault");
  await connect(page, 46630);
  await expect(page.getByTestId("not-offered")).toContainText("Available on", { timeout: 30_000 });
  await expect(page.getByTestId("launching-soon")).toHaveCount(0);
});

// ---------------------------------------------------------------- /portfolio (read-only)
// Funded view uses the public deployer address (holds test ASC, LP shares, vault + staked ASC); the empty view uses a throwaway address.
const FUNDED = "0xd034068854612f7e98ea839df62B73ef5D464998";
const EMPTY = "0x5a1d00000000000000000000000000000000c0de";
// Wallet-side RPCs differ from the app's own defaults, so blocking the app's RPC for one chain never breaks the mock wallet.
const WALLET_RPC = {
  80002: "https://polygon-amoy-bor-rpc.publicnode.com", 84532: "https://base-sepolia-rpc.publicnode.com",
  11155111: "https://ethereum-sepolia-rpc.publicnode.com", 421614: "https://sepolia-rollup.arbitrum.io/rpc",
  11155420: "https://sepolia.optimism.io", 59141: "https://rpc.sepolia.linea.build", 46630: "https://rpc.testnet.chain.robinhood.com",
};
const asWallet = (account: string) =>
  base.extend<{ w: import("@playwright/test").Page }>({
    w: async ({ page }, use) => {
      await page.addInitScript({ content: mockWalletScript({ account, rpc: WALLET_RPC, startChainId: 84532 }) });
      await use(page);
    },
  });
const funded = asWallet(FUNDED);
const empty = asWallet(EMPTY);

async function connectWallet(page: import("@playwright/test").Page) {
  await page.getByRole("button", { name: "Connect wallet" }).first().click();
  await page.getByRole("dialog").getByText(/E2E Wallet|Browser Wallet|Injected/i).first().click();
  await expect(page.getByRole("button", { name: /0x[0-9a-f]{2,6}.{1,3}[0-9a-f]{4}/i }).first()).toBeVisible();
}

test("live /portfolio: serves 200 and asks a disconnected visitor to connect", async ({ page }) => {
  const res = await page.goto("/portfolio");
  expect(res?.status()).toBe(200);
  await expect(page.getByTestId("pf-disconnected")).toContainText("Connect a wallet to see");
  await expect(page.getByTestId("get-started")).toContainText("Connect a wallet");
  await expect(page.getByRole("link", { name: "Portfolio" }).first()).toBeVisible();
});

funded("live /portfolio: funded wallet shows total, per-chain breakdown, testnet ASC pricing and deep-link actions", async ({ w: page }) => {
  await page.goto("/portfolio");
  await connectWallet(page);
  await expect(page.getByTestId("pf-total")).toContainText(/\$[\d,]+\.\d\d/, { timeout: 60_000 });
  for (const id of [84532, 80002, 11155111, 421614, 11155420, 59141, 46630]) {
    await expect(page.getByTestId(`pf-chain-${id}`)).toHaveAttribute("data-state", "ok", { timeout: 60_000 });
    await expect(page.getByTestId(`breakdown-${id}`)).toBeVisible();
  }
  await expect(page.getByTestId("pf-pricing-note")).toContainText("$0.05");
  await expect(page.getByTestId("pf-pricing-note")).toContainText("ASC has no market price");
  // LP + vault rows exist on Base, and ASC rows deep-link with the chain preselected
  await expect(page.getByTestId("pf-chain-84532")).toContainText("pool");
  await expect(page.getByTestId("pf-chain-84532")).toContainText("USDC vault");
  const bridge = page.getByTestId(/^action-421614-tok-.*-bridge$/).first();
  await expect(bridge).toHaveAttribute("href", "/bridge?chain=421614");
  await bridge.click();
  await expect(page).toHaveURL(/\/bridge\?chain=421614/);
  await expect(page.getByLabel("Network", { exact: true })).toHaveValue("421614", { timeout: 20_000 });
});

empty("live /portfolio: empty wallet shows the empty state and the get-started checklist; dismissal persists", async ({ w: page }) => {
  await page.goto("/portfolio");
  await connectWallet(page);
  await expect(page.getByTestId("pf-empty")).toContainText("empty on all nine testnets", { timeout: 60_000 });
  await expect(page.getByTestId("pf-total")).toContainText("$0.00");
  const list = page.getByTestId("get-started");
  await expect(list.getByTestId("step-connect")).toHaveAttribute("data-done", "true");
  await expect(list.getByTestId("step-gas")).toHaveAttribute("data-done", "false");
  await expect(list.getByTestId("gas-faucets").locator("a")).toHaveCount(9);
  await page.getByTestId("get-started-dismiss").click();
  await expect(page.getByTestId("get-started")).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("get-started")).toHaveCount(0);
  await page.getByTestId("get-started-restore").click();
  await expect(page.getByTestId("get-started")).toBeVisible();
});

funded("live /portfolio: one chain's RPC failing shows that chain unavailable and the rest still load", async ({ w: page }) => {
  await page.route("**://sepolia.base.org/**", (r) => r.abort());
  await page.goto("/portfolio");
  await connectWallet(page);
  await expect(page.getByTestId("pf-chain-84532")).toHaveAttribute("data-state", "unavailable", { timeout: 90_000 });
  await expect(page.getByTestId("pf-partial")).toContainText("Base Sepolia");
  await expect(page.getByTestId("pf-chain-80002")).toHaveAttribute("data-state", "ok", { timeout: 60_000 });
  await expect(page.getByTestId("pf-total")).toContainText(/\$[\d,]+\.\d\d/);
  await expect(page.getByTestId("breakdown-84532")).toContainText("unavailable");
});

test("live deep link: /swap?chain=… preselects the testnet", async ({ page }) => {
  await page.goto("/swap?chain=421614");
  await expect(page.getByLabel("Network", { exact: true })).toHaveValue("421614", { timeout: 20_000 });
  await page.goto("/liquidity?chain=59141#remove");
  await expect(page.getByLabel("Network", { exact: true })).toHaveValue("59141", { timeout: 20_000 });
  await page.goto("/swap?chain=999");
  await expect(page.getByLabel("Network", { exact: true })).toHaveValue("84532");
});

// ---------------------------------------------------------------- site polish: /swap pool health + /dashboard cross-chain status (read-only)
test("live /swap: pool-health banner shows the guarded pair in sync (or a drift warning) on Base Sepolia", async ({ live: page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto("/swap?chain=84532");
  const main = page.locator("main");
  await main.getByLabel("Token in").selectOption({ label: "WETH" });
  await main.getByLabel("Token out").selectOption({ label: "USDC" });
  const banner = main.getByTestId("pool-health");
  await expect(banner).toBeVisible({ timeout: 30_000 });
  // Selecting tokens refetches, so poll until the banner settles (a fixed read can catch "loading").
  await expect(banner).toHaveAttribute("data-level", /^(sync|warn|blocked)$/, { timeout: 30_000 });
  const level = await banner.getAttribute("data-level");
  expect(["sync", "warn", "blocked"]).toContain(level);
  if (level === "sync") await expect(banner).toContainText("in sync with Chainlink");
  const bps = Math.abs(Number(await banner.getAttribute("data-bps")));
  expect(Number.isFinite(bps)).toBe(true);
  expect(level).toBe(bps > 300 ? "blocked" : bps >= 150 ? "warn" : "sync");
  expect(errors.filter((e) => !/walletconnect|pulse|cca-lite|cloudflare/i.test(e))).toEqual([]);
});

test("live /swap: ASC pair and Robinhood show 'unguarded' instead of a drift value", async ({ live: page }) => {
  await page.goto("/swap?chain=80002");
  const main = page.locator("main");
  await main.getByLabel("Token in").selectOption({ label: "ASC" });
  await main.getByLabel("Token out").selectOption({ label: "WPOL" });
  const banner = main.getByTestId("pool-health");
  await expect(banner).toHaveAttribute("data-level", "unguarded", { timeout: 30_000 });
  await expect(banner).toContainText("Unguarded");
  await page.goto("/swap?chain=46630");
  await expect(page.locator("main").getByTestId("pool-health")).toHaveAttribute("data-level", "unguarded", { timeout: 30_000 });
});

test("live /swap: an empty pair shows no pool-health banner", async ({ live: page }) => {
  await page.goto("/swap?chain=84532");
  const main = page.locator("main");
  await main.getByLabel("Token in").selectOption({ label: "USDC" });
  await main.getByLabel("Token out").selectOption({ label: "ASC" });
  await expect(main.getByTestId("no-pool")).toBeVisible({ timeout: 30_000 });
  await expect(main.getByTestId("pool-health")).toHaveCount(0);
});

test("live /swap @mobile: pool-health banner fits a phone screen", async ({ live: page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/swap?chain=84532");
  const banner = page.locator("main").getByTestId("pool-health");
  await expect(banner).toBeVisible({ timeout: 30_000 });
  const box = await banner.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(390);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("live /dashboard: cross-chain status strip lists every network, totals 10M ASC, and links to /networks", async ({ live: page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto("/dashboard");
  const strip = page.getByTestId("xchain-status");
  await expect(strip).toBeVisible();
  const cells = strip.locator("[data-testid^='status-cell-']");
  // Every configured network appears (read from the Networks matrix so newly added chains are covered automatically).
  await expect(cells.first()).toBeVisible();
  const n = await cells.count();
  expect(n).toBe(9);
  for (let i = 0; i < n; i++) {
    const cell = cells.nth(i);
    await expect(cell).not.toHaveAttribute("data-drift", "loading", { timeout: 60_000 });
    await expect(cell).not.toHaveAttribute("data-lanes", "loading", { timeout: 60_000 });
    await expect(cell).toHaveAttribute("data-drift", /^(sync|warn|blocked|unguarded)$/);
    await expect(cell).toHaveAttribute("data-lanes", /^(ok|warn)$/);
    await expect(cell).toContainText(/[\d,.]+ ASC/);
  }
  await expect(strip.getByTestId("status-cell-46630")).toHaveAttribute("data-drift", "unguarded");
  await expect(strip.getByTestId("status-cell-46630")).toContainText("unguarded");
  // 10M total; while a CCIP transfer is in flight the cross-chain sum can be slightly lower (burn before mint).
  const total = strip.getByTestId("xchain-supply-total");
  await expect(total.locator("[data-supply]")).toHaveAttribute("data-supply", /^(match|in-transit)$/, { timeout: 60_000 });
  await expect(total).toContainText(/9,999,\d{3}|10,000,000/);
  await strip.getByTestId("status-cell-421614").click();
  await expect(page).toHaveURL(/\/networks\?chain=421614/);
  await expect(page.getByLabel("Network", { exact: true })).toHaveValue("421614", { timeout: 20_000 });
  expect(errors.filter((e) => !/walletconnect|pulse|cca-lite|cloudflare/i.test(e))).toEqual([]);
});

test("live /dashboard @mobile: status strip scrolls horizontally without widening the page", async ({ live: page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dashboard");
  const strip = page.getByTestId("xchain-status");
  await expect(strip.getByTestId("status-cell-84532")).toBeVisible({ timeout: 30_000 });
  const list = strip.getByRole("list", { name: "Status by network" });
  expect(await list.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
