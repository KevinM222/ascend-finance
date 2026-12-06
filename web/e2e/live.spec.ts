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
    };
    await page.addInitScript({ content: mockWalletScript({ account: DEV, rpc, startChainId: 84532 }) });
    await use(page);
  },
});

const CHAINS: { id: 80002 | 84532; name: string; inTok: string; outTok: string; pair: string }[] = [
  { id: 84532, name: "Base Sepolia", inTok: "WETH", outTok: "USDC", pair: "WETH / USDC" },
  { id: 80002, name: "Polygon Amoy", inTok: "USDC", outTok: "ASC", pair: "USDC / ASC" },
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
