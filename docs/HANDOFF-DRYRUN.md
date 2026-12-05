# Ownership handoff: dry run (prepared, NOT executed)

Generated 2026-12-05 (ET). Nothing in this document was broadcast: the preview is read-only RPC calls, and the rehearsal runs on local forks
with the deployer impersonated (`vm.prank`). The deployer key was not used.

## What the handoff does
Target end state on **each** chain (Base Sepolia 84532, Polygon Amoy 80002):

| Role / admin | Today | After `HandoffStart` + `HandoffFinish` |
|---|---|---|
| `AscendToken.owner` | deployer | **Timelock** (2-step: `transferOwnership` then timelock executes `acceptOwnership`) |
| `AscendDEX.owner` | deployer | **Timelock** |
| `AscendStaking.owner` | deployer | **Timelock** |
| `BurnMintTokenPool.owner` | deployer | **Timelock** |
| `AscendMessenger.owner` | deployer | **Timelock** |
| `TokenAdminRegistry` administrator for ASC | deployer | **Timelock** (`transferAdminRole` then `acceptAdminRole`) |
| `AscendToken.getCCIPAdmin()` | deployer | **Timelock** (`setCCIPAdmin`, single step) |
| Pool `rateLimitAdmin` | unset | stays unset (cleared if ever set); owner (Timelock) still sets limits |
| `AscendToken.mintersLocked` | false | **true, irreversible** (the pool stays the only minter) |
| `AscendMessenger.peersLocked` | false | **true, irreversible** |
| Timelock `PROPOSER` / `CANCELLER` | deployer | **Safe** and **Governor** (deployer renounced) |
| Timelock `DEFAULT_ADMIN` | deployer + timelock itself | **timelock itself only** (deployer renounced) |
| Timelock `EXECUTOR` | open (anyone) | open (anyone can execute a matured op) |
| `AscendVault`, `PriceFeedConsumer`(s), `CrossRatePriceFeedConsumer`, `AscendGovernor` | no owner | no owner (nothing to hand off) |

## Sequence (per chain; same Safe address on both chains if owners, threshold and salt are the same)
1. `DeploySafe` (`SAFE_OWNERS=a,b,c SAFE_THRESHOLD=2 [SAFE_SALT=n]`): canonical Safe v1.4.1 via the Safe proxy factory. Reverts on zero or duplicate owners.
2. `SAFE=<safe> HandoffStart` (as deployer): `lockMinters`, `lockPeers`, `setCCIPAdmin(timelock)`, clears pool `rateLimitAdmin` if set,
   starts the 2-step transfers (`transferOwnership` x5, `transferAdminRole`), grants PROPOSER + CANCELLER to Safe and Governor, and **schedules** one timelock batch of the 6 acceptance calls.
3. Wait for the timelock delay (**2 days = 172,800 s**).
4. `SAFE=<safe> HandoffFinish` (anyone could execute, the deployer does it): executes the batch, renounces the deployer's three timelock roles, then `verify`s every owner and role on-chain (reverts if anything is off).

Steps 2 and 4 are the only broadcasting steps, and 2 contains the irreversible locks. Run **Start on both chains, then Finish on both**, or chain by chain; they are independent.

## Read-only preview (every owned/admin role and its destination)
`forge script script/Handoff.s.sol:HandoffPreview --rpc-url <rpc>`; Safe address shows `0x0` until `SAFE` is provided.

**Base Sepolia (84532)**
```
=== Handoff preview (read-only) chain 84532
deployer (current admin) 0xd034068854612f7e98ea839df62B73ef5D464998
timelock (target owner)  0x0ec2bdc79Fc3Ec8eA7FBfDC4fD8e6509790352C9
timelock min delay (s)   172800
governor                 0x0389ddA7655A714bbe2049B25e05EfDe53d2c008
safe                     0x0000000000000000000000000000000000000000
--- owner / admin roles (current -> after handoff)
AscendToken.owner             0xd034068854612f7e98ea839df62B73ef5D464998 -> timelock
AscendDEX.owner               0xd034068854612f7e98ea839df62B73ef5D464998 -> timelock
AscendStaking.owner           0xd034068854612f7e98ea839df62B73ef5D464998 -> timelock
BurnMintTokenPool.owner       0xd034068854612f7e98ea839df62B73ef5D464998 -> timelock
AscendMessenger.owner         0xd034068854612f7e98ea839df62B73ef5D464998 -> timelock
Registry.administrator(ASC) 0xd034068854612f7e98ea839df62B73ef5D464998 -> timelock
Registry.pendingAdmin(ASC)  0x0000000000000000000000000000000000000000
Registry.tokenPool(ASC)     0x0D01377509093498BAd59894886E7D87eE1f22C3
AscendToken.ccipAdmin       0xd034068854612f7e98ea839df62B73ef5D464998 -> timelock
Pool.rateLimitAdmin         0x0000000000000000000000000000000000000000 -> cleared (address(0))
AscendToken.isMinter(pool)  true
AscendToken.mintersLocked   false -> true (irreversible)
Messenger.peersLocked       false -> true (irreversible)
--- timelock roles (current -> after)
deployer DEFAULT_ADMIN      true -> false
deployer PROPOSER           true -> false
deployer CANCELLER          true -> false
timelock DEFAULT_ADMIN(self) true (stays true)
executor open (address(0))  true (stays true)
Governor.timelock           0x0ec2bdc79Fc3Ec8eA7FBfDC4fD8e6509790352C9
--- granted by HandoffStart: PROPOSER + CANCELLER to the Safe and to the Governor
--- no owner / role exists on: AscendVault, PriceFeedConsumer(s), CrossRatePriceFeedConsumer, AscendGovernor
NEEDED: a deployed Safe (DeploySafe with SAFE_OWNERS=<a,b,c> SAFE_THRESHOLD=2). Other signer addresses not provided yet.
```

