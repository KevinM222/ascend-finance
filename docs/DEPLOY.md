# Deploy, domains, and cut-over

Status as of 2026-12-05, evening ET (America/New_York): **cut-over is done.** `https://ascendfinance.technology` (and `www`, which redirects to it) and `https://ascend-finance-v2.vercel.app` serve the v2 app from Vercel. The old site is gone from the live domain: GitHub Pages is off and the `legacy/` folder and root `CNAME` were removed from `main`. It is preserved for reference only in git: tag `legacy-v1` and branch `legacy` (commit `71920b6`).

Vercel's production branch is `v2-rebuild`: pushing to it deploys to production. Keep `main` in sync through a PR from `v2-rebuild` (the local pre-push hook only allows pushing `v2-rebuild`, `v2-theme` and `v2-polish`).

## Wallet-popup header (Coinbase Smart Wallet)
`web/next.config.ts` sends `Cross-Origin-Opener-Policy: same-origin-allow-popups` (pinned by `web/test/security.test.ts`). Never use `same-origin`: it severs `window.opener`, and Coinbase's keys.coinbase.com popup then shows "This app doesn't support Coinbase Wallet… window.opener is inaccessible". Do not add a Cross-Origin-Embedder-Policy header either. `web/scripts/probe-coinbase-popup.mjs <url>` opens the real popup headlessly and reports the opener state.

## Smart-wallet notes (vault and swap)
A smart wallet simulates every call when it builds the user operation. If the call would revert, the wallet only shows "Transaction preview unavailable / failed to estimate gas for user operation". So the UI now simulates first (`useSimulateContract`) and explains the revert in plain words:
- Vault withdraw with no shares reverts `ERC4626ExceededMaxWithdraw`. Because of share/Aave rounding, `maxWithdraw` is typically 1 base unit below what was deposited, so typing the exact deposit into `withdraw()` also reverts. "Max withdraw" and the exact-deposit case redeem shares instead (`web/lib/vault.ts`).
- A swap that moves the pool price away from the Chainlink price beyond 3% reverts `OracleDeviation`. On Base Sepolia the USDC/WETH pool is tiny and sits above the oracle price, so USDC→WETH is blocked and WETH→USDC is allowed. Rebalancing the pool or re-seeding it at the oracle price needs owner transactions (not done).
- Regression coverage: `contracts/test/fork/SmartWalletFork.t.sol`, `web/test/vault.test.ts`, `web/test/swap.test.ts`, and the vault e2e in `web/e2e/app.spec.ts`.


## Base Sepolia pools (2026-12-05, evening ET)
The USDC/WETH pool was rebalanced to the Chainlink price and deepened so 1–5 USDC swaps stay inside the 3% oracle guard. An Aave-test-USDC/WETH pool (same USDC/USD feed) and an ASC/Aave-test-USDC pool (no ASC feed, so no price guard) were also seeded. The swap token list includes "USDC (Aave testnet)" on Base only. Details and transaction hashes are in the 2026-12-05 evening report.

## Original cut-over plan (executed)

Goal at Kevin's go: **both** `ascendfinance.technology` and `https://ascend-finance-v2.vercel.app` serve the same v2 app. The legacy site stays reachable at `https://legacy.ascendfinance.technology`.

## Current registrar and DNS (looked up 2026-12-03, not changed)
- **Registrar:** Namecheap, Inc. (IANA 1068). RDAP registration 2025-01-01, registrar expiration 2028-01-01. DNSSEC is on (`delegationSigned`).
- **DNS host:** Namecheap BasicDNS. Authoritative nameservers: `dns1.registrar-servers.com`, `dns2.registrar-servers.com`.
- **Panel:** Namecheap → Domain List → `ascendfinance.technology` → Advanced DNS.

Published records (do not edit until cut-over):

| Type | Host | Value | Role |
|---|---|---|---|
| A | `@` | `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153` | GitHub Pages apex |
| CNAME | `www` | `kevin222.github.io` | GitHub Pages www |
| MX | `@` | `eforward1`–`eforward5.registrar-servers.com` (priorities 10/15/20) | Namecheap email forwarding — **keep** |
| TXT | `@` | `v=spf1 include:spf.efwd.registrar-servers.com ~all` | SPF for that forwarding — **keep** |

