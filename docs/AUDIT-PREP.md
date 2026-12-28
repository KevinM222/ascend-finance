# Audit preparation: Ascend Finance v2

Status (2026-12-04): **testnet only**, not audited. This document is the hand-off package for a third-party auditor and the gate list for any future mainnet launch. Companion docs: [SECURITY-REVIEW.md](SECURITY-REVIEW.md) (internal review and slither triage), [OWNERSHIP.md](OWNERSHIP.md) (admin handoff), [ARCHITECTURE.md](ARCHITECTURE.md), [DECISIONS.md](DECISIONS.md).

**Mainnet order update (2026-12-28, D-28):** Mainnet order (Kevin, 2026-12-28): (1) code freeze and full self-audit; (2) small capped mainnet launch on Base and Polygon, used only by Kevin, with the governance handover rehearsed on a mainnet fork first; (3) external audit of the live deployed contracts and config; (4) fix the findings, then raise caps and open to the public. This replaces the old audit-before-mainnet order. The external audit in the checklist below therefore happens on the live, capped, Kevin-only mainnet deployment.

## 1. Scope

| File | nSLOC (approx.) | Notes |
|---|---|---|
| `contracts/src/token/AscendToken.sol` | 139 | ERC20 + Permit + Votes. Per-chain cap, minter set (CCIP pools), `lockMinters()`. |
| `contracts/src/staking/AscendStaking.sol` | 217 | Stake ASC; multi-token fee streaming (fee-only, no emissions); 24h stake age for DEX discounts. |
| `contracts/src/dex/AscendDEX.sol` | 398 | Constant-product pools; fee tiers by staked ASC; Chainlink oracle-deviation guard; protocol fees go to staking only. |
| `contracts/src/vault/AscendVault.sol` | 193 | ERC-4626 USDC vault supplying to Aave v3; no owner; `redeemInKind` exit. |
| `contracts/src/ccip/AscendMessenger.sol` | 171 | CCIP data messages (position sync); peer allowlist with `lockPeers()`. |
| `contracts/src/governance/AscendGovernor.sol` | 121 | OZ Governor + Timelock; immutable (target, selector) allowlist; no value. |
| `contracts/src/oracle/PriceFeedConsumer.sol` | 79 | Chainlink feed wrapper: staleness, round completeness, optional L2 sequencer check. |
| `contracts/src/oracle/CrossRatePriceFeedConsumer.sol` | 49 | Derived POL/USD = LINK/USD ÷ LINK/POL on Amoy. |
| `contracts/script/*.s.sol` | — | Deploy (resumable), ConfigureRemote, Handoff (Safe + timelock), Flows, Preflight. Review for ordering and role mistakes. |

**Out of scope (imported, already audited upstream):** OpenZeppelin Contracts v5.1.0; Chainlink CCIP `BurnMintTokenPool`, `TokenAdminRegistry`, `RegistryModuleOwnerCustom`, Router/OnRamp/OffRamp (from chainlink-local v0.2.5 / chainlink-ccip, BUSL-1.1, imported not copied); Aave v3. `MockAaveV3Pool` is a testnet-only stand-in and must never be deployed on mainnet.

Commit to audit: the head of `v2-rebuild` at the time of engagement. Build with `forge build` (solc 0.8.24, `evm_version = cancun`, optimizer 200 runs).

## 2. Test suite the auditor gets

- Unit + integration tests: `forge test --no-match-path "test/fork/*"`.
- **Invariant suites** (`contracts/test/invariant/`, 64 runs × 64 depth by default; `FOUNDRY_INVARIANT_RUNS=256` for longer campaigns):
  - Token: supply ≤ cap, supply = mints − burns, only authorised minters can mint, the minter set is frozen after `lockMinters`, balances sum to supply.
  - Staking: sum of stakes = `totalStaked`, staked ASC fully backed, rewards paid ≤ rewards funded, owed + paid ≤ funded (dust ≤ 10 wei).
  - DEX: `k` never decreases on a swap, the oracle guard never lets a swap push the price further outside the band, fee params stay within bounds, reserves + protocol fees are backed by balances.
  - Vault: `totalAssets` = idle + supplied, shares sum to supply, shares never worth more than assets, paid out ≤ paid in.
