# Ownership & admin model

## What "admin" can and cannot do
None of the Ascend contracts has a function that lets any admin move user funds. Owners can only:
- **AscendToken:** add or remove minters until `lockMinters()` (the CCIP pool is the only minter); set the CCIP admin pointer.
- **AscendDEX:** bounded fee params, discount tiers, oracle feeds, max oracle deviation.
- **AscendStaking:** add reward tokens (max 8).
- **BurnMintTokenPool (Chainlink):** chain config and rate limits, allowlist, router.
- **AscendMessenger:** peers, until `lockPeers()`.
- **TokenAdminRegistry admin for ASC:** which pool CCIP uses for ASC.
- **AscendVault:** has **no** owner at all.

## Testnet (now)
The fresh deployer wallet (`0xd034068854612f7e98ea839df62B73ef5D464998`, testnet only, encrypted keystore on the build box) owns everything after `DeployAscend`. The timelock (2-day delay) and governor are deployed at the same time.

## Handoff: deployer → Safe + Timelock (+ Governor)
`contracts/script/Handoff.s.sol`, rehearsed end-to-end on an Amoy fork on 2026-12-03:
1. `DeploySafe`:
   - Uses the canonical Safe v1.4.1 (SafeL2 singleton `0x29fc…C762`, factory `0x4e1D…ec67`); code was verified on both testnets.
   - Env: `SAFE_OWNERS=a,b,c SAFE_THRESHOLD=2`.
2. `HandoffStart`:
   - `lockMinters`, `lockPeers`.
   - 2-step `transferOwnership(timelock)` on ASC, DEX, staking, pool and messenger, plus `transferAdminRole(asc, timelock)` in the TokenAdminRegistry.
   - Grants PROPOSER and CANCELLER to the **Safe** and the **Governor**.
   - Schedules the timelock batch that calls every `acceptOwnership()` / `acceptAdminRole()`.
3. Wait for the timelock delay (2 days).
4. `HandoffFinish`:
   - Executes the batch, then the deployer renounces PROPOSER, CANCELLER and DEFAULT_ADMIN.
   - Verifies every owner equals the timelock and that the deployer has no role left.

End state:
- The **Safe** can propose any owner-only call, but always behind the 2-day timelock, and it can cancel bad proposals.
- The **Governor** can propose only allowlisted parameter setters.
- Anyone can execute a matured operation.

## Mainnet (requirement, not executed)
Mainnet launch **requires**:
- this end state before any user funds are accepted;
- Safe signers on separate devices and hardware wallets;
- a **3-of-5** Safe threshold (Kevin, 2026-12-04; testnet rehearsal may use 2-of-3);
- a timelock delay ≥ 2 days;
- the governor controlling parameters.

No mainnet script exists. `NetworkConfig.get()` reverts on every chain except 84532 and 80002.