Leave the nameservers on Namecheap. Moving them to Vercel DNS would require re-creating the MX/SPF records and re-provisioning DNSSEC. Only the A and `www` CNAME records (plus any Vercel verification TXT and the new `legacy` CNAME) need to change.

## Vercel records to add (exact values for this project, 2026-12-05)

`ascendfinance.technology` and `www.ascendfinance.technology` are already attached to Vercel project `ascend-finance-v2` (team `kevin-s-projects-bface346`) and **ownership is already verified** (the domain has been in the Vercel team since 2025-11-19). No `_vercel` TXT is required. Traffic still goes to GitHub Pages because Namecheap still has the old records.

Use **these** records, from `vercel domains verify` on this project. Do not invent values and do not use another project's targets.

| Type | Host | Value | Action |
|---|---|---|---|
| CNAME | `legacy` | `kevin222.github.io` | **Add first** (does not move the apex). Then the Pages custom domain can become `legacy.ascendfinance.technology`. |
| A | `@` | `216.150.1.1` | **Add** after the legacy hostname works. |
| A | `@` | `216.150.16.1` | **Add** (second apex address; both are required). |
| A | `@` | `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153` | **Delete all four** GitHub Pages addresses when adding the Vercel A records. |
| CNAME | `www` | `d30e1859ef342ee0.vercel-dns-016.com` | **Change** from `kevin222.github.io`. |
| MX | `@` | `eforward1`–`eforward5.registrar-servers.com` | **Leave untouched** (Namecheap email forwarding). |
| TXT | `@` | `v=spf1 include:spf.efwd.registrar-servers.com ~all` | **Leave untouched**. |

Vercel also lists fallbacks (`A 76.76.21.21`, `CNAME cname.vercel-dns.com`); do not use those unless the rank-1 records above fail to verify.

Namecheap may add a trailing dot on CNAME values; that is fine. **Do not add an AAAA** (Vercel does not serve custom domains over IPv6). **Do not change nameservers** (leave `dns1/dns2.registrar-servers.com`) and **leave DNSSEC on**. Moving nameservers to Vercel would require re-creating MX/SPF and re-provisioning DNSSEC.

## Cut-over steps

Already done (2026-12-05, ET):

1. Legacy preserved: tag `legacy-v1` and branch `legacy` at `71920b62b1e47c72ebe984939ac7ce3e1f2b3f05` (the pre-merge `main`).
2. GitHub Pages **source** switched to the `legacy` branch, path `/`. Custom domain is still `ascendfinance.technology`, HTTPS enforced, so the apex stayed up. This made merging PR #1 safe (replacing `main` no longer takes down Pages).
3. Domains `ascendfinance.technology` and `www.ascendfinance.technology` added to Vercel project `ascend-finance-v2` (www is a 308 redirect to the apex). Ownership already verified; no TXT challenge.
4. `NEXT_PUBLIC_SITE_URL=https://ascendfinance.technology` set for Production, Preview and Development (canonical OG / metadata URL). Takes effect on the next production deploy.

### Still required (Namecheap + Reown — we cannot log in)

DNS is **Namecheap BasicDNS** (registrar: Namecheap, Inc., IANA 1068; nameservers `dns1.registrar-servers.com` / `dns2.registrar-servers.com`; DNSSEC on). Panel: Namecheap → Domain List → `ascendfinance.technology` → **Advanced DNS**. There is no Namecheap access from this agent; do not guess other records.

**Do this in order:**

