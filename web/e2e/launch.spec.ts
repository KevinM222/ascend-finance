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
  await page.goto("/dashboard");
  await expect(page.getByTestId("feature-grid")).toContainText("launching soon");
  for (const id of [84532, 80002]) {
    await expect(page.getByTestId(`prices-${id}`)).toContainText(/\$\d/);
    await expect(page.getByTestId(`lane-quote-${id}`)).toContainText(/\d\.\d+ (ETH|POL)/);
    await expect(page.getByTestId(`pulse-${id}`)).toBeVisible();
  }
  await expect(page.getByText(/Connect a wallet to see your balances/).first()).toBeVisible();
});

test("landing: hero, live stats strip, feature tiles, primary CTA, utility-only wording @mobile", async ({ page }) => {
  await page.goto("/");
  const main = page.locator("main");
  await expect(main.getByRole("heading", { level: 1 })).toContainText(/Multichain DeFi tools/);
  await expect(main.getByTestId("cta-primary")).toBeVisible();
  for (const id of [84532, 80002]) {
    await expect(main.getByTestId(`stat-block-${id}`)).toContainText(/\d[\d,]{5,}/);
    await expect(main.getByTestId(`stat-price-${id}`)).toContainText(/\$\d/);
  }
  await expect(main.getByTestId("stat-lanes")).toContainText(/both open|paused|limited/);
  await expect(main.getByTestId("landing-tiles").getByRole("link")).toHaveCount(4);
  const text = await main.innerText();
  for (const re of BANNED) expect(text).not.toMatch(re);
  await main.getByTestId("cta-primary").click();
  await expect(page).toHaveURL(/\/dashboard$/);
});

test("mobile: every tab is reachable from the menu @mobile", async ({ page }) => {
  await page.goto("/");
  const menu = page.getByRole("button", { name: "Open menu" });
  if (!(await menu.isVisible())) test.skip(true, "inline nav on wide screens");
  await menu.click();
  const nav = page.getByRole("navigation", { name: "Mobile" });
  for (const label of ["Dashboard", "Swap", "Liquidity", "Stake", "Bridge", "Vault", "About"]) await expect(nav.getByRole("link", { name: label })).toBeVisible();
  await nav.getByRole("link", { name: "Vault" }).click();
  await expect(page).toHaveURL(/\/vault$/);
  await expect(page.getByRole("navigation", { name: "Mobile" })).toHaveCount(0);
});

test("legacy notice is slim, expands to the full wording, and stays dismissed for the session @mobile", async ({ page }) => {
  await page.goto("/swap");
  const note = page.getByRole("note");
  await expect(note).toContainText(/not the token used by this app/);
  await note.getByText("Details").click();
  await expect(note).toContainText(/never send tokens to anyone claiming to/);
  await note.getByRole("button", { name: "Dismiss legacy token notice" }).click();
  await expect(page.getByRole("note")).toHaveCount(0);
  await page.goto("/stake");
  await expect(page.getByRole("note")).toHaveCount(0);
  await page.getByRole("button", { name: "Show the legacy ASC token notice again" }).click();
  await expect(page.getByRole("note")).toBeVisible();
});

test("social preview meta and icons are present", async ({ page, request }) => {
  await page.goto("/");
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", /\/og\.jpg$/);
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute("content", "summary_large_image");
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", /Ascend Finance/);
  const og = await page.locator('meta[property="og:image"]').getAttribute("content");
  // og/icon URLs are absolute (metadataBase = production host); fetch the same paths from the server under test
  expect((await request.get(new URL(og!).pathname)).status()).toBe(200);
  for (const href of await page.locator('link[rel~="icon"], link[rel="apple-touch-icon"], link[rel="manifest"]').evaluateAll((els) => els.map((e) => (e as HTMLLinkElement).href)))
    expect((await request.get(new URL(href).pathname)).status(), href).toBe(200);
});

// Polygon Amoy contracts are published (see /deployments/80002.json). Only features that are actually usable
// there light up: the vault takes faucet USDC today; swap/stake wait for pool liquidity; the bridge waits for the Base side.
test("Amoy: vault form is live, bridge stays gated until the lane is linked", async ({ page }) => {
  await page.goto("/vault");
  await page.getByLabel("Network").selectOption("80002");
  await expect(page.getByTestId("launching-soon")).toHaveCount(0);
  await expect(page.locator("main").getByText("MOCK lending market", { exact: false }).first()).toBeVisible();
  await page.goto("/bridge");
  await page.getByLabel("Network").selectOption("80002");
  await expect(page.getByTestId("launching-soon")).toBeVisible();
  await expect(page.getByTestId("launch-reason")).toContainText(/Base Sepolia/);
  await expect(page.getByTestId("bridge-send")).toHaveCount(0);
});
