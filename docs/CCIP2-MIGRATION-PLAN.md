# Ascend Finance — CCIP v1.5.1 → v2.0.0 TokenPool Migration Plan

**Date:** December 26, 2026 (ET)  
**Scope:** Testnets only (all 9 Ascend testnets, 46 directional lanes / 23 bidirectional lane pairs)  
**Status:** Read-only plan (no onchain transactions sent, no code changes committed)  
**Deployer / current admin:** `0xd034068854612f7e98ea839df62B73ef5D464998`

---

## Executive Summary

- **CCIP 2.0.0 is LIVE on all 9 Ascend testnets and all 46 configured directional lanes.** Live onchain `Router.getOnRamp(selector)` → `typeAndVersion()` checks confirm `"OnRamp 2.0.0"` across every single lane on Base Sepolia, Polygon Amoy, Ethereum Sepolia, Arbitrum Sepolia, OP Sepolia, Linea Sepolia, Robinhood Chain Testnet, Unichain Sepolia, and Ink Sepolia.
- **All 9 Governors MUST be redeployed** (same Timelock, new Governor, swap `PROPOSER_ROLE`/`CANCELLER_ROLE`). The Governor allowlist is immutable, points to the old pool address, and hardcodes `TokenPool.setChainRateLimiterConfig.selector` (`0xcf7401f3`), which **was removed in CCIP 2.0.0** and replaced by `TokenPool.setRateLimitConfig.selector` (`0xdcbd41bc`).
- **CRITICAL TIMING BLOCKER WITH DEC 27 (3:45 PM ET) OWNERSHIP STEP 1:** `ownership-step1-finish.py` is scheduled for Sunday, Dec 27, 2026 at 3:45 PM ET to execute the DEX + Staking `acceptOwnership()` batches and then **renounce the deployer's `DEFAULT_ADMIN_ROLE` on all 9 Timelocks**. If `DEFAULT_ADMIN_ROLE` is renounced before the 9 Governors are redeployed, the deployer can never wire the new Governors to the existing Timelocks (the Timelock is not in the old Governor's allowlist, and no Safe has `PROPOSER_ROLE` on testnet yet). **Recommendation:** execute the DEX/Staking `executeBatch` on Dec 27 as scheduled, but **hold the Timelock `DEFAULT_ADMIN_ROLE` renounce** until after the CCIP 2.0 pool + Governor migration finishes.
- **Frontend breaking change:** `web/lib/tokenPoolAbi.ts`, `web/components/CrossChainStatus.tsx`, and `web/app/bridge/page.tsx` call v1.5.1's `getCurrentOutboundRateLimiterState` / `getCurrentInboundRateLimiterState`, which are removed in v2.0.0 and replaced by `getCurrentRateLimiterState(uint64,bool)`. The Router address and `ExtraArgsV2` bridge send path do **not** change.
- **V1 deprecation & settlement speed:** Chainlink has **no announced sunset deadline** for v1.5.1 token pools (`OnRamp 2.0.0` remains backward-compatible with `IPoolV1`), though CCIP API v1 (`api.ccip.chain.link/v1`) was retired on Nov 30, 2026. CCIP 2.0 adds **Faster-Than-Finality (FTF)**, which can cut ~19-minute bridge times to seconds/minutes at the cost of **source-chain reorg risk** (unbacked mints if a source burn reorgs). **Recommendation:** migrate with **full finality only (FTF disabled)** first; evaluate FTF later as a separate product/risk decision.
- **Gas & time:** All 8 ETH testnets need <0.0003 ETH each (plentiful balance). **Polygon Amoy** (110 gwei) needs **~0.685 POL** (plus ~0.05 POL for e2e test bridge ≈ ~0.74 POL) out of **1.0742 POL** currently held (~0.33–0.39 POL headroom; consider a small ~0.5 POL buffer top-up). Estimated execution time: **~2–3 hours** active work (contract upgrade, deploy, cutover, governor redeploy, web/script updates) + **~1–2 hours** in-flight settlement buffer before cleanup.

---

## 1. Live Testnet Readiness Audit (Verified Onchain Dec 26, 2026)

Every chain was probed read-only via `cast` against its deployed `CCIPRouter`, `TokenPool`, and `Timelock`:

| Chain | Chain ID | Configured Lanes | Onchain OnRamp Version | Current Pool (`typeAndVersion`) | Pool Owner | Deployer is TL `DEFAULT_ADMIN` | Deployer Balance | Live Gas Price |
| --- | ---: | ---: | --- | --- | --- | :---: | ---: | ---: |
| Base Sepolia | 84532 | 7/7 | `OnRamp 2.0.0` | `BurnMintTokenPool 1.5.1` | Deployer | `true` | 0.049083 ETH | 0.0060 gwei |
| Polygon Amoy (home) | 80002 | 5/5 | `OnRamp 2.0.0` | `BurnMintTokenPool 1.5.1` | Deployer | `true` | 1.074200 POL | 110.0000 gwei |
| Ethereum Sepolia | 11155111 | 8/8 | `OnRamp 2.0.0` | `BurnMintTokenPool 1.5.1` | Deployer | `true` | 0.532337 ETH | 0.0001 gwei |
| Arbitrum Sepolia | 421614 | 7/7 | `OnRamp 2.0.0` | `BurnMintTokenPool 1.5.1` | Deployer | `true` | 0.036221 ETH | 0.0200 gwei |
| OP Sepolia | 11155420 | 6/6 | `OnRamp 2.0.0` | `BurnMintTokenPool 1.5.1` | Deployer | `true` | 0.036318 ETH | 0.0010 gwei |
| Linea Sepolia | 59141 | 2/2 | `OnRamp 2.0.0` | `BurnMintTokenPool 1.5.1` | Deployer | `true` | 0.019410 ETH | 0.0369 gwei |
| Robinhood Testnet | 46630 | 4/4 | `OnRamp 2.0.0` | `BurnMintTokenPool 1.5.1` | Deployer | `true` | 0.022362 ETH | 0.0100 gwei |
| Unichain Sepolia | 1301 | 4/4 | `OnRamp 2.0.0` | `BurnMintTokenPool 1.5.1` | Deployer | `true` | 0.040170 ETH | 0.0015 gwei |
| Ink Sepolia | 763373 | 3/3 | `OnRamp 2.0.0` | `BurnMintTokenPool 1.5.1` | Deployer | `true` | 0.040323 ETH | 0.0010 gwei |

**Result:** 9/9 testnets and **46/46 directional lanes** are live on CCIP 2.0.0. Zero chains need to be skipped or deferred. Router, RMNProxy, TokenAdminRegistry, and RegistryModuleOwnerCustom addresses in `contracts/script/NetworkConfig.sol` match the live Chainlink CCIP 2.0 directory.

---

## 2. What Changes in CCIP 2.0 `BurnMintTokenPool`

Verified directly against `@chainlink/contracts-ccip@2.0.0` (`chains/evm/contracts/pools/BurnMintTokenPool.sol` and `TokenPool.sol`, `pragma solidity ^0.8.24` — matches our `contracts/foundry.toml` `solc = "0.8.24"`, `evm_version = "cancun"`):

