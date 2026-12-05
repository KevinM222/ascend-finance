# Internal security review — 2026-12-03 (pre-testnet)

This is an internal review, **not an audit**. Mainnet needs an independent audit plus the Safe+timelock end state described in OWNERSHIP.md.

The review had two parts:
- **Slither 0.11** (static analysis): `slither . --filter-paths "lib/|test/|script/" --exclude-informational --exclude-optimization`.
- **A manual checklist**, below.

## Slither results (scope: `contracts/src`)
| Impact | Detector | Where | Verdict |
|---|---|---|---|
| — | High findings | — | **none** |
| High | reentrancy-balance (slither 0.11, re-run 2026-12-04) | `AscendVault._withdraw` reads `idleAssets()` before `aavePool.withdraw` | False positive: every entry point is `nonReentrant` and the Aave pool is a trusted immutable. **Hardened anyway:** after the market call the vault re-checks its real balance (`idleAssets() >= assets`) as well as the returned amount. |
| Medium | unused-return | `AscendVault._withdraw` ignored the value returned by `IPool.withdraw` | **Fixed.** It now reverts with `MarketShortfall` if the market returns less than requested. |
| Medium | uninitialized-local | `AscendDEX.feeFor` `discount` | **Fixed**: now initialised explicitly. The behaviour is unchanged, since it defaulted to 0. |
| Medium | unused-return | `PriceFeedConsumer` / `AscendDEX._checkOracle` tuple destructuring | False positive: the unused fields (roundId, answeredInRound, updatedAt in the guard) are intentionally ignored. Staleness is checked inside `getPrice()`. |
| Medium | incorrect-equality | `totalStaked == 0`, `amount == 0`, `maxAssets == type(uint256).max` | False positive: these are guards and sentinels, not balance equality checks. |
| Low | missing-zero-check | `AscendToken.setCCIPAdmin` | **Fixed**: it now reverts on zero. Constructor `owner_` is already checked by `Ownable`. The mock is out of scope. |
| Low | reentrancy-events | `AscendMessenger.syncPosition` emits after `ccipSend` | Accepted. The router is a trusted immutable. The function has no `nonReentrant` (an earlier version of this table said it did; corrected 2026-12-05), and none is needed: every call must supply its own `msg.value >= fee`, the refund is bounded by `msg.value`, and no state is written after the router call. Deployed bytecode is immutable, so the contract was not changed. |
| Low | timestamp | staking periods, deadlines, oracle staleness | By design. Block timestamps are adequate at these granularities. |

## Manual findings
| # | Severity | Finding | Status |
|---|---|---|---|
| M-1 | Medium | **Reward-stream griefing.** `notifyRewardAmount` is permissionless, so a 1-wei top-up restarted the 7-day stream every time. That slowed everyone's distribution indefinitely. No funds were lost. | **Fixed.** A top-up smaller than 10% of what is still streaming is queued and does not restart the window; the next meaningful top-up includes it. Test: `test_DustNotifyCannotDelayDistribution`. |
| L-1 | Low | **Vault exits depend on the lending market.** With Aave at 100% utilisation, `withdraw` is limited, so `maxWithdraw` honestly reports less. | Mitigated: `redeemInKind` lets a holder exit at any time with pro-rata aTokens and idle USDC. Residual risk: if Aave *pauses or freezes* the reserve, aToken transfers can also revert. This is Aave-level risk and is documented in the UI and here. |
| L-2 | Low | **Aave ray-math rounding.** Supplying X can credit X−2 wei of aTokens. | Accepted. `totalAssets` reads the aToken balance, so share pricing absorbs it, and the fork test tolerates 3 wei. |
| L-3 | Low | **Derived POL/USD is only as fresh as its slower leg** (LINK/POL heartbeat is 1h). | Accepted: `updatedAt = min(leg timestamps)`, and each leg's max age is heartbeat + 10 min. The oracle only gates DEX swaps that move price away from the oracle; it never gates withdrawals. |
| L-4 | Low | **Single deployer key on testnet.** | By design (D-07). The handoff script is rehearsed on a fork; mainnet requires the Safe + timelock. |
| L-5 | Low | **Sub-bps oracle-guard creep** (found by the DEX invariant fuzzer, 2026-12-04). The guard compared deviation in whole bps, so once a pool was already outside the band, a dust swap that moved the price slightly further away truncated to the same bps value and passed. | **Fixed.** Deviation is now compared at 1e18 precision (`Math.mulDiv`); the invariant `invariant_OracleGuardHolds` re-implements the metric independently and passes on the failing seed and 256-run campaigns. |
| I-1 | Info | `MockAaveV3Pool` is permissionless and pays nothing. | Deployed on Amoy only, with labels on-chain (`LABEL`) and in the UI. |

