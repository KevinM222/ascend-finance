import { test, expect } from "@playwright/test";
import { BANNED } from "./fixtures";

// Runs against a build with no Ascend deployments; every reading comes from public testnets.
const FEATURES = [
  { path: "/swap", action: "Swap", preview: "swap-preview" },
  { path: "/liquidity", action: "Add liquidity", preview: "liquidity-preview" },
  { path: "/stake", action: "Stake", preview: "stake-preview" },
  { path: "/bridge", action: "Bridge", preview: "bridge-preview" },
  { path: "/vault", action: "Deposit", preview: "vault-preview" },
];

for (const f of FEATURES) {
  test(`${f.path}: launching-soon state with live data, one disabled action, no jargon @mobile`, async ({ page }) => {
    await page.goto(f.path);
    const main = page.locator("main");
    await expect(main.getByTestId("launching-soon")).toBeVisible();
    await expect(main.getByText("Launching on testnet soon")).toBeVisible();
    await expect(main.getByTestId(f.preview)).toBeVisible();
    const btn = main.getByRole("button", { name: f.action, exact: true });
    await expect(btn).toBeDisabled();
    await expect(main.getByTestId("launch-reason")).toHaveCount(1);
    await expect(main.getByText(/live · block \d+/).first()).toBeVisible();
    const text = await main.innerText();
    expect(text).not.toMatch(/deployments\/|NEXT_PUBLIC|not deployed|\.env/);
    for (const re of BANNED) expect(text).not.toMatch(re);
  });
}

test("swap preview estimates from live Chainlink prices", async ({ page }) => {
  await page.goto("/swap");
  await expect(page.getByTestId("swap-preview-out")).toHaveValue(/^\d+(\.\d+)?$/);
});

test("bridge preview quotes the live CCIP fee in native and LINK", async ({ page }) => {
  await page.goto("/bridge");
  await expect(page.getByTestId("lane-open")).toBeVisible();
  await expect(page.getByTestId("pv-fee")).toContainText(/\d\.\d+ ETH/);
  await page.getByTestId("pv-fee-link").click();
  await expect(page.getByTestId("pv-fee")).toContainText(/\d\.\d+ LINK/);
});

test("stake preview shows the tier a planned stake unlocks", async ({ page }) => {
  await page.goto("/stake");
  await page.getByLabel("ASC you plan to stake").fill("100000");
  await expect(page.getByTestId("stake-preview-fee")).toContainText("0.15%");
});

test("vault shows the live Aave market on Base Sepolia", async ({ page }) => {
  await page.goto("/vault");
  await expect(page.getByTestId("aave-market")).toContainText(/\d[\d,]* USDC/);
});

test("dashboard: feature status, live prices, lane fees for both chains @mobile", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("feature-grid")).toContainText("launching soon");
  for (const id of [84532, 80002]) {
    await expect(page.getByTestId(`prices-${id}`)).toContainText(/\$\d/);
    await expect(page.getByTestId(`lane-quote-${id}`)).toContainText(/\d\.\d+ (ETH|POL)/);
    await expect(page.getByTestId(`pulse-${id}`)).toBeVisible();
  }
  await expect(page.getByText(/Connect a wallet to see your balances/)).toBeVisible();
});