- Fork tests (live Chainlink feeds, real Aave v3 on Base Sepolia, CCIP local simulator, **live-config check** `LiveConfigFork`, **handoff rehearsal** `HandoffFork`): need both `BASE_SEPOLIA_RPC_URL` and `POLYGON_AMOY_RPC_URL` (valid URLs; read-only).
- Long campaign last run 2026-12-05: `FOUNDRY_INVARIANT_RUNS=1000 FOUNDRY_FUZZ_RUNS=5000 forge test --no-match-path 'test/fork/*'` → 91/91 passed.
- Static analysis: slither 0.11.6 (command in README); triage in SECURITY-REVIEW.md.
- Frontend: Vitest unit tests and Playwright e2e against anvil forks (`web/e2e`).

## 3. Trust assumptions

1. **Chainlink CCIP** (Router, OnRamp/OffRamp, Commit/Execute DONs, **Risk Management Network (RMN)**) delivers messages correctly and only once. If CCIP is compromised, an attacker could mint ASC on a destination chain up to the pool's inbound rate limit and the per-chain cap.
2. **Chainlink price feeds** report honestly and are refreshed within heartbeat + 10 min. Feeds only gate DEX swaps (the deviation guard); they never gate withdrawals, unstaking or vault exits.
3. **Aave v3** (Base Sepolia, later mainnet) keeps the vault's aTokens redeemable. If Aave pauses or freezes the reserve, `withdraw` and possibly aToken transfers (and so `redeemInKind`) can revert.
4. **The admin** (deployer EOA on testnet; Safe + 2-day timelock on mainnet) acts in good faith within the powers in §4. No admin power reaches user balances.
5. **Tokens listed in the DEX** are standard ERC-20s. Fee-on-transfer tokens are rejected by exact-balance pulls; rebasing tokens are not supported.

## 4. Admin powers (complete list)

| Contract | Function | Holder (testnet → mainnet) | What it can do | What it cannot do |
|---|---|---|---|---|
| AscendToken | `setMinter(addr, bool)` | owner → Timelock | Add/remove minters (meant for CCIP pools only) until `lockMinters()`. | Mint above the cap; burn without a minter; touch balances; anything after the lock. |
| AscendToken | `lockMinters()` | owner → Timelock | Permanently freeze the minter set. | Be undone. |
| AscendToken | `setCCIPAdmin(addr)` | owner → Timelock | Set the address allowed to claim the token in the CCIP TokenAdminRegistry. | Move funds. |
| AscendDEX | `setFeeParams(fee, share)` | owner → Timelock / Governor | Swap fee ≤ 1%, protocol share ≤ 50%. | Exceed the bounds (enforced in code, fuzzed). |
| AscendDEX | `setTiers(...)` | owner → Timelock / Governor | Discount tiers for staked ASC. | Charge more than the base fee. |
| AscendDEX | `setPriceFeed(token, feed)` | owner → Timelock | Point a token at an oracle (or disable the guard for it with `address(0)`). | Block withdrawals of liquidity (`removeLiquidity` ignores the oracle). |
| AscendDEX | `setMaxOracleDeviation(bps)` | owner → Timelock / Governor | Widen/tighten the guard within the coded bounds. | Freeze a pool: swaps back toward the oracle are always allowed. |
| AscendStaking | `addRewardToken(token)` | owner → Timelock | Add a reward stream token (capped list). | Withdraw principal or rewards; change balances. |
| AscendMessenger | `setPeer(selector, addr)` / `lockPeers()` | owner → Timelock | Choose which remote messenger is trusted for position sync, then freeze it. | Move tokens (the messenger rejects token transfers). |
| BurnMintTokenPool (Chainlink) | `applyChainUpdates`, `setChainRateLimiterConfig`, `setRateLimitAdmin`, `setRouter`, remote-pool management | pool owner → Timelock | **Critical:** configure which remote pool is trusted and the rate limits. A malicious owner could trust a fake remote pool and mint ASC up to the inbound rate limit and cap. | Exceed the per-chain `MAX_SUPPLY` or the rate limit per window. |
| TokenAdminRegistry (Chainlink) | `setPool` | token admin → Timelock | Point ASC at a different pool. | Give that pool mint rights once `lockMinters()` has been called. |
| AscendVault | — | **none** | — | The vault has no owner. |
| AscendGovernor | proposals | ASC holders (4% quorum, 10k threshold) | Only calls on the immutable (target, selector) allowlist, via the timelock. | Send value; call anything off the allowlist. |