## Checklist
- [x] **No admin path to user funds.** Vault: no owner. DEX: no sweep or skim of reserves; `protocolFees` can only go to staking. Staking: principal is withdrawable by its owner only. Pools: burn/mint, with no pooled liquidity.
- [x] **Withdrawals never depend on oracles, CCIP, the governor or a pause.** No pause exists.
- [x] **Reentrancy:** `nonReentrant` on every external state-changing function that moves tokens. CEI is used in `redeemInKind`. ERC-4626 hooks run after transfers in OZ's order.
- [x] **ERC-4626 inflation/donation attack:** `_decimalsOffset = 6`; covered by a test.
- [x] **Fee-on-transfer tokens are rejected** by the DEX, through exact-balance pulls.
- [x] **Slippage and deadlines** on every DEX action.
- [x] **Oracle checks:** answer > 0, round complete, staleness, optional sequencer uptime and grace period, decimals ≤ 18.
- [x] **CCIP pools:** Chainlink's audited `BurnMintTokenPool` with rate limits in both directions (100k bucket, ~100k/day). The token admin is registered through the registry module.
- [x] **CCIP messenger:** sender allowlist with `lockPeers`. Tokens are rejected on the data channel; unknown versions are rejected; replays and out-of-order messages are handled by timestamps.
- [x] **Governance:** an immutable (target, selector) allowlist, no value transfer, a 2-day timelock, 4% quorum and a 10k threshold.
- [x] **Scripts revert off testnet:** `NetworkConfig.get` only accepts 84532 and 80002.
- [x] **Secrets:** no keys in the repo. The deployer uses an encrypted keystore outside the repo, and `.gitignore` covers `.env*` and `broadcast/`.
- [ ] Independent audit (before mainnet).
- [x] Invariant suites (token supply/mint authority, staking accounting, DEX k/oracle/fees, vault shares): `contracts/test/invariant/`.
- [ ] Longer fuzz campaigns (≥1000 runs) before mainnet. See AUDIT-PREP.md.

---

# Security pass 2 — 2026-12-05 (post core-flow verification, testnets)

Scope: all of `contracts/src`, the deploy/handoff scripts, the frontend (`web/`), the live Vercel site and the public apex. Internal, **not an audit**. No on-chain change was made.

## Result in one line
**No Critical or High findings in the contracts or the frontend.** One High *compliance* finding outside the code (W-1, the legacy site still live at the apex). Medium items are mainnet-design considerations; Low items are fixed or documented.

## Evidence
- `forge test --offline`: 91 unit/integration/invariant tests pass (7 fork tests skip without RPC env). With RPC env the fork tests also pass, including the new **`LiveConfigFork`** (live pools, registry, lanes, rate limits, messenger peers, DEX/staking wiring, and cross-chain supply == 10,000,000 ASC) and **`HandoffFork`** (the full handoff rehearsed on both live chains).
- **Long campaign:** `FOUNDRY_INVARIANT_RUNS=1000 FOUNDRY_FUZZ_RUNS=5000 forge test --no-match-path 'test/fork/*'`: 91/91 passed, no counter-example (this satisfies the "≥1000 runs" checklist item for the testnet build).
- **Slither 0.11.6 re-run on the current tree:** 17 findings, all in categories already triaged above (1 High-labelled reentrancy-balance in `AscendVault._withdraw`, 3 incorrect-equality, 4 unused-return, 2 missing-zero-check, 1 reentrancy-events, 6 timestamp). No new category and no new High/Medium issue.
- `npm audit` (web): the remaining highs are transitive through wagmi/WalletConnect packages; the fix is a **wagmi 3 major upgrade**. Accepted for the testnet build, to be re-evaluated before mainnet (tracked in AUDIT-PREP).
- Secret scan of the working tree and git history (key/mnemonic/password patterns, `ALCHEMY_API_KEY`, `.env*`): nothing found. The only `AKIA…` matches are false positives inside minified vendor strings.
- Client bundle / env: the only env vars read by app code are `NEXT_PUBLIC_*` (enforced by `web/test/security.test.ts`). No private key, keystore password, or RPC key is referenced in `web/`.

