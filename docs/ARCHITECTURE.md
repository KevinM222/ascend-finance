# Ascend Finance v2 — Architecture

Non-custodial multichain DeFi utilities on **Base Sepolia** and **Polygon Amoy** (testnets only), built on Chainlink CCIP and Chainlink Data Feeds.

## Contracts (`contracts/src`)

| Contract | Role | Admin surface (intended owner: Timelock) |
|---|---|---|
| `token/AscendToken.sol` (ASC) | ERC-20 + Permit + Votes (timestamp clock). Utility: fee discounts + limited technical governance. CCIP `IBurnMintERC20` + `getCCIPAdmin`. | `setMinter` (until `lockMinters`), `setCCIPAdmin`. No pause / blacklist / forced transfer. |
| `staking/AscendStaking.sol` | Stake own ASC (withdraw anytime); multi-token reward streaming fed by protocol fees; `discountBalanceOf` (24h-aged stake) for DEX tiers. | `addRewardToken` (max 8). |
| `dex/AscendDEX.sol` | x·y=k pools, LP shares, slippage/deadline, Chainlink spot-price guard, ASC fee tiers, protocol-fee accrual → `distributeFees` → ASC treasury wallet (since DEX v2; previously staking). | Bounded: fee ≤1%, protocol share ≤50%, ≤4 tiers, price feeds, deviation 0.5–20%. |
| `oracle/PriceFeedConsumer.sol` | Immutable wrapper per feed: answer>0, round complete, not future, age ≤ heartbeat+buffer, optional L2 sequencer feed + grace period; 18-dec normalisation. | None. |
| `governance/AscendGovernor.sol` | OZ Governor + TimelockControl with an **immutable (target, selector) allowlist**; proposals with value or other calls revert at `propose`. | None (allowlist fixed at deploy). |
| `vault/AscendVault.sol` | ERC-4626 USDC vault that supplies to an Aave v3 market. It holds aTokens: real Aave on Base Sepolia, a labelled `MockAaveV3Pool` on Amoy. Virtual-share offset 6, immutable deposit cap, liquidity-aware `maxWithdraw`, and a `redeemInKind` exit hatch. Interest = whatever the market pays, not promised. | None at all. |
| `oracle/CrossRatePriceFeedConsumer.sol` | X/USD derived from two validated feeds sharing a base asset. On Amoy: POL/USD = LINK/USD ÷ LINK/POL, used for WPOL. | None. |
| `ccip/AscendMessenger.sol` | CCIP sender/receiver mirroring a user's vault position cross-chain (data only; rejects token-carrying messages; refunds excess fee; no reentrancy guard needed: each call must fund its own fee and nothing is written after the router call). | `setPeer` (until `lockPeers`). |
| Chainlink `BurnMintTokenPool` | CCIP token pool for ASC on each chain, with inbound/outbound rate limits (100k ASC bucket, ~100k/day refill, both directions); registered in the live `TokenAdminRegistry`. | Pool owner: chain updates, rate limits, router/RMN. Optional rate-limit admin (unset today). |

## Flows

**Swap:** user → `AscendDEX.swapExactIn` (fee = base × (1 − tier discount)) → protocol cut (1/6 of fee) accrues in `protocolFees[token]` → anyone calls `distributeFees(token)` → the ASC treasury wallet `0x2f9b8f09…5c1b` (DEX v2; before DEX v2 it went to `AscendStaking.notifyRewardAmount` and streamed to stakers).

**ASC bridge (CCIP burn & mint), both directions (verified live on 2026-12-05):** Amoy → Base paying native POL, Base → Amoy paying LINK; either chain can pay in its native token or LINK. The diagram shows Amoy → Base; Base → Amoy is the mirror image.
```
User (Amoy) --approve ASC [+ approve LINK if paying in LINK]--> Router.ccipSend(Base selector, {tokenAmounts:[ASC], feeToken: 0x0 (POL, default) | LINK})
   OnRamp → BurnMintTokenPool(Amoy).lockOrBurn   [RMN curse check, outbound rate limit, burn]
   ... DON commit/execute ...
   OffRamp(Base) → BurnMintTokenPool(Base).releaseOrMint [source-pool auth, inbound rate limit, mint]
User (Base) receives ASC (same amount; the CCIP fee is charged separately to the sender)
```
The fee is always paid by the user (quoted live by `Router.getFee`); Ascend never subsidises it. See DECISIONS D-17a/D-17b.

