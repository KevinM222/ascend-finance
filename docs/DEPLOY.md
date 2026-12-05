# Deploy, domains, and cut-over

Status as of 2026-12-03 (America/New_York). **Nothing in this file has been executed against DNS, GitHub Pages, or `main`.** PR #1 stays open until Kevin gives an explicit go.

## Live destinations today
| URL | What it serves | Notes |
|---|---|---|
| https://ascendfinance.technology | **Legacy** static site (GitHub Pages, `main` root) | Apex A records point at GitHub Pages. Leave this alone until cut-over. |
| https://www.ascendfinance.technology | Same legacy site | `www` is a CNAME to `kevin222.github.io`. |
| https://ascend-finance-v2.vercel.app | **v2** (this rebuild) | Public production alias of Vercel project `ascend-finance-v2`. Kevin is using this while building. |
| Preview deployments of that project | **v2** | Behind Vercel Authentication (sign-in required). |

**Compliance note (finding W-1):** the legacy pages still served at the apex (`Staking.html`, `dex.html`, `whitepaper.html`) carry pre-v2 wording that v2 removed on purpose ("Earn Rewards by Staking ASC", 2%–20% APY lock tiers, "passive income"), and they point at the old owner-custodial v1 contracts. They are on `main`, which this branch must not change. Cut-over removes them from the apex; if the cut-over is delayed, the minimum safe step is a small commit on `main` that deletes or replaces those three pages (Kevin's call).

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

## Vercel records to add (copy from the dashboard, do not invent)
When the domain is added to project `ascend-finance-v2` (team `kevin-s-projects-bface346`), Vercel Settings → Domains shows the exact values for **this** project. Use those, not a blog post and not another project's values. As of late 2026 Vercel typically wants:

- Apex (`@`): one **A** record to the IPv4 address shown in that panel (commonly `76.76.21.21`, but some projects get a different anycast address such as `216.198.79.1`).
- `www`: a **CNAME** to the project-specific target shown in the panel (often `….vercel-dns-017.com` or similar). Do not reuse the old generic `cname.vercel-dns.com` unless the panel still shows it.
- A verification **TXT** at `_vercel` (or whatever the panel prints) if Vercel asks for it.

Namecheap can also do an ALIAS/`ANAME` at the apex. Prefer the A record Vercel displays unless the dashboard fails to verify.

**Do not add an AAAA** pointing the custom domain at Vercel (Vercel does not serve custom domains over IPv6). There is no AAAA on the apex today.

## Cut-over steps (execute only when Kevin says go)
Do these in order so the apex is never left with no working host, and so merging PR #1 cannot take down the old site.

1. **Reown / WalletConnect allowlist** (Kevin, in [cloud.reown.com](https://cloud.reown.com) for project `71a251d467128883355bd9122ccaa273`):
   - `https://ascendfinance.technology`
   - `https://www.ascendfinance.technology`
   - `https://ascend-finance-v2.vercel.app`
   - `https://ascend-finance-v2-kevin-s-projects-bface346.vercel.app`
   - `http://localhost:3000` (local dev)
   - Preview URLs are `https://ascend-finance-v2-<hash>-kevin-s-projects-bface346.vercel.app`. Add a wildcard if the dashboard supports one; otherwise add them as needed.
2. **Add domains in Vercel** (project `ascend-finance-v2`, Production): `ascendfinance.technology` and `www.ascendfinance.technology`. Assign them to Production. Copy the A, CNAME, and any TXT values. Add the `_vercel` TXT in Namecheap first if requested, and wait until Vercel can issue the certificate.
3. **Create the legacy hostname first**, before moving the apex:
   - Namecheap: CNAME host `legacy`, value `kevin222.github.io.` (trailing dot if the form asks).
   - Do **not** change the GitHub Pages custom domain yet.
4. **Short, coordinated switch** (apex will move off GitHub Pages here):
   1. GitHub repo Settings → Pages: set the custom domain to `legacy.ascendfinance.technology` and keep HTTPS enforced. (A repo can have one custom domain; this drops `ascendfinance.technology` from Pages.)
   2. Immediately in Namecheap Advanced DNS:
      - Delete the four GitHub Pages **A** records on `@`.
      - Add the Vercel **A** record on `@`.
      - Change **CNAME** `www` from `kevin222.github.io` to the Vercel `www` target.
      - Leave MX and SPF untouched.
   3. Confirm:
      - `https://ascendfinance.technology` and `https://www.ascendfinance.technology` serve v2 (same app as `https://ascend-finance-v2.vercel.app`).
      - `https://legacy.ascendfinance.technology` still serves the old static site.
      - DNSSEC still validates (`delv` or https://dnsviz.net).
5. **Only after step 4 is confirmed, merge PR #1.** Merging earlier would replace the `main` root (what Pages still serves today) with the v2 layout and take the live Pages site down. After the merge:
   - GitHub Pages source must be changed from `/` (root) to the `/legacy` folder on `main`, because that is where the old site lives on this branch.
   - Confirm `https://legacy.ascendfinance.technology` still loads.
   - Do not delete the Vercel production alias; both the apex and `ascend-finance-v2.vercel.app` should keep serving v2.

Rollback, if needed before the merge: put the four GitHub Pages A records and the `www` CNAME back, and point the Pages custom domain back at `ascendfinance.technology`.

## Vercel project settings (Git integration)

Vercel project `ascend-finance-v2` (team `kevin-s-projects-bface346`) is Git-connected to `KevinM222/ascend-finance`. Until 2026-12-04 it built from the **repo root**, so every Git push failed with "Couldn't find any `pages` or `app` directory" (the Next app lives in `web/`). CLI deploys worked because they were run from `web/`. Kevin got a failure email for each of those Git builds, including a production build of `main` (`71920b6`, the legacy static site) after the history rewrite.

**Current settings** (changed 2026-12-04, America/New_York; reversible, no DNS or Pages changes):

| Setting | Value | Why |
|---|---|---|
| Root Directory | `web` | Git and CLI builds start in the Next app. Framework preset stays **Next.js**; install and build commands stay on auto-detect (`npm install` / `next build`). |
| Production Branch | `v2-rebuild` (was `main`) | Until PR #1 is merged, `main` is still the old static site and must not create Production deployments (or overwrite `https://ascend-finance-v2.vercel.app`). Pushes to `v2-rebuild` are Production. |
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
Deployed and linked on both chains (addresses: `deployments/README.md`). `scripts/deploy-testnets.sh` is gated by a preflight that must pass on **both** chains before anything is broadcast (see README "Testnet deployment" for amounts) and is safe to re-run.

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
