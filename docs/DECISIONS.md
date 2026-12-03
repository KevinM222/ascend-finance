# Ascend Finance v2 — Decisions log

Ambiguous choices made during the v2 build. "Kevin (2026-12-03)" marks items Kevin decided; remaining open items are listed at the end.

| ID | Decision | Why | Status |
|---|---|---|---|
| D-01 | v2 **replaces** the legacy static site. Work lands on branch `v2-rebuild` with a PR to `main`; the legacy site is moved to `legacy/` in its own commit. `web/` deploys to a Vercel **preview** only; no DNS/domain change. | Kevin: "We will replace old with new." Merging the PR changes what GitHub Pages serves, so DNS cut-over to Vercel should happen together with the merge. | Kevin (2026-12-03). Merge + DNS = Kevin's go |
| D-02 | Foundry, Solidity **0.8.24**, OZ **v5.1**, Chainlink CCIP contracts via `chainlink-local v0.2.5` (bundled `chainlink-ccip`, `@chainlink/contracts-ccip` 1.6.0). `evm_version = cancun`. | Matches the CCIP pool pragma. Cancun: both testnets support it, and the fork tests run against live contracts that use PUSH0 and later opcodes, which fail under `paris`. | Done |
| D-03 | **New testnet ASC (v2)**. The legacy ASC on Polygon PoS mainnet (`0x4456b0f017f6bf9b0aa7a0ac3d3f224902a1937a`) is left untouched and is not referenced by any v2 contract. The site shows a legacy-token notice. | The legacy token has owner mint, pause and blacklist, which conflicts with the non-custodial rules. v2 is testnet-only. | Kevin (2026-12-03) |
| D-04 | ASC home chain = **Polygon Amoy**: the full initial supply of **10M** is minted there, with a 100M per-chain cap. Base Sepolia starts at 0. | | Kevin (2026-12-03) approved |
| D-05 | CCIP **BurnMint pools on both chains** (no LockRelease). | LockRelease pools let a "rebalancer" withdraw locked liquidity, which is a custodial risk. | Done |
| D-06 | CCIP token pools are Chainlink's `BurnMintTokenPool`, **imported as a dependency, never copied** (BUSL-1.1 + CCIP use grant). Ascend's own code is MIT. See LICENSING.md. | Don't reinvent bridge security. | Kevin (2026-12-03). Mainnet use to be confirmed with Chainlink |
| D-07 | **Testnet owner = fresh deployer wallet.** `script/Handoff.s.sol` moves ownership of ASC, DEX, staking, pool and messenger, plus the CCIP registry admin, to the **TimelockController**. Proposers are a **Safe multisig** and the **Governor**; executor is open; the deployer renounces every role. **Mainnet: Safe + timelock ownership is mandatory before launch.** See OWNERSHIP.md. | A single key is fine for testnet bring-up but not for mainnet. Rehearsed end-to-end on an Amoy fork. | Kevin (2026-12-03) |
| D-08 | Rate limits: 100,000 ASC bucket, refill ≈ 100,000 ASC/day per direction. | | Kevin (2026-12-03) approved |
| D-09 | Staking rewards are **fee-only**: multi-token streaming fed permissionlessly by `AscendDEX.distributeFees`. No minted emissions, no schedule, no target rate. | Emissions or a target rate would turn staking into a yield product and invite security/investment framing. Fee-only keeps ASC staking a usage feature: it unlocks fee discounts and lets stakers receive whatever fees the protocol actually collected, which can be zero. | Kevin (2026-12-03) |
| D-10 | Fee discount tiers: ≥1k ASC staked → 10% off the swap fee, ≥10k → 25%, ≥100k → 50%. The stake must be ≥24h old. | Prevents flash-stake discount farming. | Kevin (2026-12-03) approved |
| D-11 | DEX: a single contract with x·y=k pools. | Simple and auditable. | Done (transferable LP tokens: later) |
| D-11a | DEX fees: 0.30% (max 1%); the protocol share is 1/6 of the fee (max 50%). | | Done |
| D-11b | DEX LP shares are internal, not ERC-20; the first LP's 1,000 shares are locked. | | Done |
| D-11c | DEX swaps: fee-on-transfer tokens are rejected; slippage and deadline checks on every action. | | Done |
| D-12 | Oracle guard compares the pool's post-swap spot price to Chainlink. It reverts only if deviation > 3% **and** the swap moves the price further away. | Protects against manipulated pools without freezing them. | Done |
| D-13 | **POL/USD on Amoy** is derived as LINK/USD ÷ LINK/POL in `CrossRatePriceFeedConsumer`. Chainlink labels the second feed "LINK/MATIC"; MATIC is POL's legacy name. Each leg is staleness-checked, the result is staleness-checked as the older leg, and the derived price is used for WPOL. The old MATIC/USD feed on Amoy reverts and is not used. The UI uses POL/WPOL everywhere. | Kevin: use a live feed if one is fresh. LINK/USD (heartbeat 120s) and LINK/MATIC (heartbeat 3600s) are live: on 2026-12-03 the fork test read POL ≈ $0.068. | Kevin (2026-12-03) |
| D-14 | Governance: OZ Governor + Timelock on a timestamp clock. | "Limited technical governance only". | Kevin (2026-12-03) approved |
| D-14a | Governance parameters: **4% quorum, 10k ASC proposal threshold, 2-day timelock**, 1-day voting delay, 5-day vote. | | Kevin (2026-12-03) approved |
| D-14b | Governance scope: an **immutable allowlist** of bounded parameter setters; proposals cannot send value. Governance runs per chain. | | Kevin (2026-12-03) approved |
| D-15 | **The USDC vault supplies to Aave v3.** ERC-4626 with no owner/admin; it holds aTokens; `maxWithdraw` reflects the market's available cash. `redeemInKind` lets a holder exit with their aTokens even if the market is fully borrowed. | Gives the vault a real use without Ascend custody. Interest is "whatever the underlying market pays, not promised". | Kevin (2026-12-03) |
| D-15a | Vault on **Base Sepolia**: the real Aave v3 market. Its asset is Aave's *test* USDC (`0xba50…4d5f`, from Aave's open faucet), not Circle USDC: Aave's Base Sepolia market lists only its own test tokens. | | Done |
| D-15b | Vault on **Amoy**: Aave has no deployment there, so it uses a `MockAaveV3Pool` labelled "MOCK … testnet only, not Aave" in code and in the UI. | | Done |
| D-16 | Frontend wallets: **RainbowKit + wagmi v2**. Injected and Coinbase Wallet always; MetaMask, Rainbow and WalletConnect only when `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` is set. Chains: Base Sepolia and Polygon Amoy for actions, plus Base and Polygon mainnet so wallets on them are recognised and asked to switch. The wallet connects on click only. | RainbowKit 2.x requires wagmi ^2, so the app moved from wagmi v3 to v2. | Kevin (2026-12-03). WalletConnect ID: Kevin to supply |
| D-17 | The Bridge UI calls the Chainlink router `ccipSend` directly from the user's wallet. | No Ascend intermediary custody. | Done |
| D-17a | The CCIP fee can be paid in native gas or LINK. Measured 2026-12-03: Amoy→Base ≈ 2.8 POL or ≈ 0.02 LINK; Base→Amoy ≈ 0.00018 ETH or ≈ 0.03 LINK. | LINK is far cheaper from Amoy. | Done |
| D-18 | Theme: dark navy `#08141E`, cyan `#34DADB` → mint `#7CE1A1`, Inter + Poppins, the original logo. | | Done |
| D-19 | Utility-only language is enforced by `web/test/language.test.ts`. It bans APY/APR/profit/guarantee/passive income/revenue share/risk-free/fixed return/etc. | Regulatory hygiene. | Done |
| D-20 | Push only to `v2-rebuild`; never to `main`; no force-push. Generated secrets live outside the repo in `/home/box/ascend-secrets`. | | Kevin (2026-12-03) |
| D-21 | The legacy-token **migration** is design-only for a later mainnet phase: snapshot-based and opt-in. See MIGRATION.md. | | Kevin (2026-12-03) |
| D-22 | Personal PDFs (`Chat_Transcript_01_Jan_2025.pdf`, `namecheap-order-160198982.pdf`) are removed from the `v2-rebuild` branch in a dedicated commit. They remain in `main` and in git history. | Kevin's instruction. Removing them from history would need a force-push, which is not allowed. | Kevin (2026-12-03) |

## Open questions for Kevin
1. WalletConnect Cloud project ID (`NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID`) for the Vercel preview.
2. When to merge `v2-rebuild` and move `ascendfinance.technology` from GitHub Pages to Vercel.
3. Safe signers and threshold for the testnet rehearsal of the handoff. The default plan is 2-of-3; the deployer can be a temporary signer on testnet only.
4. Whether the personal PDFs should also be scrubbed from git history. This needs a history rewrite and force-push, so it is not done.