1. **Reown / WalletConnect allowlist** (Kevin, in [cloud.reown.com](https://cloud.reown.com) for project `71a251d467128883355bd9122ccaa273`), add if missing:
   - `https://ascendfinance.technology`
   - `https://www.ascendfinance.technology`
   - `https://ascend-finance-v2.vercel.app`
   - `https://ascend-finance-v2-kevin-s-projects-bface346.vercel.app`
   - `http://localhost:3000` (local dev)
   - Preview URLs are `https://ascend-finance-v2-<hash>-kevin-s-projects-bface346.vercel.app`. Add a wildcard if the dashboard supports one; otherwise add them as needed.
   Injected wallets (MetaMask, etc.) work without this list; WalletConnect / mobile wallet links will fail on the new domain until it is allowlisted.

2. **Namecheap — add the legacy hostname first** (does not move the apex):
   - Add CNAME, host `legacy`, value `kevin222.github.io`.
   - Tell the builder. Then: GitHub repo Settings → Pages: set the custom domain to `legacy.ascendfinance.technology` and keep HTTPS enforced. (A repo can have one custom domain; this drops `ascendfinance.technology` from Pages.) Confirm `https://legacy.ascendfinance.technology` loads the old site.

3. **Namecheap — short switch of the apex and www** (immediately after step 2):
   - Delete the four GitHub Pages **A** records on `@` (`185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`).
   - Add **A** `@` `216.150.1.1` and **A** `@` `216.150.16.1`.
   - Change **CNAME** `www` from `kevin222.github.io` to `d30e1859ef342ee0.vercel-dns-016.com`.
   - Leave MX, SPF, nameservers and DNSSEC untouched. Do not add AAAA.

4. Confirm:
   - `https://ascendfinance.technology` and `https://www.ascendfinance.technology` (308 to the apex) serve v2 (same app as `https://ascend-finance-v2.vercel.app`), including `/` and `/dashboard`.
   - `https://legacy.ascendfinance.technology` still serves the old static site.
   - DNSSEC still validates (`delv` or https://dnsviz.net).
   - Page source / share preview shows `og:url` under `https://ascendfinance.technology`.

5. After the merge, set the Vercel project **Production Branch** back to `main` (Root Directory stays `web`). Do not do this before `main` contains `web/`.

Rollback, if the apex is wrong after the DNS switch and before you are happy: put the four GitHub Pages A records and the `www` CNAME (`kevin222.github.io`) back, and point the Pages custom domain back at `ascendfinance.technology` (Pages source can stay the `legacy` branch).

### iPhone steps (Namecheap + Reown)

**Namecheap**

1. On the iPhone, open Safari and go to [https://www.namecheap.com](https://www.namecheap.com). Sign in (Use Face ID / password as usual).
2. Tap the menu, then **Domain List**. Tap `ascendfinance.technology`, then **Advanced DNS** (it may be under **Manage**).
3. First, only add the legacy host: tap **Add new record** → type **CNAME Record**, host `legacy`, value `kevin222.github.io`, TTL Automatic → the check / Save. Wait a couple of minutes, then tell the builder so the GitHub Pages domain can be switched. Do not change anything else yet.
4. After you have confirmed `https://legacy.ascendfinance.technology` loads (the builder will say when the Pages switch is done), go back to the same Advanced DNS page:
   - Find every **A Record** with host `@` (or blank) whose value starts with `185.199.` — there are four — and delete each one.
   - **Add new record** → **A Record**, host `@`, value `216.150.1.1` → Save.
   - **Add new record** → **A Record**, host `@`, value `216.150.16.1` → Save.
   - Find the **CNAME** with host `www`. Tap it and change the value from `kevin222.github.io` to `d30e1859ef342ee0.vercel-dns-016.com`. Save.
   - Scroll and check that the MX records and the SPF TXT record are still there. Do not add an AAAA record. Do not open Nameserver settings.
5. Wait 5–15 minutes (sometimes up to an hour). Then open Safari and visit `https://ascendfinance.technology` and `https://ascendfinance.technology/dashboard`. You should see the same v2 app as on the Vercel address, not the old “Stake ASC / Whitepaper” pages.

**Reown (WalletConnect)**

1. In Safari go to [https://cloud.reown.com](https://cloud.reown.com) and sign in.
2. Open the Ascend project (id `71a251d467128883355bd9122ccaa273`).
3. Find **Allowed domains** / **Allowed origins** (under the project’s AppKit / Domains settings).
4. Add, one at a time if the form requires it:
   - `https://ascendfinance.technology`
   - `https://www.ascendfinance.technology`
   - `https://ascend-finance-v2.vercel.app`
   - `https://ascend-finance-v2-kevin-s-projects-bface346.vercel.app`
   - `http://localhost:3000`
5. Save. You do not need a new project id.

## Vercel project settings (Git integration)

Vercel project `ascend-finance-v2` (team `kevin-s-projects-bface346`) is Git-connected to `KevinM222/ascend-finance`. Until 2026-12-04 it built from the **repo root**, so every Git push failed with "Couldn't find any `pages` or `app` directory" (the Next app lives in `web/`). CLI deploys worked because they were run from `web/`. Kevin got a failure email for each of those Git builds, including a production build of `main` (`71920b6`, the legacy static site) after the history rewrite.

**Current settings** (changed 2026-12-04, America/New_York; reversible, no DNS or Pages changes):

| Setting | Value | Why |
|---|---|---|
| Root Directory | `web` | Git and CLI builds start in the Next app. Framework preset stays **Next.js**; install and build commands stay on auto-detect (`npm install` / `next build`). |
| Production Branch | `v2-rebuild` until PR #1 is merged, then `main` | After the merge, `main` contains `web/` and should be Production again. Do not switch before the merge. |
| Ignored Build Step | skip if neither `app/` nor `web/app/` exists | Defence if any other branch without the Next app is pushed. Exit `1` continues the build, exit `0` skips it. The command is written so it works whether Vercel runs it from the repo root or from `web/`. |

### CLI deploys (from the repo root)

The project is linked at the **repository root** (`.vercel/` is gitignored). Because Root Directory is `web`, you must deploy from the repo root, not from `web/` (that would look for `web/web`). A root `.vercelignore` keeps `legacy/`, `contracts/`, and other non-app trees out of the upload.

```bash
# from the repository root
vercel deploy --yes --target preview --scope kevin-s-projects-bface346
vercel deploy --yes --prod --scope kevin-s-projects-bface346
```

### At merge time (PR #1), change this

After the cut-over steps in the section above are confirmed and PR #1 is merged, `main` will contain `web/` and should be Production again:

1. Project Settings → Git → **Production Branch** back to `main`.
2. Leave **Root Directory** = `web` and the Next.js framework preset as they are.
3. The Ignored Build Step can stay (it will keep building, because `web/app` exists on `main` after the merge) or be cleared.

Do not set the Production Branch back to `main` before the merge: a Git production build of today's `main` would fail or, worse, go live as an empty/non-Next tree.

## WalletConnect / Vercel env
`NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` is set on the Vercel project for **Production** and **Preview** (public Reown client ID, not a secret). Redeploy after any change; Next inlines `NEXT_PUBLIC_*` at build time.

## Testnet contracts
Deployed and linked on all seven chains (addresses, lane matrix and the `--skip-simulation --gas-estimate-multiplier 125` deploy note for Sepolia-family chains: `deployments/README.md`). Add a chain with `forge script script/Deploy.s.sol:DeployAscend --rpc-url <alias> --keystore ... --broadcast --skip-simulation --gas-estimate-multiplier 125`, then `ConfigureRemote` on every chain that shares a lane with it. `scripts/deploy-testnets.sh` is gated by a preflight that must pass on **both** chains before anything is broadcast (see README "Testnet deployment" for amounts) and is safe to re-run.

### Getting testnet funds (no Ascend account needed)
| Need | Source | Requirements (checked 2026-12-04) |
|---|---|---|
| Base Sepolia ETH | ethfaucet.com | Address form, 0.1 ETH (per its page). Its exact checks (captcha, limits) load in-browser and were not verified. |
| Base Sepolia ETH | Coinbase CDP faucet (portal.cdp.coinbase.com) | Coinbase sign-in; up to 0.1 ETH / 24h. |
| Base Sepolia ETH | thirdweb, QuickNode, Alchemy, GetBlock faucets | Wallet connect or account, and most require a mainnet balance (e.g. GetBlock 0.005 ETH on Base mainnet). |
| Base Sepolia ETH | Bridge from Ethereum Sepolia (official Base bridge) | Needs Sepolia ETH (e.g. sepolia-faucet.pk910.de PoW faucet, no sign-in). |
| Polygon Amoy POL | faucet.polygon.technology | Polygon faucet; small daily amounts. |
| LINK (optional) | faucets.chain.link | Only needed for LINK-fee mode. |
| Any of the above | Kevin's own testnet wallet | Fastest: send directly to the deployer address. |
| Amoy POL when faucets are rate-limited | Ethereum Sepolia ETH → Uniswap V3 swap to Sepolia POL → Polygon **Plasma `DepositManager.depositERC20ForUser`** (the PoS `RootChainManager` has no POL mapping on Sepolia) | Worked on 2026-12-05 when two POL faucets locked the address for 24 h. Testnet only; amounts are small. |
| LINK on Base Sepolia | faucets.chain.link | Needed only for LINK-fee mode; 25 LINK covers hundreds of bridges. |
