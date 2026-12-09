import { test, expect, type Page } from "@playwright/test";
import { BANNED } from "./fixtures";

// Runs against a normal build reading the REAL public testnets (deployments/*.json), no wallet.
// State as of 2026-12-04: both chains deployed + CCIP lane linked; pools seeded (Base USDC/WETH, Amoy ASC/WPOL);
// Base has no ASC in circulation yet, so staking on Base stays gated.

async function onChain(page: Page, path: string, chainId: 84532 | 80002) {
  await page.goto(path);
  const net = page.getByLabel("Network", { exact: true }).filter({ visible: true });
  if ((await net.count()) === 0) await page.getByRole("button", { name: "Open menu" }).click();
  const sel = page.getByLabel("Network", { exact: true }).filter({ visible: true }).first();
  if ((await sel.inputValue()) !== String(chainId)) await sel.selectOption(String(chainId));
  await expect(sel).toHaveValue(String(chainId));
  if (await page.getByRole("button", { name: "Close menu" }).isVisible()) await page.getByRole("button", { name: "Close menu" }).click();
}

async function noJargon(page: Page) {
  const text = await page.locator("main").innerText();
  expect(text).not.toMatch(/deployments\/|NEXT_PUBLIC|not deployed|\.env/);
  for (const re of BANNED) expect(text).not.toMatch(re);
}

for (const [chain, paths] of [
  [84532, ["/swap", "/liquidity", "/bridge", "/vault"]],
  [80002, ["/swap", "/liquidity", "/bridge", "/vault", "/stake"]],
] as const) {
  for (const path of paths) {
    test(`${path} on ${chain}: the real form is live @mobile`, async ({ page }) => {
      await onChain(page, path, chain);
      await expect(page.locator("main").getByRole("textbox").first()).toBeVisible();
      await expect(page.getByTestId("launching-soon")).toHaveCount(0, { timeout: 30_000 });
      await noJargon(page);
    });
  }
}

test("stake on Base stays gated with one reason until ASC circulates there @mobile", async ({ page }) => {
  await onChain(page, "/stake", 84532);
  await expect(page.getByTestId("launching-soon")).toBeVisible();
  await expect(page.getByRole("button", { name: "Stake", exact: true })).toBeDisabled();
  await expect(page.getByTestId("launch-reason")).toContainText(/ASC/);
  await page.getByLabel("ASC you plan to stake").fill("100000");
  await expect(page.getByTestId("stake-preview-fee")).toContainText("0.15%");
  await noJargon(page);
});

test("bridge on Base shows the live bridge form, not a preview", async ({ page }) => {
  await onChain(page, "/bridge", 84532);
  await expect(page.getByTestId("bridge-amount")).toBeVisible();
  await expect(page.getByTestId("bridge-preview")).toHaveCount(0);
});

test("vault on Base shows the Aave market label", async ({ page }) => {
  await onChain(page, "/vault", 84532);
  await expect(page.locator("main")).toContainText(/Aave v3/);
});

test("dashboard: features live on both chains, live prices and lane fees @mobile", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page.getByTestId("feature-grid")).toContainText(/live on Base & Polygon/, { timeout: 30_000 });
  for (const id of [84532, 80002]) {
    await expect(page.getByTestId(`prices-${id}`)).toContainText(/\$\d/);
    await expect(page.getByTestId(`lane-quote-${id}`)).toContainText(/\d\.\d+ (ETH|POL)/);
    await expect(page.getByTestId(`pulse-${id}`)).toBeVisible();
  }
});