## Findings by severity
| # | Severity | Finding | Status |
|---|---|---|---|
| W-1 | **High (compliance, not code)** | `https://ascendfinance.technology` (GitHub Pages, branch `main`) still serves the pre-v2 pages `Staking.html`, `dex.html`, `whitepaper.html`: "Earn Rewards by Staking ASC", lock tiers of **2%–20% APY**, "passive income", and ASC price/"Total Value" widgets, wired to the old owner-custodial v1 contracts. This is exactly the yield/investment framing v2 removed. | **Open: needs Kevin.** Not fixable on this branch (it is `main`/Pages; DNS and PR #1 are off limits). Options: merge PR #1 + cut over (planned), or a minimal commit on `main` removing/replacing those pages now. |
| M-2 | Medium (mainnet design) | The Governor allowlist includes `AscendDEX.setPriceFeed` and the pool's `setChainRateLimiterConfig`. A captured vote could, after the 2-day timelock (cancellable by the Safe), point a feed at a bad oracle (swaps then misprice or fail closed) or set a pool rate limit to 0 (bridge DoS). Neither can move user balances. | Accepted for testnet. Before mainnet: consider removing these two from the allowlist (Safe-only), raise quorum, and keep Safe CANCELLER. |
| M-3 | Medium (mainnet design) | Per-chain governance with a tiny local ASC supply on the destination chain (Base starts with only what was bridged): voting power per chain is cheap to concentrate. | Accepted for testnet. Mainnet: Safe-only for sensitive setters, or a larger threshold; see M-2. |
| M-4 | Medium (trust) | The CCIP pool owner can change router/remote-pool config. Bounded by the per-chain `MAX_SUPPLY` (100M), the 100k rate limits, the 2-day timelock and the Safe's cancel right, but it is the largest trust assumption after Chainlink itself. | Documented (AUDIT-PREP §3). Mitigated by the handoff end state. |
| L-6 | Low | **Handoff script gaps** found in review: ASC's CCIP admin (deployer on both live chains) was not transferred; the pool rate-limit admin was not cleared; the role reads happened before `startBroadcast`; verification was thin. | **Fixed** in `Handoff.s.sol` (shared `HandoffOps` library, stronger `verify`) and covered by the fork rehearsal on both live chains. Not executed. |
| L-7 | Low | **No security headers** on the live site (only HSTS): clickjacking and MIME-sniffing were possible. | **Fixed** in `web/next.config.ts`: `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`; covered by `web/test/security.test.ts`. Takes effect on the next Vercel deploy of this branch. A full `script-src`/`connect-src` CSP needs nonces and a wallet/RPC/WalletConnect allowlist: **not** applied (would risk breaking wallets); follow-up before mainnet. |
| L-8 | Low | Doc claimed `AscendMessenger.syncPosition` has `nonReentrant`. It does not (see Slither table). Harmless, immutable. | **Docs corrected.** |
| L-9 | Low | `react-hooks/set-state-in-effect` lint error in the swap page (introduced by the Amoy default-pair fix). | **Fixed** (state is reset during render when the viewed chain changes). Lint, typecheck and tests are green. |
| I-2 | Info | An oracle that goes stale makes swaps that worsen the price **fail closed**; withdrawals, unstaking and vault exits never touch oracles. | By design. |
| I-3 | Info | `lockMinters` / `lockPeers` are irreversible and part of `HandoffStart`. | Requires Kevin's explicit go (HANDOFF-DRYRUN). |
| I-4 | Info | Amoy vault runs on a labelled `MockAaveV3Pool` (no real Aave on Amoy). | Labelled on-chain and in the UI. |

## Manual review notes (what was checked)
- **Access control:** every `onlyOwner` function enumerated per contract and compared with OWNERSHIP.md; Vault, oracles and Governor have no owner; Governor allowlist is immutable and rejects value or non-allowlisted calls at `propose`.
- **CCIP pool rate limits:** live state verified on-chain on both chains (enabled, both directions, bucket ≤ 100k, refill ≤ 1.157407… ASC/s, no rate-limit admin, exactly one remote pool, remote token = the other chain's ASC); pool is a minter; allowlist disabled (anyone may bridge their own ASC); RMN proxy and router match the chain config.
- **Reentrancy:** `nonReentrant` on vault/DEX/staking entry points; messenger analysed above; no ERC-777-style hooks (ASC is plain ERC-20 + Permit + Votes); DEX rejects fee-on-transfer tokens.
- **Oracle staleness:** answer > 0, round complete, not in the future, age ≤ heartbeat + 10 min, optional L2 sequencer + grace; cross-rate takes the older leg's timestamp; checked in `PriceFeedConsumer` and exercised by tests and the live-fork tests.
- **Vault / Aave:** ERC-4626 offset 6; withdrawal path checks the market's return value and the real idle balance; `redeemInKind` exit hatch; Aave pause/freeze remains an external risk (L-1).
- **DEX math:** x·y=k with fees applied on input, rounding in favour of the pool, `k` non-decreasing (invariant), protocol share bounded, oracle guard at 1e18 precision (L-5). Fuzzed at 5000 runs.
- **Frontend:** wallet connects only on click; approvals are for the exact amount needed (no `maxUint256`); every write is pinned to the intended `chainId` (the wallet is asked to switch, never silently re-pointed) and approvals go through the shared `Tx` component; addresses come from the generated deployments file; no `dangerouslySetInnerHTML`; no secrets in the bundle.
- **Known remaining (not code):** independent audit, wagmi 3 upgrade, nonce-based CSP, mainnet governance parameters.
