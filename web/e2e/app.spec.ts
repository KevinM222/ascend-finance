import { encodeFunctionData } from "viem";
import { test, expect, connect, approveAndRun, rowNumber, anvil, BANNED, DEV } from "./fixtures";

const PAGES = ["/", "/dashboard", "/portfolio", "/swap", "/liquidity", "/stake", "/bridge", "/vault", "/about"];

test.describe.configure({ mode: "serial" });

test("utility-only wording on every rendered page @mobile", async ({ page }) => {
  for (const p of PAGES) {
    await page.goto(p);
    await expect(page.locator("main")).toBeVisible();
    const text = await page.locator("body").innerText();
    for (const re of BANNED) expect(text, `${re} on ${p}`).not.toMatch(re);
  }
});

test("onboarding + status dashboard before and after connecting", async ({ wallet: page }) => {
  await page.goto("/dashboard");
  await expect(page.getByTestId("get-started")).toContainText("Connect a wallet");
  await expect(page.getByText(/Connect a wallet to see your balances/).first()).toBeVisible();
  await connect(page);
  await expect(page.getByText(/live · block \d+/).first()).toBeVisible();
  await expect(page.getByTestId("feature-grid")).toContainText("live on Base & Polygon");
  await expect(page.getByTestId("wallet-84532").or(page.getByTestId("wallet-80002"))).toContainText(/USDC/);
  await expect(page.locator("main").getByRole("heading", { name: "Polygon Amoy", exact: true })).toBeVisible();
  await expect(page.locator("main").getByRole("heading", { name: "Base Sepolia", exact: true })).toBeVisible();
  await expect(page.locator("main").getByText("ASC supply on this chain").first()).toBeVisible();
});

test("stake and unstake ASC", async ({ wallet: page }) => {
  await page.goto("/stake");
  await connect(page);
  const main = page.locator("main");
  await expect.poll(() => rowNumber(page, "Staked ASC")).toBeGreaterThan(0); // seeded by DemoFlows
  const before = await rowNumber(page, "Staked ASC");
  await main.getByPlaceholder("ASC amount").fill("25");
  await approveAndRun(page, /^Stake$/);
  await expect(main.getByText(/Confirmed on Polygon Amoy/).first()).toBeVisible();
  await expect.poll(() => rowNumber(page, "Staked ASC")).toBe(before + 25);
  await main.getByPlaceholder("ASC amount").fill("5");
  await main.getByRole("button", { name: "Unstake" }).click();
  await expect.poll(() => rowNumber(page, "Staked ASC")).toBe(before + 20);
});

test("swap ASC -> WPOL with quote, min-received and explorer link", async ({ wallet: page }) => {
  await page.goto("/swap");
  await connect(page);
  const main = page.locator("main");
  await main.getByLabel("Token in").selectOption({ label: "ASC" });
  await main.getByLabel("Token out").selectOption({ label: "WPOL" });
  await main.getByPlaceholder("0.0").first().fill("1000");
  await expect(main.getByText(/Minimum received/)).toBeVisible();
  await approveAndRun(page, /^Swap$/);
  await expect(main.getByText(/Confirmed on Polygon Amoy/).first()).toBeVisible();
  await expect(main.getByRole("link", { name: "View on explorer" }).first()).toHaveAttribute("href", /amoy\.polygonscan\.com\/tx\/0x/);
  // the swap hash is remembered in this browser, and the Portfolio checklist ticks "first swap" after verifying the receipt on-chain
  const log = await page.evaluate(() => JSON.parse(localStorage.getItem("ascend.activity.v1") ?? "[]"));
  expect(log.some((e: { kind: string; chainId: number }) => e.kind === "swap" && e.chainId === 80002)).toBe(true);
  await page.locator("header").getByRole("link", { name: "Portfolio", exact: true }).first().click();
  await expect(page.getByTestId("pf-chain-80002")).toHaveAttribute("data-state", "ok", { timeout: 60_000 });
  await expect(page.getByTestId("step-swap")).toHaveAttribute("data-done", "true", { timeout: 60_000 });
  await expect(page.getByTestId("pf-chain-80002")).toContainText("ASC");
});

// Regression for the "deposit worked, withdraw did not" report (Coinbase smart wallet): withdraw with no
// vault balance must be blocked with an explanation (not sent), and after a deposit, typing the deposited
// amount (which is 1 base unit above maxWithdraw) must still exit cleanly via the redeem path.
test("vault on Base Sepolia: no-balance withdraw is explained; deposit then withdraw the full amount", async ({ wallet: page }) => {
  const FAUCET = "0xD9145b5F45Ad4519c7ACcD6E0A4A82e83bB8A6Dc";
  const AAVE_USDC = "0xba50Cd2A20f6DA35D788639E581bca8d0B5d4D5f";
  const data = encodeFunctionData({
    abi: [{ type: "function", name: "mint", stateMutability: "nonpayable", inputs: [{ name: "token", type: "address" }, { name: "to", type: "address" }, { name: "amount", type: "uint256" }], outputs: [{ type: "uint256" }] }],
    functionName: "mint",
    args: [AAVE_USDC, DEV, 1_000n * 10n ** 6n],
  });
  await anvil("eth_sendTransaction", [{ from: DEV, to: FAUCET, data }], 84532);
  await page.goto("/vault");
  await connect(page, 84532);
  const main = page.locator("main");
  await expect(main.getByRole("button", { name: "Max withdraw" })).toBeVisible();
  await main.getByPlaceholder("USDC amount").fill("100");
  await expect(main.getByText(/no vault balance yet/i).first()).toBeVisible();
  await expect(main.getByRole("button", { name: "Withdraw", exact: true })).toBeDisabled();
  await approveAndRun(page, /^Deposit$/);
  await expect(main.getByText(/Confirmed on Base Sepolia/).first()).toBeVisible();
  await expect.poll(() => rowNumber(page, "Withdrawable now")).toBeGreaterThan(99.99);
  // Full amount typed exactly as deposited: this is the input that used to revert.
  await main.getByPlaceholder("USDC amount").fill("100");
  const withdraw = main.getByRole("button", { name: "Withdraw", exact: true });
  await expect(withdraw).toBeEnabled();
  await withdraw.click();
  await expect.poll(() => rowNumber(page, "Withdrawable now")).toBeLessThan(0.01);
});