**Polygon Amoy (80002)**
```
=== Handoff preview (read-only) chain 80002
deployer (current admin) 0xd034068854612f7e98ea839df62B73ef5D464998
timelock (target owner)  0xb52eeAa2ad8109802c1CA18eFb10419a009b6481
timelock min delay (s)   172800
governor                 0x92732D7a03A827C8caC55dD1752169B6637F0a78
safe                     0x0000000000000000000000000000000000000000
--- owner / admin roles (current -> after handoff)
AscendToken.owner             0xd034068854612f7e98ea839df62B73ef5D464998 -> timelock
AscendDEX.owner               0xd034068854612f7e98ea839df62B73ef5D464998 -> timelock
AscendStaking.owner           0xd034068854612f7e98ea839df62B73ef5D464998 -> timelock
BurnMintTokenPool.owner       0xd034068854612f7e98ea839df62B73ef5D464998 -> timelock
AscendMessenger.owner         0xd034068854612f7e98ea839df62B73ef5D464998 -> timelock
Registry.administrator(ASC) 0xd034068854612f7e98ea839df62B73ef5D464998 -> timelock
Registry.pendingAdmin(ASC)  0x0000000000000000000000000000000000000000
Registry.tokenPool(ASC)     0x0D01377509093498BAd59894886E7D87eE1f22C3
AscendToken.ccipAdmin       0xd034068854612f7e98ea839df62B73ef5D464998 -> timelock
Pool.rateLimitAdmin         0x0000000000000000000000000000000000000000 -> cleared (address(0))
AscendToken.isMinter(pool)  true
AscendToken.mintersLocked   false -> true (irreversible)
Messenger.peersLocked       false -> true (irreversible)
--- timelock roles (current -> after)
deployer DEFAULT_ADMIN      true -> false
deployer PROPOSER           true -> false
deployer CANCELLER          true -> false
timelock DEFAULT_ADMIN(self) true (stays true)
executor open (address(0))  true (stays true)
Governor.timelock           0xb52eeAa2ad8109802c1CA18eFb10419a009b6481
--- granted by HandoffStart: PROPOSER + CANCELLER to the Safe and to the Governor
--- no owner / role exists on: AscendVault, PriceFeedConsumer(s), CrossRatePriceFeedConsumer, AscendGovernor
NEEDED: a deployed Safe (DeploySafe with SAFE_OWNERS=<a,b,c> SAFE_THRESHOLD=2). Other signer addresses not provided yet.
```

## Rehearsal on forks of the live deployments (`test/fork/HandoffFork.t.sol`, passes on both chains)
Uses the same `HandoffOps` library code as the broadcast scripts, and a throw-away 2-of-3 Safe built through the canonical factory with placeholder signers:
- preconditions: deployer owns everything; timelock delay is 2 days;
- `HandoffStart`: minters/peers locked, every `pendingOwner` = timelock, ccipAdmin = timelock, registry `pendingAdministrator` = timelock;
- the acceptance batch **cannot** run before the delay;
- after the delay `HandoffFinish`: every owner = timelock, registry admin = timelock, deployer holds **no** timelock role and can no longer mint, set peers, schedule, or change any parameter;
- the **Safe (2 of 3 signatures) can** schedule a DEX parameter change through the timelock, it executes only after the delay, and the Safe can **cancel** a bad proposal; 1 of 3 signatures is rejected.

Run it yourself (read-only): `BASE_SEPOLIA_RPC_URL=<rpc> POLYGON_AMOY_RPC_URL=<rpc> forge test --match-path 'test/fork/HandoffFork.t.sol' -vv`.

## What is needed from Kevin before it can be executed
1. **Two more Safe signer addresses** (testnet Safe is 2-of-3; the deployer is the temporary third signer). Public addresses only, ideally from separate devices. Nothing else is required to *deploy* the Safe.
2. **Explicit go-ahead for the irreversible step** (`HandoffStart`: `lockMinters`, `lockPeers`, ownership/CCIP-admin/registry-admin transfer) on each chain. After it, adding a minter or changing messenger peers is impossible, and every change goes through Safe → 2-day timelock.
3. Confirm the design choices below.
4. Gas: the deployer needs a little native gas on each chain for Start (~15 txs) and Finish (~5 txs): well within current balances (Amoy needs priority fee ≥ 25 gwei).

## Decisions for Kevin (defaults in bold)
- Governor keeps PROPOSER + CANCELLER next to the Safe: **yes** (only 6 parameter setters + 3 `acceptOwnership` calls can be proposed through it). Alternative: Safe only.
- Pool `rateLimitAdmin`: **unset** (rate-limit changes go through the 2-day timelock). Alternative: set to the Safe so an emergency throttle is instant. This is a mainnet-relevant tradeoff; the setter is also on the governor allowlist, see SECURITY-REVIEW M-2.
- Same Safe address on both chains: **yes** (same owners, threshold and salt).
- `lockMinters` now vs later: **now** (that is the production end state; irreversible).
- Mainnet: 3-of-5 Safe (already decided 2026-12-04), signers on hardware wallets; allowlist/quorum review before any mainnet use.