| Area | CCIP v1.5.1 (Current) | CCIP v2.0.0 (Target) | Impact on Ascend |
| --- | --- | --- | --- |
| **Constructor** | `(IBurnMintERC20 token, uint8 localTokenDecimals, address[] allowlist, address rmnProxy, address router)` | `(IBurnMintERC20 token, uint8 localTokenDecimals, address advancedPoolHooks, address rmnProxy, address router)` | Replace `new address[](0)` with `address(0)` in `Deploy.s.sol` and migration script. |
| **Ownership model** | `Ownable2StepMsgSender` (2-step: `transferOwnership` + `acceptOwnership()`, `0x79ba5097`) | `Ownable2StepMsgSender` (2-step: `transferOwnership` + `acceptOwnership()`, `0x79ba5097`) | **Unchanged** (still 2-step, not single-step). Keep `acceptOwnership()` in Governor allowlist entry 8 and `Handoff.s.sol`. |
| **Rate limiter setter** | `setChainRateLimiterConfig(uint64,(bool,uint128,uint128),(bool,uint128,uint128))` — selector **`0xcf7401f3`** | **REMOVED.** Replaced by `setRateLimitConfig((uint64,bool,(bool,uint128,uint128),(bool,uint128,uint128))[])` — selector **`0xdcbd41bc`** | **BREAKING:** Governor allowlist entry 5 MUST update selector and target address. Supports separate standard (`customBlockConfirmations=false`) and FTF (`true`) buckets. |
| **Rate limiter getters** | `getCurrentOutboundRateLimiterState(uint64)` & `getCurrentInboundRateLimiterState(uint64)` | **REMOVED.** Replaced by `getCurrentRateLimiterState(uint64,bool)` (`0x2422ac45`) returning `(TokenBucket outbound, TokenBucket inbound)` | **BREAKING:** Update `web/lib/tokenPoolAbi.ts`, `CrossChainStatus.tsx`, `bridge/page.tsx`, and `LiveConfigFork.t.sol`. |
| **Admin delegation** | `getRateLimitAdmin()` / `setRateLimitAdmin(address)` | **REMOVED.** Replaced by `getDynamicConfig()` → `(router, rateLimitAdmin, feeAdmin)` & `setDynamicConfig(router, rateLimitAdmin, feeAdmin)` (`0xae39a257`) | **BREAKING:** Update `Handoff.s.sol` (lines 28–29, 137, 178, 296) and `LiveConfigFork.t.sol` (line 72) to verify/clear **both** `rateLimitAdmin` and `feeAdmin` to `address(0)`. |
| **`AdvancedPoolHooks`** | Not present (used static `allowlist` array) | Optional `IAdvancedPoolHooks` contract (sender allowlists, ACE policies, extra CCVs); updatable via `updateAdvancedPoolHooks` (`onlyOwner`) | Pass `address(0)` (open, non-custodial bridging; no allowlist). |
| **Remote pool management** | `applyChainUpdates(uint64[], ChainUpdate[])`, `addRemotePool`, `removeRemotePool` | **Identical `ChainUpdate` struct** and `addRemotePool` / `removeRemotePool` signatures | Existing `ConfigureRemote` pattern works cleanly; supports multiple remote pools per chain for zero-downtime v1→v2 transition. |
| **Pool transfer fees** | Not present | Optional `applyTokenTransferFeeConfigUpdates` / `withdrawFeeTokens` | Leave disabled (Ascend takes 0% bridge fee; user pays CCIP fee only). |
| **FTF finality config** | Not supported (reverts `FTFNotSupportedOnPoolV1`) | `setMinBlockConfirmations(uint16)` (`0xd4d6de23`), default full finality | Leave at default (full finality) during migration. |

### Exact 4-Byte Selectors (Verified via `cast sig`)

- Old v1.5.1 `setChainRateLimiterConfig(uint64,(bool,uint128,uint128),(bool,uint128,uint128))`: `0xcf7401f3`
- New v2.0.0 `setRateLimitConfig((uint64,bool,(bool,uint128,uint128),(bool,uint128,uint128))[])`: `0xdcbd41bc`
- `acceptOwnership()`: `0x79ba5097` (unchanged)
- New v2.0.0 `getCurrentRateLimiterState(uint64,bool)`: `0x2422ac45`
- New v2.0.0 `setDynamicConfig(address,address,address)`: `0xae39a257`
- New v2.0.0 `setMinBlockConfirmations(uint16)`: `0xd4d6de23`

---

## 3. Governor Allowlist Impact & Dec 27 Timing Coordination

### Why All 9 Governors Must Be Redeployed

In `contracts/script/Deploy.s.sol` (`_allowlist`) and `contracts/script/RedeployGovernor.s.sol` (`allowlist`), the immutable 9-entry allowlist has two pool entries:

- **Entry 5:** `(address(d.pool), TokenPool.setChainRateLimiterConfig.selector)` → becomes **`(address(newPool), TokenPool.setRateLimitConfig.selector)`** (`0xdcbd41bc`) — *or removed entirely if Kevin decides rate limits should be Safe-only per `docs/SECURITY-REVIEW.md` M-2*.
- **Entry 8:** `(address(d.pool), bytes4(keccak256("acceptOwnership()")))` → becomes **`(address(newPool), 0x79ba5097)`**.

Because `AscendGovernor` stores its allowlist immutably at construction, **all 9 Governors must be redeployed** pointing at the new v2.0.0 pool addresses and updated selector, reusing the existing Timelock on each chain (exact same pattern used on Polygon Amoy on Dec 25).

### Critical Coordination with Dec 27, 2026 (3:26–3:45 PM ET) Ownership Step 1

On Dec 25, the deployer transferred `AscendDEX` and `AscendStaking` ownership (2-step) to the 9 Timelocks and scheduled `acceptOwnership()` batches ready Dec 27 at 3:26–3:31 PM ET. The scheduled routine at **Dec 27, 3:45 PM ET** runs `ownership-step1-finish.py`, which:
1. Calls `timelock.executeBatch(...)` so the Timelock accepts DEX and Staking ownership.
2. Has the deployer renounce `PROPOSER_ROLE`, `CANCELLER_ROLE`, and **`DEFAULT_ADMIN_ROLE`** on all 9 Timelocks.

**Why step (2) MUST be deferred:**
- Redeploying a Governor on an existing Timelock requires `timelock.grantRole(PROPOSER_ROLE, newGov)`, `timelock.grantRole(CANCELLER_ROLE, newGov)`, `timelock.revokeRole(PROPOSER_ROLE, oldGov)`, and `timelock.revokeRole(CANCELLER_ROLE, oldGov)`.
- Those role changes require `DEFAULT_ADMIN_ROLE` on the Timelock.
- After the deployer renounces `DEFAULT_ADMIN_ROLE`, only the Timelock itself holds `DEFAULT_ADMIN_ROLE`, and **no existing Governor or Safe can propose Timelock role changes** (Timelock is not in the Governor allowlist, and no Safe is wired on testnet yet).
- **Result if renounced too early:** All 9 Timelocks would be permanently locked to the old v1.5.1 Governors, and DEX + Staking (now owned by those Timelocks) could not be moved to a new Timelock either.

### Exact Safe Sequence Around Dec 27

1. **Dec 27, 3:45 PM ET (Ownership Step 1 — modified):** Run `executeBatch` on all 9 Timelocks so DEX & Staking ownership transfers cleanly to the Timelocks. **Do NOT renounce `DEFAULT_ADMIN_ROLE` yet** (keep deployer as `DEFAULT_ADMIN_ROLE` until step 6 below; deployer may optionally renounce `PROPOSER_ROLE` and `CANCELLER_ROLE` or defer all three together).
2. **After Unichain & Ink USDC work completes:** Execute the CCIP 2.0 pool migration (Section 4 below) on all 9 chains.
3. **Immediately after `setPool` cutover & verification:** Update `RedeployGovernor.s.sol` (new selector `0xdcbd41bc` or 8-entry allowlist if M-2 is adopted) and run it on all 9 chains against the **same Timelocks**:
   - Deploy new `AscendGovernor` (1-day voting delay, 5-day voting period, updated allowlist pointing to new v2.0.0 pool).
   - `timelock.grantRole(PROPOSER_ROLE, newGov)` & `timelock.grantRole(CANCELLER_ROLE, newGov)`.
   - `timelock.revokeRole(PROPOSER_ROLE, oldGov)` & `timelock.revokeRole(CANCELLER_ROLE, oldGov)`.
   - Verify `hasRole` onchain and update `Governor` in `deployments/<chainId>.json`.