There is **no pause, blacklist, forced transfer, upgrade proxy or admin withdrawal** anywhere in scope.

## 5. Known risks

### Bridge (CCIP) risks
- **CCIP / RMN dependency.** Cross-chain ASC moves through Chainlink's DONs and the RMN. If the RMN curses a lane, transfers stall (source burn done, destination mint delayed) until it is lifted; Chainlink's manual execution path can be used once the lane recovers. Users are told the transfer is "in flight" and given the CCIP Explorer link.
- **Rate limits.** Each pool has outbound and inbound buckets (testnet: 100k ASC capacity, refilling ~100k per day). Large transfers revert at the source with `TokenRateLimitReached`; the UI reads the live bucket and blocks the send with a clear message. Rate limits also bound the damage of a CCIP or pool-admin compromise.
- **Admin keys on pools and the registry.** The pool owner and the token admin are the most powerful keys in the system (see §4). On testnet they are the deployer EOA. Before mainnet they must sit behind the Safe (3-of-5) + timelock, and `lockMinters()` must be called after the final pool is wired.
- **Lane configuration mistakes.** A wrong remote pool/token address strands transfers. `ConfigureRemote` reads addresses from `deployments/*.json`, is idempotent, and the fork rehearsal bridges a real amount end to end.
- **Fees.** CCIP fees are paid by the user (native gas by default, LINK optional) and quoted live from `Router.getFee`. Ascend never subsidises or marks up the fee.

### Other risks
- **Oracle risk:** a stale or manipulated feed can block swaps that move price away from it (by design) but cannot drain pools; slippage limits still protect traders.
- **Derived POL/USD** is only as fresh as its slower leg (LINK/POL, 1h heartbeat).
- **Vault liquidity:** at 100% Aave utilisation `maxWithdraw` drops; `redeemInKind` remains. Aave pause/freeze is an external risk.
- **First-depositor / donation attacks:** mitigated with `_decimalsOffset = 6` and tests.
- **DEX MEV:** sandwiching is limited by user `minAmountOut` and deadlines, not prevented.
- **Governance capture:** limited to bounded parameter setters, behind the 2-day timelock, which the Safe can cancel.

## 6. Pre-mainnet checklist (all required, none done yet)

- [ ] **Independent third-party audit** of everything in §1, all findings fixed or formally accepted, report published.
- [ ] Fix-review of the final commit; tag the audited commit and deploy exactly that bytecode.
- [ ] **Safe 3-of-5** multisig (signers on separate hardware wallets, no single person holding more than one key) as the timelock proposer/canceller.
- [ ] **TimelockController** with ≥ 2-day delay as the owner of the token, DEX, staking, messenger, every CCIP pool and the TokenAdminRegistry entry; the deployer renounces all roles (verify on-chain with `Handoff.s.sol` checks).
- [ ] **Mint authority lock:** after the final CCIP pools are wired on every chain, call `AscendToken.lockMinters()` on each chain and verify `mintersLocked() == true`; call `AscendMessenger.lockPeers()`.
- [ ] Production rate limits sized to expected volume; decide rate-limit admin: unset (changes via 2-day timelock, the testnet handoff default) or the Safe (instant emergency throttle).
- [ ] Oracle addresses re-checked against Chainlink's mainnet directory; sequencer uptime feed configured on L2s.
- [x] Longer invariant campaigns (1000 runs, 2026-12-05) and the CCIP lane exercised on testnet in both directions. Repeat both on the final audited commit.
- [ ] Re-evaluate the transitive `npm audit` highs (needs wagmi 3) and add a nonce-based full CSP before mainnet.
- [ ] Decide whether `setPriceFeed` and `setChainRateLimiterConfig` stay on the Governor allowlist (SECURITY-REVIEW M-2/M-3).
- [ ] Bug bounty live before launch; incident runbook (RMN curse, Aave freeze, oracle outage).
- [ ] Legal review of utility-only positioning; the wording test stays green.
- [ ] `NetworkConfig.get()` intentionally reverts off testnet today. A mainnet config must be added in a separate, reviewed change.
