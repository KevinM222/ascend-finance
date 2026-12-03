# Ascend Finance — Repo Review & Roadmap (v2 rebuild)

_Review date: 2026-12-03. Reviewed `KevinM222/ascend-finance@main` (669 commits, 2024-12-20 → 2025-08-21)._

## (a) Repo file map (existing, legacy v1)

| Path | What it is |
|---|---|
| `index.html` / `index.js` / `styles.css` | Landing page (GitHub Pages). Ethers v5 UMD from CDN, MetaMask connect, ASC balance/price, "Swap on SushiSwap" button. |
| `Staking.html` / `Staking.js` / `Staking.css` | ASC staking UI (lock periods, claim, reinvest). |
| `dex.html` / `dex.js` / `dex-styles.css` | DEX UI for `ModularDEX` (Sepolia). Nav link currently commented out. |
| `roadmap.html` / `roadmap.css` | Timeline 2024 → 2031. |
| `whitepaper.html` / `whitepaper.css` | Whitepaper (intro, problem, solution, tokenomics, governance, tech stack, team). |
| `utils.js` | Shared front-end helpers. |
| `AscTokenABI.json`, `AscStakingABI.json`, `dexABI.json`, `Ascend.json` | ABIs + a JSON description of an "EssentialToken" (pausable, blacklist, owner-mint). |
| `AscendDEX/` | Hardhat (yarn 4) project: `contracts/` (`AscendDEX_Modular_v2.sol`, `AscStaking.sol`, `AscRewards.sol`, `AscSale.sol`, `AscTreasury.sol`, `Treasury.sol`, `Governance.sol`, `TestASC.sol`, mocks), `scripts/` (deploy/fund/mint), `test/` (3 Mocha tests), `deployments/sepolia.json`. |
| `test/Lock.js` | Hardhat sample test (unused). |
| Images | `logo.webp`, `background.webp`, `DEX_background.webp`, `Staking_background.webp`, `rocket.png`, favicons (`favicon_io/`, `favicon_io.zip`). |
| `CNAME` | `ascendfinance.technology` |
| ⚠ `Chat_Transcript_01_Jan_2025.pdf`, `namecheap-order-160198982.pdf` | Personal docs committed to a **public** repo — recommend Kevin reviews/removes (not touched). |

Live ASC token referenced by the site: **Polygon PoS mainnet `0x4456b0f017f6bf9b0aa7a0ac3d3f224902a1937a`** (and a Sepolia test ASC `0xE6D3…B923`).

## (b) Reusable vs. needs rewrite

**Reuse**
- Brand assets (logo, backgrounds, favicons), palette, page/tab structure, copy skeleton of whitepaper/roadmap (after a utility-language rewrite).
- Concepts: modular DEX with Chainlink price feeds, ASC staking, multichain via Chainlink, POL/WPOL naming (already used).
- Constant-product swap math idea from `ModularDEX` (`_getAmountOut`, 0.3% fee) as a reference only.