4. **After CCIP 2.0 migration + Governor redeployment are verified:** Either renounce deployer's Timelock `DEFAULT_ADMIN_ROLE` (completing Step 1 cleanly) OR keep it until the final full governance handoff (when the Safe is wired and ASC/Pool/Registry/Messenger are transferred).

---

## 4. Ordered Per-Chain Migration Steps (Zero-Downtime, In-Flight Safe)

Follows Chainlink's official **Burn & Mint V1 → V2** migration guide across all 9 chains. **Order across chains matters:** deploy and wire *all 9* v2 pools before calling `setPool` on *any* chain (all-at-once cutover).

### Phase 0: Code & Dependency Prep (Before Any Tx)
1. Upgrade `@chainlink/contracts-ccip` to `v2.0.0` in `contracts/` (via `npm install @chainlink/contracts-ccip@2.0.0` or updating the git submodule + `contracts/foundry.toml` remapping, aligned with `smartcontractkit/docs-cct-foundry`).
2. Update `contracts/script/Deploy.s.sol`, `contracts/script/RedeployGovernor.s.sol`, `contracts/script/Handoff.s.sol`, and `contracts/test/fork/LiveConfigFork.t.sol` for v2.0.0 interfaces.
3. Write a dedicated idempotent Foundry script `contracts/script/MigrateCcip2.s.sol` with explicit sub-commands: `deployPools`, `configurePools`, `cutover`, and `cleanup`.
4. Run `forge test` + fork simulation test (`Ccip2MigrationFork.t.sol`) on Base Sepolia and Polygon Amoy forks.
5. Pre-flight check on all 9 chains: verify deployer balances, `TokenAdminRegistry.getTokenConfig(ASC).administrator == deployer`, `ASC.owner() == deployer`, `ASC.mintersLocked() == false`, and record all 9 existing v1.5.1 pool addresses as `previousTokenPool`.

