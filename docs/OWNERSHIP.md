# Ownership & admin model

## What "admin" can and cannot do
None of the Ascend contracts has a function that lets any admin move user funds. Owners can only:
- **AscendToken:** add or remove minters until `lockMinters()` (the CCIP pool is the only minter); set the CCIP admin pointer (who may register the token/pool in CCIP).
- **AscendDEX:** bounded fee params, discount tiers, oracle feeds, max oracle deviation.
- **AscendStaking:** add reward tokens (max 8).
- **BurnMintTokenPool (Chainlink):** chain config and rate limits, allowlist, router.
- **AscendMessenger:** peers, until `lockPeers()`.
- **TokenAdminRegistry admin for ASC:** which pool CCIP uses for ASC.
- **AscendVault:** has **no** owner at all.

## Testnet (now)
The fresh deployer wallet (`0xd034068854612f7e98ea839df62B73ef5D464998`, testnet only, encrypted keystore on the build box) owns everything after `DeployAscend`. The timelock (2-day delay) and governor are deployed at the same time.

## Handoff: deployer → Safe + Timelock (+ Governor)
Prepared, **not executed**. Full tables, read-only previews of every role on both chains, rehearsal results and what Kevin must provide: [`HANDOFF-DRYRUN.md`](HANDOFF-DRYRUN.md).

`contracts/script/Handoff.s.sol` (logic shared with the fork rehearsal through the `HandoffOps` library):
0. `HandoffPreview` (read-only): prints every owner/admin role, what it becomes, and what is still missing.
1. `DeploySafe`: canonical Safe v1.4.1 (SafeL2 singleton `0x29fc…C762`, factory `0x4e1D…ec67`, code verified on both testnets). Env: `SAFE_OWNERS=a,b,c SAFE_THRESHOLD=2`.
2. `HandoffStart` (needs `SAFE`): `lockMinters`, `lockPeers`; `setCCIPAdmin(timelock)`; clears the pool rate-limit admin; 2-step `transferOwnership(timelock)` on ASC, DEX, staking, pool and messenger plus `transferAdminRole(asc, timelock)` in the TokenAdminRegistry; grants PROPOSER and CANCELLER to the **Safe** and the **Governor**; schedules the timelock batch of acceptances.
3. Wait for the timelock delay (2 days).
4. `HandoffFinish`: executes the batch, the deployer renounces PROPOSER, CANCELLER and DEFAULT_ADMIN, then every owner/role is verified on-chain (reverts on any mismatch).

End state:
- The **Safe** can propose any owner-only call, but always behind the 2-day timelock, and it can cancel bad proposals.
- The **Governor** can propose only allowlisted parameter setters.
- Anyone can execute a matured operation.
- The deployer address has no remaining power anywhere.

## Mainnet (requirement, not executed)
Mainnet launch **requires**:
- this end state before any user funds are accepted;
- Safe signers on separate devices and hardware wallets;
- a **3-of-5** Safe threshold (Kevin, 2026-12-04; testnet rehearsal may use 2-of-3);
- a timelock delay ≥ 2 days;
- the governor controlling parameters.

No mainnet script exists. `NetworkConfig.get()` reverts on every chain except 84532 and 80002.