**Position mirror (CCIP messaging):** `AscendMessenger.syncPosition(dest)` reads msg.sender's vault shares/assets and sends `{v1, user, shares, assets, ts}` to the peer messenger; the receiver authenticates `(sourceChainSelector, sender)` against its allowlist and ignores older snapshots (out-of-order safe).

## Price feeds (verified 2026-12-03)

| Chain | Feed | Proxy | Heartbeat |
|---|---|---|---|
| Base Sepolia | USDC/USD | `0xd30e2101a97dcbAeBCBC04F14C3f624E67A35165` | 86400s |
| Base Sepolia | ETH/USD | `0x4aDC67696bA383F43DD60A9e78F2C97Fbbfc7cb1` | 1200s |
| Polygon Amoy | USDC/USD | `0x1b8739bB4CdF0089d07097A9Ae5Bd274b29C6F16` | 3600s |
| Polygon Amoy | ETH/USD | `0xF0d50568e3A7e8259E16663972b11910F89BD8e7` | 120s |
| Polygon Amoy | POL/USD | **not available** (see DECISIONS D-13) | — |

CCIP: Base Sepolia router `0xD3b0…8a93` (selector `10344971235874465080`), Polygon Amoy router `0x9C32…84B2` (selector `16281711391670634445`). Lane Base↔Amoy is live (v2.0.0 on/off-ramps). Full list in `contracts/script/NetworkConfig.sol`.

## Non-custodial guarantees (and how they're tested)

- No function lets any admin move user assets: vault (no owner), staking principal/rewards, DEX reserves, LP shares — `test_NoAdminSurface`, `test_RevertWhen_RemovingOthersLiquidity`, `test_OwnerHasNoPowerOverBalances`.
- Withdrawals never depend on oracles/CCIP/admin — `test_WithdrawWorksWhenOracleBroken`, `test_RemoveLiquidityWorksWhenOracleBroken`, `testFuzz_PrincipalAlwaysWithdrawable`.
- Governance cannot propose arbitrary calls or value transfers — `test_RevertWhen_ProposalOutsideAllowlist`, `test_RevertWhen_ProposalSendsValue`.
- Scripts refuse mainnets — `test_RefusesMainnets`; frontend has no mainnet config — `chains.test.ts`.

## Threat notes

1. **Token-pool admin = mint authority across chains.** Whoever owns the BurnMint pools can add a malicious remote pool and mint ASC. Mitigations: pools owned by the timelock, rate limits, `lockMinters()` on ASC (prevents new minters, but the existing pool's remote config is still owner-controlled). Testnet: deployer-owned, with a scripted handoff to Safe + Timelock (`script/Handoff.s.sol`). Mainnet: Safe + Timelock ownership is mandatory (docs/OWNERSHIP.md).
2. **Messenger peer spoofing** — owner can set a wrong peer until `lockPeers()`; data is informational only (no funds at risk).
3. **Oracle risk** — stale/manipulated feeds can only block swaps (never withdrawals). Testnet feeds have long heartbeats (USDC/USD on Base = 24h).
4. **Flash-stake discounts** — mitigated by 24h stake aging.
5. **DEX** — no TWAP / flash-loan resistance beyond the oracle guard; tokens with fee-on-transfer/rebasing are rejected or unsupported; reserves are `uint128`.
6. **Governance capture** — bounded setters only; worst case is fee up to 1% or disabling discounts / feeds.
7. **Unaudited.** No external audit yet. Mainnet order (D-28, 2026-12-28): code freeze and full self-audit, then a small capped Base + Polygon mainnet launch used only by Kevin (governance handover rehearsed on a mainnet fork first), then the external audit of the live deployment, then fixes, higher caps and public opening.

## Open questions for Kevin
See `docs/DECISIONS.md` (items marked **Kevin**), plus the final report.