### Phase 1: Deploy v2.0.0 Pools & Grant Mint/Burn (All 9 Chains — Zero Traffic Impact)
For each of the 9 chains:
1. Deploy `BurnMintTokenPool(IBurnMintERC20(ASC), 18, address(0), rmnProxy, ccipRouter)`.
2. Verify `newPool.typeAndVersion()` returns `"BurnMintTokenPool 2.0.0"` and `newPool.owner() == deployer`.
3. Call `ASC.setMinter(address(newPool), true)` (grants both mint and burn permissions on `AscendToken`; old v1.5.1 pool keeps its minter role for now so in-flight transfers stay safe).
4. Record `newPool` address in a temporary migration manifest (do **not** overwrite `deployments/<chainId>.json`'s `TokenPool` until Phase 3 cutover, or store as `TokenPoolV2` first).

### Phase 2: Configure Remote Chains with BOTH Old & New Pools (All 9 Chains)
For each of the 9 chains, call `newPool.applyChainUpdates(new uint64[](0), chainsToAdd)` once with all configured remote lanes from `NetworkConfig.lanes(chainId)`:
- `remoteChainSelector`: remote chain selector
- `remotePoolAddresses`: **2-element array `[abi.encode(oldV1RemotePool), abi.encode(newV2RemotePool)]`**
- `remoteTokenAddress`: `abi.encode(remoteASC)`
- `outboundRateLimiterConfig`: `{ isEnabled: true, capacity: 100_000e18, rate: 1_157407407407407407 }` (100k ASC/day)
- `inboundRateLimiterConfig`: `{ isEnabled: true, capacity: 100_000e18, rate: 1_157407407407407407 }` (100k ASC/day)

**Verification before cutover (read-only on all 9 chains):**
- `newPool.getSupportedChains()` matches expected lane count (7, 5, 8, 7, 6, 2, 4, 4, 3).
- For every lane, `newPool.isRemotePool(sel, abi.encode(oldRemotePool)) == true` and `newPool.isRemotePool(sel, abi.encode(newRemotePool)) == true`.
- `newPool.getCurrentRateLimiterState(sel, false)` matches 100k ASC capacity and ~1.157 ASC/s rate for both outbound and inbound.
- `newPool.getDynamicConfig()` returns `(ccipRouter, address(0), address(0))`.
- `newPool.getAdvancedPoolHooks() == address(0)`.

### Phase 3: Atomic Cutover (`setPool`) Across All 9 Chains
For each of the 9 chains:
1. Call `TokenAdminRegistry.setPool(ASC, address(newPool))`. *(Do NOT call `proposeAdministrator` or `acceptAdminRole` — deployer is already the registered administrator.)*
2. Verify `TokenAdminRegistry.getPool(ASC) == address(newPool)`.

**How in-flight messages stay safe during cutover:**
- Any message sent **before** `setPool` was burned by the source's v1.5.1 pool and carries `sourcePoolAddress = oldV1RemotePool`.
- When it arrives at the destination **after** `setPool`, the OffRamp routes it to the destination's **new v2.0.0 pool**, which accepts it because `oldV1RemotePool` is in its `remotePoolAddresses` list, and mints ASC to the recipient.
- Any message sent **after** `setPool` on chain A while chain B hasn't yet executed `setPool` (the few-minute cutover window): to be 100% immune even during the 2-minute cutover window between chain 1 and chain 9, either (a) cut over all 9 chains rapidly in one script run when no testnet transfers are active, OR (b) optionally call `oldV1Pool.addRemotePool(sel, abi.encode(newV2RemotePool))` beforehand (unnecessary if no user bridges during the 2-minute testnet cutover window).

### Phase 4: Redeploy Governors (All 9 Chains) & Update Repo / Site
1. Update `deployments/<chainId>.json` (`TokenPool` = new v2.0.0 address, move old address to `previous.TokenPoolV1`).
2. Run updated `RedeployGovernor.s.sol` on all 9 chains (reusing existing Timelocks; grant `PROPOSER_ROLE`/`CANCELLER_ROLE` to new Governor, revoke from old Governor). Update `Governor` in `deployments/<chainId>.json`.
3. Update `web/lib/tokenPoolAbi.ts`, `web/components/CrossChainStatus.tsx`, `web/app/bridge/page.tsx`, run `pnpm sync:deployments`, `pnpm typecheck`, `pnpm test`, `pnpm build`.

### Phase 5: End-to-End Testnet Bridge Validation
1. Execute live testnet ASC bridge(s) via the Router (e.g., Base Sepolia → Polygon Amoy and Polygon Amoy → Base Sepolia, plus one L2↔L2 lane such as Base Sepolia → Arbitrum Sepolia).
2. Confirm:
   - Source burn occurs via `newPool` (`LockedOrBurned` event on v2.0.0 pool).
   - Destination mint occurs via `newPool` (`ReleasedOrMinted` event on v2.0.0 pool), exact amount received (0% bridge fee).
   - `/api/ccip?q=<txHash>` and `BridgeTracker.tsx` track the CCIP 2.0 message through all stages to `Delivered`.
   - `CrossChainStatus.tsx` and `/bridge` display live v2.0.0 rate-limit buckets cleanly.
   - `scripts/health_check.py` passes 9/9 chains with 0 FAILs.

### Phase 6: Cleanup (After ≥ 1–2 Hours & Zero In-Flight v1 Messages)
Confirm on CCIP Explorer that zero v1.5.1 messages remain in flight, then on all 9 chains:
1. For every configured lane, call `newPool.removeRemotePool(remoteSelector, abi.encode(oldV1RemotePool))` (46 calls total across 9 chains).
2. Call `ASC.setMinter(oldV1Pool, false)` (9 calls total) so the retired v1.5.1 pools can never mint or burn ASC again.
3. Re-run `scripts/health_check.py` and `LiveConfigFork.t.sol`.

*(If an unexpected stuck v1 message were ever discovered after cleanup, `newPool.addRemotePool(sel, abi.encode(oldV1RemotePool))` immediately unblocks it while the deployer still owns the pool.)*

**Total Transaction Count Across All 9 Chains:**
- Phase 1 (deploy + `setMinter`): **18 txs** (2/chain)
- Phase 2 (`applyChainUpdates`): **9 txs** (1/chain)
- Phase 3 (`setPool`): **9 txs** (1/chain)
- Phase 4 (redeploy Governor + 4 Timelock role txs): **45 txs** (5/chain)
- Phase 5 (e2e test bridges): **2–3 txs**
- Phase 6 (`removeRemotePool` × 46 + `setMinter(old, false)` × 9): **55 txs**
- **Grand total: ~138–139 transactions** across 9 chains (scripted via Foundry).

---

## 5. V1 Deprecation & Settlement Speed (Faster-Than-Finality)

### V1 Deprecation / Deadlines
- **TokenPool v1.5.1 / v1.6.x:** **No retirement deadline announced** by Chainlink. `OnRamp 2.0.0` is backward-compatible with `IPoolV1` pools. However, v1 pools cannot use CCIP 2.0 features (FTF, `AdvancedPoolHooks`, multi-CCV policies), and migrating now ensures the upcoming external audit covers the production v2.0.0 pools and updated Governor allowlist.
- **CCIP API v1 (`https://api.ccip.chain.link/v1`):** **Permanently retired Nov 30, 2026** (returns `410 Gone`). Replaced by `https://api.ccip.chain.link/v2` (`GET /messages/{messageId}`, `GET /lanes/latency`). Ascend's `web/app/api/ccip/route.ts` currently proxies `https://ccip.chain.link/api/h/atlas` (not `api.ccip.chain.link/v1`), which still works, but we should verify CCIP 2.0 message indexing during Phase 5 and consider migrating to the official documented v2 API.

### Settlement Speed & Faster-Than-Finality (FTF)
- **Current behavior (~17–30+ min):** Dominated by full source-chain finality (Base ~18 min, Polygon Amoy ~17 min, Ethereum Sepolia ~13 min).
- **CCIP 2.0 FTF capability:** Allows transfers to settle after a configurable block confirmation depth or `WAIT_FOR_SAFE_FLAG` (cutting delivery from ~19 minutes down to **~24 seconds – a few minutes** on supported lanes).
- **All-layer opt-in required:** FTF only activates if **all** layers opt in:
  1. **Sender:** uses `ExtraArgsV3` with `requestedFinalityConfig` (currently `web/lib/ccip.ts` uses `ExtraArgsV2`, which always requests full finality).
  2. **TokenPool:** owner enables via `setMinBlockConfirmations(uint16)` AND configures a separate FTF rate-limit bucket via `setRateLimitConfig(..., customBlockConfirmations: true)`.
  3. **CCV (Committee Verifier) & Executor:** Chainlink's lane CCV and Executor must also allow the requested finality mode.
- **Security tradeoff:** **Source-chain reorg risk.** If a source chain reorgs after `N` confirmations before reaching finality, the source `burn` can be reverted while the destination `mint` has already finalized — creating **unbacked ASC** on the destination chain. CCIP 2.0 bounds this exposure via the separate FTF rate-limit bucket (e.g., capping FTF volume far below the 100k ASC/day full-finality limit).
- **Recommendation for Ascend:** Keep **full finality only (FTF disabled)** during this migration. `ExtraArgsV2` in `web/lib/ccip.ts` stays untouched and zero reorg risk is introduced. If Kevin wants faster UX later, enable FTF as a separate decision with a small capped FTF bucket (e.g., 1,000–5,000 ASC/day) and clear UI disclosure.

---

## 6. Site, API, SDK, Health-Check & Test Changes

| Component | File(s) | Required Change |
| --- | --- | --- |
| **TS SDK** | `web/package.json` | **None required.** Site uses `viem` + `wagmi` directly against the Router (no `@chainlink/ccip-sdk` dependency). Router address, `ccipSend`, `getFee`, and `ExtraArgsV2` are unchanged. |
| **Pool Read ABI (BREAKING)** | `web/lib/tokenPoolAbi.ts` | Replace `getCurrentOutboundRateLimiterState` & `getCurrentInboundRateLimiterState` with `getCurrentRateLimiterState(uint64 remoteChainSelector, bool customBlockConfirmations)` returning `(TokenBucket outbound, TokenBucket inbound)`. Keep `getSupportedChains`. |
| **Bridge & Status UI (BREAKING)** | `web/components/CrossChainStatus.tsx` (L59, L64), `web/app/bridge/page.tsx` (L83) | Switch to `getCurrentRateLimiterState(selector, false)` (cuts `CrossChainStatus` pool multicalls in half: 1 call/lane instead of 2). |
| **Deployment Sync** | `web/scripts/sync-deployments.mjs` | Run `pnpm sync:deployments` after updating `deployments/<chainId>.json` (`TokenPool` + `Governor`). |
| **CCIP Status Proxy** | `web/app/api/ccip/route.ts` | Verify `ccip.chain.link/api/h/atlas` indexes CCIP 2.0 messages in Phase 5; optionally migrate to official `https://api.ccip.chain.link/v2/messages/{id}`. |
| **Health Check** | `scripts/health_check.py` | `getSupportedChains()(uint64[])` is unchanged. Add checks: (1) `TokenPool.typeAndVersion()` starts with `"BurnMintTokenPool 2.0"`, (2) `TokenAdminRegistry.getPool(ASC) == d["TokenPool"]`, (3) after cleanup, `ASC.isMinter(oldV1Pool) == false`. |
| **Contracts & Scripts** | `contracts/script/Deploy.s.sol`, `RedeployGovernor.s.sol`, `Handoff.s.sol` | Update constructor (`address(0)` for `advancedPoolHooks`), allowlist selector (`0xdcbd41bc`), and `Handoff.s.sol` (`getDynamicConfig` / `setDynamicConfig` clearing both `rateLimitAdmin` and `feeAdmin`). |
| **Forge & Web Tests** | `contracts/test/fork/LiveConfigFork.t.sol`, new `Ccip2MigrationFork.t.sol`, Governor unit test, Vitest | Update `LiveConfigFork.t.sol` (L63–64, L72); add fork test simulating full v1→v2 cutover + in-flight v1 `releaseOrMint` + cleanup; add Governor allowlist test for `0xdcbd41bc` and rejection of `0xcf7401f3`; update web unit tests for new ABI. |

---

## 7. Per-Chain Gas Estimates & Deployer Balance Check

Conservative upper-bound gas model per chain:
- **Pool migration:** Deploy `BurnMintTokenPool` v2.0.0 (~2.20M) + `ASC.setMinter(new, true)` (~0.05M) + `applyChainUpdates` (~0.18M + 0.16M × lanes) + `setPool` (~0.065M) + cleanup `removeRemotePool` (0.055M × lanes) + `setMinter(old, false)` (~0.035M).
- **Governor redeploy:** Deploy `AscendGovernor` (~2.40M, calibrated to Amoy Dec 25 actual: 0.2656 POL ≈ 2.41M gas) + 4 Timelock `grantRole`/`revokeRole` calls (~0.22M).

| Chain | Lanes | Total Est. Gas | Pool Migration Cost | Governor Redeploy Cost | Total Est. Cost | Deployer Balance | Est. Remaining | Status |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Base Sepolia | 7 | 6.66M | 0.000024 ETH | 0.000016 ETH | **0.000040 ETH** | 0.049083 ETH | 0.049043 ETH | Plentiful |
| **Polygon Amoy** | 5 | 6.22M | 0.396550 POL | 0.288200 POL | **0.684750 POL** | **1.074200 POL** | **0.389450 POL** | **Tight** (add ~0.05 POL for e2e test bridge → ~0.34 POL left; recommend ~0.5 POL faucet buffer) |
| Ethereum Sepolia | 8 | 6.87M | <0.000001 ETH | <0.000001 ETH | **0.000001 ETH** | 0.532337 ETH | 0.532336 ETH | Plentiful |
| Arbitrum Sepolia | 7 | 6.66M | 0.000081 ETH | 0.000052 ETH | **0.000133 ETH** | 0.036221 ETH | 0.036088 ETH | Plentiful |
| OP Sepolia | 6 | 6.44M | 0.000004 ETH | 0.000003 ETH | **0.000006 ETH** | 0.036318 ETH | 0.036312 ETH | Plentiful |
| Linea Sepolia | 2 | 5.58M | 0.000109 ETH | 0.000097 ETH | **0.000206 ETH** | 0.019410 ETH | 0.019204 ETH | Plentiful |
| Robinhood Testnet | 4 | 6.01M | 0.000034 ETH | 0.000026 ETH | **0.000060 ETH** | 0.022362 ETH | 0.022302 ETH | Plentiful |
| Unichain Sepolia | 4 | 6.01M | 0.000005 ETH | 0.000004 ETH | **0.000009 ETH** | 0.040170 ETH | 0.040161 ETH | Plentiful |
| Ink Sepolia | 3 | 5.79M | 0.000003 ETH | 0.000003 ETH | **0.000006 ETH** | 0.040323 ETH | 0.040317 ETH | Plentiful |

---

## 8. Risks, Rollback & Audit Scope Impact

### Top Risks & Mitigations
1. **Dec 27 Timelock `DEFAULT_ADMIN_ROLE` renounce bricks Governor upgrade (HIGH):** Mitigate by holding `DEFAULT_ADMIN_ROLE` renounce during Dec 27's Step 1 finish until after CCIP 2.0 Governors are wired.
2. **Premature cleanup strands an in-flight v1 transfer (MEDIUM):** Mitigate by waiting ≥1–2 hours after `setPool` and checking CCIP Explorer for zero pending v1 messages. Recovery is trivial while deployer owns the pool: call `newPool.addRemotePool(sel, abi.encode(oldV1Pool))`.
3. **Site rate-limit readout breaks during cutover (MEDIUM):** Deploy the `web/lib/tokenPoolAbi.ts` update immediately alongside the `deployments/*.json` sync (or make `CrossChainStatus` gracefully handle empty reads during the brief window).
4. **Polygon Amoy gas spike runs out of POL mid-migration (LOW–MEDIUM):** Top up ~0.5 POL on Amoy before running Phase 1, or run Amoy first when gas is ≤110 gwei.
5. **Dual-minter window before cleanup (LOW):** Both old and new pools hold `ASC` minter role between Phase 1 and Phase 6. Neither can be called by arbitrary users (only the Chainlink Router's OnRamp/OffRamp), and Phase 6 revokes the old pool's minter role.

### Rollback Plan
- **Before Phase 3 (`setPool`):** Zero production impact. Simply call `ASC.setMinter(newPool, false)` and discard the v2 pools.
- **After Phase 3 (`setPool`), before Phase 6 (cleanup):** Instant rollback per chain via `TokenAdminRegistry.setPool(ASC, oldV1Pool)`. Because the old v1 pool still holds its minter role and remote-pool configs, traffic immediately reverts to v1.5.1. (If any v2 messages are in flight during rollback, add `newV2RemotePool` to the old v1 pool via `addRemotePool`.)
- **Governor rollback:** While deployer retains Timelock `DEFAULT_ADMIN_ROLE`, re-grant `PROPOSER_ROLE`/`CANCELLER_ROLE` to the old Governor and revoke the new one.

### Audit Scope Impact
- **Positive / cleaner scope:** Chainlink's `BurnMintTokenPool` v2.0.0 is an audited Chainlink standard contract (out of Ascend's custom-code audit scope, same as v1.5.1), so migrating does **not** expand custom Solidity LoC for the auditor.
- **Must happen BEFORE code freeze:** Because the Governor allowlist selector (`0xdcbd41bc`) and `Handoff.s.sol` (`getDynamicConfig` / `setDynamicConfig`) change, migrating now ensures the external audit reviews the exact governance allowlist and handoff script that will go to mainnet, with zero post-audit redeploys.

---

## 9. Decisions Needed From Kevin Before Execution

1. **Dec 27 Step 1 coordination:** Confirm holding the deployer's Timelock `DEFAULT_ADMIN_ROLE` renounce on Sunday Dec 27 (3:45 PM ET) while still executing the DEX & Staking ownership acceptances, so we can redeploy and wire the 9 CCIP 2.0 Governors cleanly afterward.
2. **Governor allowlist M-2 (`setRateLimitConfig`):** Should the redeployed Governors include `TokenPool.setRateLimitConfig` (`0xdcbd41bc`) on the allowlist (matching current testnet behavior), or drop it so bridge rate limits are Safe-only (per `docs/SECURITY-REVIEW.md` M-2)?
3. **Settlement speed (FTF):** Confirm migrating with **full finality only (FTF disabled)** first, keeping zero reorg risk and leaving `ExtraArgsV2` unchanged.
4. **Polygon Amoy POL buffer (optional):** Current 1.0742 POL is enough at 110 gwei (~0.34 POL left after migration + e2e test), but a ~0.5 POL faucet top-up removes gas-spike risk.

---

## 10. Execution Record (2026-12-26 ET)

- **Status:** Phases 1–4 complete across all 9 chains (**92/92 txs succeeded, 0 failed**). 8 live e2e bridges sent touching all 9 chains (in flight awaiting full finality). Phase 6 cleanup pending bridge settlement.
- **Hard constraints verified on all 9 chains:**
  - Dec 27 DEX/Staking `acceptOwnership()` batch `isOperationPending == true` on all 9 Timelocks.
  - Deployer still holds `DEFAULT_ADMIN_ROLE`, `PROPOSER_ROLE`, `CANCELLER_ROLE` on all 9 Timelocks (zero roles renounced).
  - `newPool.typeAndVersion() == "BurnMintTokenPool 2.0.0"`, `TokenAdminRegistry.getPool(ASC) == newPool`, dual remote pools (old + new) active.
  - `newGovernor` has `PROPOSER` + `CANCELLER`, 86400s/432000s windows, `isAllowedCall(newPool, 0xdcbd41bc) == true`, `isAllowedCall(newPool, 0x79ba5097) == true`, self-targeting disabled; `oldGovernor` roles revoked.

### Deployed Addresses & Gas Spent

| Chain | Chain ID | New TokenPool (v2.0.0) | New Governor (86400/432000) | Txs | Total Fee (incl. bridge fees) |
| --- | ---: | --- | --- | ---: | ---: |
| base | 84532 | `0xC70261Fa49EFfa93924918e1C352A8dC7Bd8E072` | `0x30a373508B079A5Cb12564Babde05d6f2E2f20a4` | 13 (0 fail) | 0.001442 ETH |
| sepolia | 11155111 | `0x4818c173c405d93A97F9FC7bABd67Ab5DEcff61A` | `0x3A3fF8B66A87C3dBb1C94893EE19B38c287b3291` | 15 (0 fail) | 0.002070 ETH |
| arbitrum | 421614 | `0xfD06EA791Df4878583C16C693A489Cd39Ad93E2C` | `0x0e22c9B30b1A136f128fD946FAfFe354BA962942` | 9 (0 fail) | 0.000229 ETH |
| op | 11155420 | `0x1EB8a7e7bc13d11bD7d5067774563Ada030370b9` | `0x4ce77eDEB8cE683a1cF8eD5238a66580d71127F5` | 9 (0 fail) | 0.000000 ETH |
| linea | 59141 | `0x126A934b04efAB194Ab3A20b01E3b7Af4B8825e7` | `0xEf2b0fad0CB000931189482508D8Bf5B33E86d50` | 9 (0 fail) | 0.000354 ETH |
| robinhood | 46630 | `0x5AFC7ce1E35E217a2673E1d23FD048C374748782` | `0xaa4dC3b5adCdBA5295b1c057F9D0B24DcBa5982d` | 9 (0 fail) | 0.000103 ETH |
| unichain | 1301 | `0xa7063e3AafB214245d4A051D57642F9c8D60F0ce` | `0x9a02edB036D723822013c8ce97ea443f8ef5c9E3` | 9 (0 fail) | 0.000005 ETH |
| ink | 763373 | `0xbA495e6bC94b163967b5F695BbD4198a46507e75` | `0xe3a7E59Ff7ae18B7712F96d5FF8A98f3A144F823` | 9 (0 fail) | 0.000010 ETH |
| amoy | 80002 | `0xd13C1F492aD2835cE4DfB3a09370614FB6452B29` | `0x1DFcCA19B9121076E18CFA6d0eC2cd0F4310b747` | 10 (0 fail) | 0.662863 POL |

### Live E2E Test Bridges (In Flight)

| Route | Amount | Source Tx | CCIP Message ID | Status |
| --- | --- | --- | --- | --- |
| base → amoy | 5 ASC | `0xf5c956032e81379e54a88da9e378652ae66fd5855cb966a73d6f73386330cf64` | `0x6616966d2d593019ba43ab3b2bf38a62eb7fb805e44a961c5b92e529730b2cc9` | SENT |
| base → sepolia | 5 ASC | `0xca1e744feafd44200f0c2b054871ef4ca64d0589fcb4e755e2e2c40f7ab56e60` | `0x79d04de00ae80369827b2f069e430b142b4912db1426033f31d485e6bf264bb2` | SENT |
| base → arbitrum | 5 ASC | `0x0c992f89be76946a20387394b7fed9aa6cbde1f7d99a9c39ead85c6064658077` | `0xff542119ed4ecae1abb4c5cfa774abba9721c54a34be84dd2baafe0b679dbc5f` | SENT |
| sepolia → linea | 5 ASC | `0x360cc216cf440a5d349027e2a6c2816c139b1e6cf2870d6f6a30dc9e4191ac99` | `0xe0660bde0351821a9cf166c5b7bb38dd34bee517dbadf54484c0559bd22c23b4` | SENT |
| sepolia → op | 1 ASC | `0x9ec46c268e376c4ac9ee0e1c7cb7dd456e3bf025d7aa4cf89ed7e9a36df2b0f1` | `0x4d5321e4640291676fbdebc900771769bfaab5f84d08bd711f4a12c14293fc14` | SENT |
| sepolia → robinhood | 1 ASC | `0xf998f3f9068be36a04cbfa1b27ecf908b1430231e5231787ec4a1eb9f5a3be73` | `0xa5ea8ed0be65493a58c709240092236a0313c71817aff247b3cf9ea02cd37f74` | SENT |
| sepolia → unichain | 1 ASC | `0x2c5dcf8c016dcf8259333da44291f927797daf3f696b1b4e6d86e767efd95dbf` | `0xcca94456b0a0e30ea80f96b6891308e50765f4f15260e63d46b8b8bda89af4bb` | SENT |
| sepolia → ink | 1 ASC | `0x76b4978cb3bac2c22dd4b7ab9781176213b159a7ae8ce9fe0c279add1e8d1822` | `0xee0169334c01aa386cca44cafb3f3c2d23df7b048d9daab1a8523cbc928b2a53` | SENT |

*(Note: `amoy → base` return leg was not sent because its Chainlink CCIP fee is `2.799582 POL` while deployer holds `0.4113 POL` + `0 LINK` on Amoy; stopped to protect Amoy's gas reserve per constraint #4.)*

### Full Transaction Log
See `/workspace/ascend-finance-logs/ccip2-migration-2026-12-26.txs.jsonl` (92 records).


### Amoy Delivery Gas Fix, Manual Execution & Fresh Test (2026-12-26, afternoon ET)

**Root cause of the Base → Amoy failure.** The failed delivery tx `0x6bfc73388ebdf625f5503fe528f3b463c0251dac1aecec5847445762aeb0de3a` on the Amoy OffRamp `0x477155aa08a592e44616801fc3efb33c47e312d0` recorded `ExecutionStateChanged` = FAILURE with `TokenHandlingError(ASC, "")` (empty inner error, typical of out-of-gas). The message carried `executionGasLimit = 459000`, built from the FeeQuoter default `defaultTokenDestGasOverhead = 90000` for Amoy. The executor set the tx gas limit to exactly 459000. Amoy charges more gas than a standard EVM replay: a Foundry replay of the same calldata succeeds at about 342k gas, but on the real node the retry only succeeds from about 463k tx gas upward (`eth_call` at latest reverts with `NoStateProgressMade` at 459000 and succeeds at 1,000,000). The successful manual execution used 452,939 gas, and the later automatic delivery used 470,795 gas, both above what the 459,000 limit left available.

**Fix: pool token-transfer fee config for destination Amoy** (`applyTokenTransferFeeConfigUpdates`, v2.0.0 ABI). Value written on each source pool: `destGasOverhead=200000, destBytesOverhead=32, finalityFeeUSDCents=0, fastFinalityFeeUSDCents=0, finalityTransferFeeBps=0, fastFinalityTransferFeeBps=0, isEnabled=true`. Read back on every pool with `getTokenTransferFeeConfig` = `(200000, 32, 0, 0, 0, 0, true)` and `getFee` = `(0, 200000, 32, 0, true)`.

| Source pool (v2.0.0) | Tx | Gas used |
| --- | --- | ---: |
| base `0xC70261Fa49EFfa93924918e1C352A8dC7Bd8E072` | `0xa7feb5bc18ec9f87b6c8d3fde8a2d1e4f64e1563ac8cfbe98f8733a4bf77157e` | 57,242 |
| sepolia `0x4818c173c405d93A97F9FC7bABd67Ab5DEcff61A` | `0xa3e8a4f88fd283c2f6709d56fe79d90ece8cdff1ee04f3d0f94e014aef278332` | 139,262 |
| arbitrum `0xfD06EA791Df4878583C16C693A489Cd39Ad93E2C` | `0x11e537b5cf0bed6fbc167821c32f5e6f0543790efe11b6c5b2308dbe92bfc071` | 57,242 |
| op `0x1EB8a7e7bc13d11bD7d5067774563Ada030370b9` | `0x44ccfc50518089ef49b519a931c05c66c5c7bc99dc45cc02ef78a3bdbd81cb92` | 57,242 |
| robinhood `0x5AFC7ce1E35E217a2673E1d23FD048C374748782` | `0xfc00b4e487e29c2ecf421d9745af603e22a3a914f49f7c21128af3cb7ec561a0` | 57,242 |

Linea, Unichain and Ink have no lane to Amoy. Measured `releaseOrMint` on Amoy is 112,871 gas including the 81,384-gas ERC20Votes `ASC.mint`; 200,000 gives about 77% margin over that.

**Other lanes checked.** Every other test delivery succeeded. Execution gas used vs the limit the executor sent: Base→Sepolia 512,032 / 1,630,320; Base→Arbitrum 309,484 / 459,000; Sepolia→Linea 304,602 / 383,800; Sepolia→OP 309,592 / 383,800; Sepolia→Robinhood 309,451 / 383,800; Sepolia→Unichain 304,614 / 604,700; Sepolia→Ink 309,556 / 604,700. Destinations other than Amoy replay at the same gas on-chain (Arbitrum replay = 309,484, matching the receipt), and each keeps at least ~74k gas of margin. No other lane needed a change. Note: lanes into Sepolia already get a 270,000 default token gas overhead.

**Manual execution of the stuck 5 ASC.** Called the permissionless `OffRamp.execute(encodedMessage, ccvs, verifierResults, gasLimitOverride)` on Amoy with the original calldata and a tx gas limit of 800,000 (the `gasLimitOverride` argument only affects the receiver callback, which is 0 for a token-only transfer, so the tx gas limit is what matters). Tx `0x80eaf885afc03696880c05274ed614a98a4fa29acfbd20d7a84e9de86bc9cf46`, status 1, gas used 452,939, fee 0.027176 POL. `getExecutionState` = 2 (SUCCESS), 5 ASC minted to the deployer, CCIP API status SUCCESS.

**Fresh test Sepolia → Amoy, 1 ASC, after the fix.** Source tx `0xe47b3338342c2ce733330b6b810c72e9a98e9292cc91fce3b4fb06234790fb23` sent 14:21:37 ET, CCIP fee 0.000349 ETH, message `0x2bc0051f5741a343fa21ea4672f076415bd50d06defeb1cb573a6037ab967cd4`. The message now carries `executionGasLimit = 569000` (459,000 + 110,000). Delivered automatically: dest tx `0x605089b1926c221bcec5ba93ba1dabe92f59acd572d7ef16f2067f8c3858aee2`, execution state SUCCESS, 1 ASC minted, gas used 470,795 of the 569,000 limit. CCIP API showed SUCCESS at 14:39 ET (about 18 minutes).

**Still on hold (waiting on Kevin funding Amoy with LINK or POL):** Amoy → Base return leg, and Phase 6 cleanup (remove old v1 remote pools, revoke old pool minters).

**Checks:** forge 125 passed; web vitest 225 passed; `health_check.py` 145 checks, 0 FAIL, 1 WARN (Amoy USDC/WPOL drift −210 bps). Dec 27 `acceptOwnership` batches still pending on all 9 timelocks; deployer still holds ADMIN/PROPOSER/CANCELLER on all 9. Deployer Amoy balance 0.384161 POL.

## Phase 6 Cleanup & Amoy Return-Leg Check (2026-12-26, evening ET)

**Amoy funding.** At 7:13 PM ET a 1.0 POL transfer arrived at the deployer on Amoy from `0x222112d597336cb201221bf3acc0a6230475af99` (tx `0xa8ccd92d6ffc619b95bc6745ad0ed87e520f2452008fcfac90d16fa356ce51d7`), bringing the balance from 0.384161 to 1.384161 POL. The deployer still holds 0 LINK on Amoy.

**Phase 6 cleanup: DONE on all 9 chains.** Ran `ccip2_migrate.py cleanup` after a read-only dry check (the script has no dry-run flag; every old v1 remote pool and old-pool minter flag was read and gas-estimated first). 55 txs, all status 1, sent 19:53–19:58 ET. Afterwards, on every chain and every lane, `isRemotePool(lane, oldV1Pool) == false` and `isRemotePool(lane, newV2Pool) == true`; `ASC.isMinter(oldPool) == false` and `ASC.isMinter(newPool) == true`.

Amoy estimate before sending: 395,261 gas (5 × removeRemotePool at ~70.5k estimate + setMinter ~42.6k). Actual: 348,288 gas, 0.020897 POL at 60 gwei effective.

| Chain | Txs | Fee | Transactions |
| --- | ---: | ---: | --- |
| base | 8 | 0.00000254 ETH | newPool.removeRemotePool(amoy_v1): `0x7be8fdc0dc58de448c2a8cef2079abb09f1e49dbd80dae92fdc4c998bf69cfdf`<br>newPool.removeRemotePool(sepolia_v1): `0x8bbc7dd677d882de01f19dd807c1a5592a36e41bc2e0b9ba1b6fd042cf9dde96`<br>newPool.removeRemotePool(arbitrum_v1): `0x473ab2755e03b11d982a7a74916ceffba972780aef90135a57cb02c3d0e429c1`<br>newPool.removeRemotePool(op_v1): `0x6aafce40a41b4c8975676cfa6873003f807439afa620987bd89746dba99d1603`<br>newPool.removeRemotePool(robinhood_v1): `0xc60471354c92909aaaafcf12ec9f03605da5fd7c99a4a3b0e72a642a81ceacd4`<br>newPool.removeRemotePool(unichain_v1): `0x7f72beb024a7270d3fcf3c98cd6fb0fddd4697aad6a2d2770ec51ad36287bb94`<br>newPool.removeRemotePool(ink_v1): `0x374c270475557802379a9768e8e9afa12c8e604d618ccc0f96d5bb5c20167317`<br>ASC.setMinter(oldPool,false): `0x7b0b22172b98a3efe5669fd319eda4b86f49a2112ecdffb8607d8ce8c2390ce0` |
| sepolia | 9 | 0.00000000 ETH | newPool.removeRemotePool(base_v1): `0xb947c1d0f4f20df7caa78bb1c16bd9ec51d557eb8591d2b302416c7c70e8eedb`<br>newPool.removeRemotePool(amoy_v1): `0x510938a0a294cc9a2692788ab010d45d69b50245b261c81cd1e679b28eceb1f6`<br>newPool.removeRemotePool(arbitrum_v1): `0xd27c84a895ccaf3234129daac91bedd53e83888b32a83bd3fc95115e98ec9087`<br>newPool.removeRemotePool(op_v1): `0xb05a5853f9af4dbe742fb0d740130947adca28e908cd070b070b8f1f8a7a3dc2`<br>newPool.removeRemotePool(linea_v1): `0x64cdd88310c159f85c64a1f98010f30efde1a9e6f8780d0b2e4f2ff59b4b206e`<br>newPool.removeRemotePool(robinhood_v1): `0xc89f5ac5f53aa73d5ec011c6af2df3a0ac8a1eac7b05d9ffb7d8c82638c736f3`<br>newPool.removeRemotePool(unichain_v1): `0x04f337760d085c22f040e6ee2ad8bb31b7fa2147a19dc5896b7a276aa674d4d8`<br>newPool.removeRemotePool(ink_v1): `0xa4b4cf6140937fd0bab7b84534475771e0fec7a8ebb40afcbc60a57d31dd2ea2`<br>ASC.setMinter(oldPool,false): `0x03662269fbd9720faa7136fbb463d38ed8b8ecce777633c4f3283d60a4f482e7` |
| arbitrum | 8 | 0.00000780 ETH | newPool.removeRemotePool(base_v1): `0xd6b455a73d6f57201eebc4608293fafd1f1aacbf7016d4b7e8e09c0b249c05a4`<br>newPool.removeRemotePool(amoy_v1): `0xc5da25bb65d3600c06c0dffac01125e79c9b81999121e148c1a4fa9c41a5e6fe`<br>newPool.removeRemotePool(sepolia_v1): `0xf6d412a6e44c08e7c51142d1005cb16f0b3db579849ebdd32a3e9d2cee9ca30e`<br>newPool.removeRemotePool(op_v1): `0x6549cbaed6936150acd215a3f59b69f9e40dfcb8b64b059ab6ef14f02cce8bee`<br>newPool.removeRemotePool(robinhood_v1): `0x1d97dae24ee6e26cf2d862bf1c8d07752343a5fd3311a78b4809f7408078fba8`<br>newPool.removeRemotePool(unichain_v1): `0x8774f54421ae498fe43c098a1b73bcd5a3831e7640229fe576c1fde7ea07afbb`<br>newPool.removeRemotePool(ink_v1): `0x32245353a173ff8bbb8993f3f42f262821a8bcbc9b2a0a4c2f06a1403eb500f3`<br>ASC.setMinter(oldPool,false): `0xb3b23b7dc7868f90e9da5714d09f65961180a36f78379efd5f4db44729d46a0f` |
| op | 7 | 0.00000000 ETH | newPool.removeRemotePool(base_v1): `0x08ae095782c9b1f9f9f44b6c5e3c1faea2ea2fa22d2ab3c85a635b93def29049`<br>newPool.removeRemotePool(amoy_v1): `0x8a139693f5942ff389c1d8485c868cb1cbd22add16163d661f5a9cf98a94919b`<br>newPool.removeRemotePool(sepolia_v1): `0x497b9aad3e1f3552bd04fc37b7793db6e1ac70928952f438ba0dfe8cd497a25d`<br>newPool.removeRemotePool(arbitrum_v1): `0x1b91071791322978f9cce3f2c9914e4ad748b94f2e13f3c83bc5d4ce3fa1ff36`<br>newPool.removeRemotePool(linea_v1): `0x05107000b209dfcff2eddbb4095e9592e7e8df673459798c8349ad2081df3b95`<br>newPool.removeRemotePool(unichain_v1): `0xbdee317c5d7857de8c42a61a04b87d1fb4d43acf9bfd3d752fd85b22d312e2cf`<br>ASC.setMinter(oldPool,false): `0x1ab63b88ff5bf65069b4d279cebb64f45f6418bf2239a833196bd9a0ed59bfe8` |
| linea | 3 | 0.00000444 ETH | newPool.removeRemotePool(sepolia_v1): `0x6216b1c4528180cbf6d6c5cee2bf27403517143b82f7785d18914a1317e2a3fa`<br>newPool.removeRemotePool(op_v1): `0xea8321ab24d1c0a216fb3923638307b78b9213659c0450eb812966d8b23d0968`<br>ASC.setMinter(oldPool,false): `0x54a8b5261ccbb889e44a09f8633e3b7aca4e25b6a8bdfbfa91b05002e02b88b5` |
| robinhood | 5 | 0.00000212 ETH | newPool.removeRemotePool(base_v1): `0x3764f8df28c6cdfde178ec34705dc95034593cc079aaf03ae712d434a9884647`<br>newPool.removeRemotePool(amoy_v1): `0xf7f719a9d36046ebafe1fd054c314783ef31e87a2a77aa8d65dcffe1918ee7aa`<br>newPool.removeRemotePool(sepolia_v1): `0x90ddbec0a706002d8e250e0d5efc4771382966cb593408638b61709d744df9e0`<br>newPool.removeRemotePool(arbitrum_v1): `0x9b9d2265eb58be8f3b0169a139fa6ca80d917e230d473e6fb07e566fc5505335`<br>ASC.setMinter(oldPool,false): `0xca3bd9d09e94fe3db62aab19a26f7b2593c4e03657e55844f82a6e2a7f8f651d` |
| unichain | 5 | 0.00000011 ETH | newPool.removeRemotePool(base_v1): `0x160f319a5a673cfc439aaa4ce27ed5355349b08d9b9dcd17951f1df39dd95c3a`<br>newPool.removeRemotePool(sepolia_v1): `0xc4564298970f0077f80580ce63de108f955d99f635bc7529710497158c42f83c`<br>newPool.removeRemotePool(arbitrum_v1): `0x0499b9f44a3ab9875b2e7a865ae56b1a65031f2046e1abfac7e3dce6989d4fe7`<br>newPool.removeRemotePool(op_v1): `0x751d90755848d870b175a7119c1d36af7eff7d751bb236c25b8f0c3010866724`<br>ASC.setMinter(oldPool,false): `0xb542f820526277c793aac22e8557949d1f03694e03bf1729ea5d09ade0d244c6` |
| ink | 4 | 0.00000017 ETH | newPool.removeRemotePool(base_v1): `0x50bf30a63230ba9dd96c52dbc5ed148bbdb8120ad69d9c000825786b9489b0ee`<br>newPool.removeRemotePool(sepolia_v1): `0x25374bd1199a768ffe9d27fff32d2f6e7b559b8b91573ef70d2e9c338497d4eb`<br>newPool.removeRemotePool(arbitrum_v1): `0xc02797c884560946463d369e60b52899ec080885e23b8341f78f35d49e4a71ed`<br>ASC.setMinter(oldPool,false): `0x2df1c3e170b815cddfff6fd9e3ba6b5edc388bbba29d4602e529bd5f248b897c` |
| amoy | 6 | 0.02089728 POL | newPool.removeRemotePool(base_v1): `0xeb99bc51e9e3f2aae5707c35b83be4a38ea2eb058fc8a44fa084f48df53f2e8e`<br>newPool.removeRemotePool(sepolia_v1): `0xecc98dfdc44cfc840c7a521f46dc22bcfd1ae33c1704bef0d8e7e8174fec2d30`<br>newPool.removeRemotePool(arbitrum_v1): `0x36a105ee0427de812008ff2004237dc4502de8b0406eead2db9a7a0ca0f24a60`<br>newPool.removeRemotePool(op_v1): `0x9dfff21c804accab3e06e52f5a684cc077ca5f3f542e67e8ebb29029e5b1e19f`<br>newPool.removeRemotePool(robinhood_v1): `0x6319a588c68df24e4334f4acc14ee266c465f8d5563cf0d29494a34daa7885f5`<br>ASC.setMinter(oldPool,false): `0xe391ad919ffd3572f8439b4cb3de07c9911bf87e03a3278abdf0066f8fb62683` |

**Amoy → X return test: NOT SENT (does not fit the budget).** Quotes for 1 ASC from Amoy, native POL fee vs LINK fee (same for the deployer or Kevin's Smart Wallet as receiver):

| Destination | Supported from Amoy | Fee in native POL | Fee in LINK |
| --- | :---: | ---: | ---: |
| Base | yes | 2.799582 | 0.019593 |
| OP | yes | 2.799582 | 0.019593 |
| Robinhood | yes | 2.799582 | 0.019593 |
| Arbitrum | yes | 3.230287 | 0.022928 |
| Sepolia | yes | 36.932950 | 0.273469 |
| Linea | no (UnsupportedDestinationChain) | – | – |
| Unichain | no (UnsupportedDestinationChain) | – | – |
| Ink | no (UnsupportedDestinationChain) | – | – |

Cheapest native quote is 2.799582 POL (Base, OP or Robinhood). The deployer has 1.363263 POL on Amoy; keeping the ~0.05 POL reserve leaves ~1.31 POL, so no native-fee route fits. Paying in LINK would cost only ~0.0196 LINK plus ~0.03 POL of gas, but the deployer holds 0 LINK on Amoy. No bridge transaction was sent.

**Health check:** `scripts/health-check` 145 checks, 0 FAIL, 1 WARN (Amoy USDC/WPOL drift −258 bps). Log: `/workspace/ascend-finance-logs/health-ccip2-cleanup.log`.

**Untouched:** Dec 27 `acceptOwnership` batches still pending on all 9 timelocks (`acceptOperationId` isOperationPending == true); deployer still holds DEFAULT_ADMIN_ROLE on all 9. No roles renounced.

**Deployer Amoy balance after cleanup:** 1.363263 POL, 0 LINK.

## Amoy Return Leg Completed (2026-12-26, ~10:00 PM ET)

The Amoy → Base return leg is done. The deployer's own Amoy USDC/WPOL pool holds only ~0.287 WPOL and rejects USDC→WPOL swaps with `OracleDeviation`, so POL could not come from there. LINK cannot be bridged to Amoy over CCIP: the Sepolia and Base Sepolia LINK pools do not support the Amoy lane, and Amoy LINK has no registered pool. Instead, 0.1 of the deployer's existing Amoy test USDC was swapped for 0.159854 LINK in the community Uniswap V2 fork LINK/USDC pair `0x77effefcede0d4d932348cff3e23e05d84ffae97` on Amoy (transfer `0xa2dd193e…7a69`, swap `0xe3b6f882…2fd7`).

1 ASC was sent Amoy → Base Sepolia with the CCIP fee paid in LINK (0.019593 LINK). Source tx `0x2c98dc93262f2577587888149648c325fa48ee755ea75720ea1a86d54633f925`, message `0xe5c4214d0f1355ad30512c4e54312d7f13b936a561c161a645cd1e771c00aa55`. Delivered with status SUCCESS in about 4 seconds; dest tx `0x83526e465f6a76be1ed272397567736e0865731200cf5cbad87df2ddb2e2f2fb`; deployer ASC on Base 0 → 1. Explorer: https://ccip.chain.link/msg/0xe5c4214d0f1355ad30512c4e54312d7f13b936a561c161a645cd1e771c00aa55

Deployer on Amoy afterwards: 1.311142 POL, 0.140260 LINK, 22.883507 USDC. Health check: 145 checks, 0 FAIL, 1 WARN (Amoy USDC/WPOL drift −260 bps).