**Rewrite (security / non-custodial / language)**
- `ModularDEX`: owner can change fee, fee recipient, treasury, token registry and price feeds at will; no LP share token (liquidity tracked only as reserves — removeLiquidity isn't per-provider); string-keyed tokens; unchecked `transfer`; no slippage/deadline; oracle not staleness-checked; OZ v4 APIs.
- `AscStaking`: hard-coded APY tiers paid from the contract's own balance (yield-promise framing, insolvency risk).
- `AscSale`, `AscTreasury`, `Treasury`, `Governance`: owner/dev can withdraw all funds; `AscTreasury.autoStake` sends POL to `0xdead`; `Governance.withdraw` is owner-only arbitrary transfer → **custodial; drop**.
- "EssentialToken" spec (owner mint, pause, blacklist) → custodial controls; replace with fixed-supply, no-blacklist ASC.
- Frontend: static HTML + ethers v5 CDN, auto MetaMask only → rebuild as Next.js App Router + TS + wagmi/viem + Tailwind.
- Whitepaper/staking copy uses "passive income", "share of trading fees", APY → rewrite to utility-only language.

## (c) Site, theme

- **URL:** https://ascendfinance.technology (GitHub Pages, `KevinM222/ascend-finance` main branch, status "built"; last deploy 2025-08-21). No Vercel deployment found for it.
- **Palette** (from CSS + logo):
  - Logo gradient: cyan `#34DADB` → aqua `#86FFFD` → mint `#7CE1A1` / `#B9FDD4`, metallic silver-sage `#D8E2C1` arrow.
  - Dark surfaces: charcoal `#242E38`, deep navy `#08141E`, slate `#68746E`.
  - Staking page accents: magenta `#FF00FF`, electric cyan `#00EEFF` (`#0ef`), neon green `#00FF80`, violet `#8A2BE2`, on a crimson/blue nebula background.
  - DEX page: teal `#00FFCC` / `#00CC99`, blue `#0099FF`, orange `#FF6600`.
  - Landing buttons: Bootstrap blue `#007BFF` / `#0056B3`, success `#28A745`, danger `#D31125`, info `#17A2B8`; nav bar `rgba(242,249,246,0.8)`.
- **Fonts:** Arial / Helvetica (site-wide), Poppins (staking page).
- **Logo/mark:** circular ring with a cyan→mint gradient and three small dots (top, left, right), framing a metallic "A"/upward-arrow chevron with three vertical bars rising inside — on a dark charcoal tile. Tagline: _"Your Launchpad to the Future of Finance"_.
- **Tabs/pages:** Home · Roadmap · Whitepaper · Stake ASC · ASC Token (PolygonScan link) · Decentralized Exchange (hidden). Whitepaper sections: Introduction, Problem Statement, Solution, Technology Stack, Tokenomics, Governance Model, Staking & Rewards, Roadmap, Meet the Team, References.

**v2 theme decision:** dark navy/charcoal base (`#08141E`/`#242E38`), primary gradient cyan `#34DADB` → mint `#7CE1A1`, accent `#86FFFD`; drop Bootstrap blue and neon magenta; font Inter (UI) with Poppins for headings (keeps continuity).

## (d) Implementation roadmap

Work lives alongside the legacy site: `contracts/` (Foundry), `web/` (Next.js), `docs/`. Legacy files stay untouched until Kevin decides on cut-over.

1. **Foundations** — Foundry project, OZ v5.1, Chainlink CCIP/Data Feeds libs, NetworkConfig (Base Sepolia 84532 / Polygon Amoy 80002 only; scripts refuse mainnet). ✅ started
2. **Oracle** — `PriceFeedConsumer` (positive answer, complete round, staleness = heartbeat+buffer, optional L2 sequencer feed). ✅
3. **ASC token (v2, testnet)** — fixed-supply ERC-20 + ERC20Permit + ERC20Votes (for limited technical governance); no mint after deploy, no pause, no blacklist. CCIP-compatible via BurnMint pool on the non-home chain + LockRelease pool on home chain (CCIP 2.0 token pools with rate limits).
4. **Fee-discount utility** — DEX reads staked-ASC tiers to lower the swap fee (utility, not payment).
5. **Staking** — stake own ASC, withdraw anytime (or optional user-chosen lock), rewards streamed from protocol-fee accrual / programmatic distribution (Synthetix-style `rewardPerToken`), no fixed APY, no admin withdrawal of staked principal.
6. **Modular DEX** — constant-product pairs with ERC-20 LP shares, slippage + deadline, Chainlink price-deviation guard; fee bounded by immutable max; fee share routed to staking distributor.
7. **Non-custodial vault + CCIP messenger** (already built: ERC-4626 vault, position mirroring Base↔Polygon).
8. **Cross-chain ASC** — CCIP token pool deploy/config scripts, rate-limit config, `AscBridge` helper UI path (router `ccipSend` direct from user).
9. **Limited technical governance** — Timelock + Governor restricted to a whitelist of parameter setters (fee within bounds, add pair, rate limits); cannot touch user balances.
10. **Tests** — unit + integration (CCIPLocalSimulator) + fork tests (Base Sepolia / Amoy, skipped without RPC env).
11. **Frontend** — Next.js App Router + TS + wagmi v2 + viem + Tailwind: connect (user action only), Base/Polygon network switch, Dashboard, Swap/Liquidity, Stake, Bridge, Vault, disclaimers; Vitest tests.
12. **Docs** — README, ARCHITECTURE, DECISIONS, deploy runbook. Deployment only after Kevin's explicit approval.
