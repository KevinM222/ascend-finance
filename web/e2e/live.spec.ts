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
    };
    await page.addInitScript({ content: mockWalletScript({ account: DEV, rpc, startChainId: 84532 }) });
    await use(page);
  },
});

const CHAINS: { id: 80002 | 84532 | 11155111 | 421614 | 11155420 | 59141 | 46630; name: string; inTok: string; outTok: string; pair: string }[] = [
  { id: 84532, name: "Base Sepolia", inTok: "WETH", outTok: "USDC", pair: "WETH / USDC" },
  { id: 80002, name: "Polygon Amoy", inTok: "USDC", outTok: "ASC", pair: "USDC / ASC" },
  { id: 11155111, name: "Ethereum Sepolia", inTok: "ASC", outTok: "WETH", pair: "ASC / WETH" },
  { id: 421614, name: "Arbitrum Sepolia", inTok: "ASC", outTok: "WETH", pair: "ASC / WETH" },
  { id: 11155420, name: "OP Sepolia", inTok: "ASC", outTok: "WETH", pair: "ASC / WETH" },
  { id: 59141, name: "Linea Sepolia", inTok: "ASC", outTok: "WETH", pair: "ASC / WETH" },
  { id: 46630, name: "Robinhood Testnet", inTok: "ASC", outTok: "WETH", pair: "ASC / WETH" },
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

test("live Networks: feature matrix covers all seven testnets with pools and faucets", async ({ live: page }) => {
  await page.goto("/networks");
  await expect(page.getByTestId("feature-matrix").locator("tbody tr")).toHaveCount(7);
  for (const id of [84532, 80002, 11155111, 421614, 11155420, 59141, 46630]) {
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
