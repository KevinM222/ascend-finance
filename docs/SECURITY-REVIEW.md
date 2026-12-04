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
| Low | reentrancy-events | `AscendMessenger.syncPosition` emits after `ccipSend` | Accepted. The router is a trusted immutable, the function has `nonReentrant`, and there is no state change after the call. |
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
