import { defineConfig, devices } from "@playwright/test";
import { readFileSync, existsSync } from "node:fs";

// e2e runs against anvil forks prepared by `npm run e2e:forks` (writes e2e/.deployments/e2e.env).
const envFile = "e2e/.deployments/e2e.env";
const forkEnv: Record<string, string> = existsSync(envFile)
  ? Object.fromEntries(readFileSync(envFile, "utf8").trim().split("\n").map((l) => l.split("=") as [string, string]))
  : {};
const PORT = Number(process.env.E2E_PORT ?? 3100);

export default defineConfig({
  testDir: "e2e",
  timeout: 120_000,
  expect: { timeout: 30_000 },
  workers: 1, // tests share one fork state
  fullyParallel: false,
  reporter: [["list"]],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: "retain-on-failure",
    launchOptions: { args: ["--disable-dev-shm-usage"], ...(process.env.E2E_CHROME ? { executablePath: process.env.E2E_CHROME } : {}) },
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] }, testIgnore: /(launch|live)\.spec/ },
    { name: "mobile", use: { ...devices["Pixel 7"] }, grep: /@mobile/, testIgnore: /(launch|live)\.spec/ },
    // Pre-launch state: a normal build with NO Ascend addresses, reading live public testnets
    // (`npm run e2e:launch`, server URL in E2E_LAUNCH_URL).
    ...(process.env.E2E_LIVE_URL
      ? [{ name: "live", testMatch: /live\.spec/, use: { ...devices["Desktop Chrome"], baseURL: process.env.E2E_LIVE_URL } }]
      : []),
    ...(process.env.E2E_LAUNCH_URL
      ? [
          { name: "launch-desktop", testMatch: /launch\.spec/, use: { ...devices["Desktop Chrome"], baseURL: process.env.E2E_LAUNCH_URL } },
          { name: "launch-mobile", testMatch: /launch\.spec/, grep: /@mobile/, use: { ...devices["Pixel 7"], baseURL: process.env.E2E_LAUNCH_URL } },
        ]
      : []),
  ],
  webServer: process.env.E2E_LAUNCH_URL || process.env.E2E_LIVE_URL ? undefined : {
    // Without E2E_REUSE, build + start via e2e/rebuild.sh-equivalent steps (restores tsconfig after build).
    command: `cp tsconfig.json /tmp/ascend-tsconfig.bak && NEXT_DIST_DIR=.next-e2e npx next build; s=$?; cp /tmp/ascend-tsconfig.bak tsconfig.json; [ $s -eq 0 ] && NEXT_DIST_DIR=.next-e2e npx next start -p ${PORT}`,
    url: `http://127.0.0.1:${PORT}`,
    timeout: 600_000,
    reuseExistingServer: !!process.env.E2E_REUSE,
    env: { ...forkEnv, NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID: "" },
  },
});