test("swap shows balance, pool depth and price impact before the wallet is asked", async ({ wallet: page }) => {
  await page.goto("/swap");
  await connect(page);
  const main = page.locator("main");
  await main.getByLabel("Token in").selectOption({ label: "ASC" });
  await main.getByLabel("Token out").selectOption({ label: "WPOL" });
  await main.getByPlaceholder("0.0").first().fill("1000");
  await expect(main.getByText(/Balance: .* ASC/)).toBeVisible();
  await expect(main.getByText(/Pool depth \(ASC \/ WPOL\)/)).toBeVisible();
  await expect(main.getByText("Price impact")).toBeVisible();
});

test("add and remove liquidity (ratio auto-filled)", async ({ wallet: page }) => {
  await page.goto("/liquidity");
  await connect(page);
  const main = page.locator("main");
  await main.getByLabel("Token A").selectOption({ label: "ASC" });
  await main.getByLabel("Token B").selectOption({ label: "WPOL" });
  await main.getByLabel("Amount ASC").fill("100");
  await expect(main.getByLabel("Amount WPOL")).not.toHaveValue("");
  await approveAndRun(page, /^Add liquidity$/);
  await expect(main.getByText(/Confirmed on Polygon Amoy/).first()).toBeVisible();
  await main.getByRole("button", { name: "Use max" }).click();
  await main.getByRole("button", { name: /^Remove liquidity$/ }).click();
  await expect(main.getByText(/Confirmed on Polygon Amoy/).nth(1)).toBeVisible();
});

test("bridge: native fee by default, LINK option, summary, then send", async ({ wallet: page }) => {
  await page.goto("/bridge");
  await connect(page);
  const main = page.locator("main");
  await expect(main.getByTestId("fee-native")).toHaveAttribute("aria-checked", "true");
  await main.getByTestId("bridge-amount").fill("10");
  const summary = main.getByTestId("bridge-summary");
  await expect(summary).toContainText("You'll receive on Base");
  await expect(summary).toContainText("10 ASC");
  await expect(summary).toContainText(/CCIP fee \(paid by you\)\s*[\d.]+ POL/);
  await expect(summary).toContainText(/Estimated arrival\s*about 20–30 min/);
  await expect(summary).toContainText(/Bridge capacity right now/);
  // LINK option: dev account has no LINK on the fork -> clear blocker
  await main.getByTestId("fee-link").click();
  await expect(summary).toContainText(/[\d.]+ LINK/);
  await expect(main.getByTestId("bridge-blocker")).toContainText(/Not enough LINK/);
  // back to native and send
  await main.getByTestId("fee-native").click();
  await approveAndRun(page, /^Bridge to Base$/);
  await expect(main.getByText(/Confirmed on Polygon Amoy/).first()).toBeVisible();
  await expect(main.getByRole("link", { name: "Track on CCIP Explorer" })).toHaveAttribute("href", /ccip\.chain\.link\/tx\/0x/);
  await expect(main.getByText(/should arrive on Base Sepolia/)).toBeVisible();
});

test("bridge blocks amounts above the rate limit", async ({ wallet: page }) => {
  await page.goto("/bridge");
  await connect(page);
  await page.locator("main").getByTestId("bridge-amount").fill("200000");
  await expect(page.getByTestId("bridge-blocker")).toContainText(/rate-limit/);
  await expect(page.getByTestId("bridge-send")).toBeDisabled();
});

test("network switch prompt when the wallet is on an unsupported chain", async ({ wallet: page }) => {
  await page.goto("/swap");
  await connect(page);
  await page.evaluate(() => (window as unknown as { ethereum: { __setChain: (n: number) => void } }).ethereum.__setChain(1));
  await expect(page.locator("main").getByText(/Your wallet is on an unsupported network/)).toBeVisible();
  await page.getByTestId("switch-84532").click();
  await expect(page.locator("main").getByText(/Your wallet is on an unsupported network/)).toHaveCount(0);
  await expect(page.getByLabel("Network", { exact: true })).toHaveValue("84532");
});

test("mobile layout: nav scrolls, no horizontal overflow @mobile", async ({ page }) => {
  for (const p of PAGES) {
    await page.goto(p);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `horizontal overflow on ${p}`).toBeLessThanOrEqual(1);
  }
});
