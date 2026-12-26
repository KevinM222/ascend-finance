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

## Step 1 (2026-12-25): DEX + Staking ownership → TimelockController — started, acceptance pending

Kevin approved pre-mainnet step 1 on testnet only. `AscendDEX` and `AscendStaking` are **Ownable2Step**, so the timelock
must call `acceptOwnership()` itself, and a timelock call only runs after its 2-day delay. Pattern (same as the Dec 23 Amoy
governance e2e, which moved the Amoy DEX to the Amoy timelock): the deployer calls `transferOwnership(timelock)`, then, using
its timelock PROPOSER role, schedules one `scheduleBatch` of `acceptOwnership()` on the DEX and Staking with delay 172800 s.
Salt `ascend.step1.dex-staking.accept.v1` (`0x1f6ba64a…78cc`). The executor role is open, so anyone can execute the batch once it is ready.

**The deployer keeps its timelock roles (DEFAULT_ADMIN, PROPOSER, CANCELLER) until the acceptances have executed.**
If a scheduled batch were cancelled, only a proposer could schedule it again. After execution, and only after checking that
`owner()` is the timelock on both contracts, that the governor still holds PROPOSER and CANCELLER, and that `getMinDelay()` is
172800, the deployer renounces PROPOSER, then CANCELLER, then DEFAULT_ADMIN.

| Chain | Timelock | DEX owner now / pending | Staking owner now / pending | transferOwnership txs | scheduleBatch tx | accept op id | executable from (ET) |
|---|---|---|---|---|---|---|---|
| Base Sepolia (84532) | `0x0ec2bdc79Fc3Ec8eA7FBfDC4fD8e6509790352C9` | deployer / pending `0x0ec2bdc79Fc3Ec8eA7FBfDC4fD8e6509790352C9` | deployer / pending `0x0ec2bdc79Fc3Ec8eA7FBfDC4fD8e6509790352C9` | DEX `0x6f151951c48537943a4903cc9da99782bf06d28feb19635b54244a61e35c4c53`<br>Staking `0x553503f9e23b48cb25e156145fc164cf1672cb6a0eae75a2e7fbe48031508f7e` | `0xae0579d49db5f9c8494d5cee48736357e936128a19522eeabfa4df5c3dff7d9e` | `0x2dd9a8bb69c771e563d2b7d2967ec32a63362835acf0c62382ca508226e5510e` | 2026-12-27 15:26:34 EST |
| Polygon Amoy (80002) | `0x42669F42205a65F48000B887A70fd202f69f2b6B` | `0x42669F42205a65F48000B887A70fd202f69f2b6B` (since Dec 23) | deployer / pending `0x42669F42205a65F48000B887A70fd202f69f2b6B` | Staking `0x5dafb75f03972073acd0acaa89b73dd283a75efaf54ee15af53a6853fb9e556f` | `0xf298928a46a2f6aae6e4407f3de98ee68d81c4b3248010c027857caf437d0b82` | `0xb0762297bc1d730d6a0313943a73d0c16b7b68ba92034d655bb2241062834927` | 2026-12-27 15:27:00 EST |
| Ethereum Sepolia (11155111) | `0xe3d1F47eeDAa4C107baC24cBf0a14af14A0FE5ed` | deployer / pending `0xe3d1F47eeDAa4C107baC24cBf0a14af14A0FE5ed` | deployer / pending `0xe3d1F47eeDAa4C107baC24cBf0a14af14A0FE5ed` | DEX `0x98842e478860c41f47e2369052e726cdbd813cfebbe862dd4fcf9314c966e0c3`<br>Staking `0xdc8ee4907abff75fbd413ba76c755a75df24fa80d817436451bf6b48e89d48b4` | `0x41c03fe1d263e92f68f4e376afc84a46765bdea7ec82457f71d818901b7d4eea` | `0x14c1f83cc6bdff021a00f6b9e29b1757a0198ce896d324d464e889a719c5d2fa` | 2026-12-27 15:27:48 EST |
| Arbitrum Sepolia (421614) | `0x0ec2bdc79Fc3Ec8eA7FBfDC4fD8e6509790352C9` | deployer / pending `0x0ec2bdc79Fc3Ec8eA7FBfDC4fD8e6509790352C9` | deployer / pending `0x0ec2bdc79Fc3Ec8eA7FBfDC4fD8e6509790352C9` | DEX `0x5b542b86eee0529622d2361dae17ddc25fed914bf9464785f2f653fa993f2f4a`<br>Staking `0xe3dfcbef5d81fae8abdf56705a135d3388372f686a71612f265a6fcfb807cd55` | `0x2f6abf194bd693b002a62d19e55cbe98d4a4761d8b74de8195d079041f7b8330` | `0x498adf426cb640da9c25543fd45f599fae3131254e070fe16e7459bf590647fc` | 2026-12-27 15:28:11 EST |
| OP Sepolia (11155420) | `0x76c7907bcBf841Be371aF289669D78455cc2D103` | deployer / pending `0x76c7907bcBf841Be371aF289669D78455cc2D103` | deployer / pending `0x76c7907bcBf841Be371aF289669D78455cc2D103` | DEX `0xc82767176d5d644aaa180c87091ec22c42e1378575a18d4e916d14104820f8fc`<br>Staking `0x62c0fb912a2a7e5e5ad743edb2450f59906582e7f70f4f8209de96f7241c2968` | `0xde322dc23ef5bfd0c489f330f63415da1f5b898bdf1e5b41fe182d374b8212a6` | `0x5e35b5222d6728616622fe544548dc7b21091925f3c8b4cdaa399f536ae34589` | 2026-12-27 15:28:40 EST |
| Linea Sepolia (59141) | `0x0ec2bdc79Fc3Ec8eA7FBfDC4fD8e6509790352C9` | deployer / pending `0x0ec2bdc79Fc3Ec8eA7FBfDC4fD8e6509790352C9` | deployer / pending `0x0ec2bdc79Fc3Ec8eA7FBfDC4fD8e6509790352C9` | DEX `0x34806e0f0cdfb6ee6e5338e7953a4d2f4633130814f29321b38e65dbfef6f099`<br>Staking `0xfc93dd3c444a26e788a2d67971ad10aba82e11d1df35f6aec01f4239d879a0dc` | `0x3b3dbed052a6cf262851a6232420508b123721a15245abee6108cc80d6751e3d` | `0x6974af151146e9cd9471d2011be60aa8b630a8b6d63d0b6a2c9be9b7db78d0a4` | 2026-12-27 15:29:07 EST |
| Robinhood Testnet (46630) | `0xde3f53180EAbeE181D0c4F76580dEaCb59950869` | deployer / pending `0xde3f53180EAbeE181D0c4F76580dEaCb59950869` | deployer / pending `0xde3f53180EAbeE181D0c4F76580dEaCb59950869` | DEX `0x9b252fc2387ead96bdbea5a378fdce81a39e320ef6e3694d45093f9faab03c94`<br>Staking `0xdf583fdbce9b324379fc8fd69049e1c5cbdfa8c8b6ec87b9d3becfb94ab83e77` | `0x02142609bfd0e7af2c44eedbb19730c7725a93231f00e3219714d32e6fba667f` | `0xf73d8a1548e13d49da1b39ecc1d7f5a77db87d719ce27dfe1f8e1883362bf30f` | 2026-12-27 15:29:22 EST |
| Unichain Sepolia (1301) | `0x76c7907bcBf841Be371aF289669D78455cc2D103` | deployer / pending `0x76c7907bcBf841Be371aF289669D78455cc2D103` | deployer / pending `0x76c7907bcBf841Be371aF289669D78455cc2D103` | DEX `0x964ff4539c891c8db0d131a2bd3e22f5efcebb6ac5a1fbbb56e7cfefb0a637ae`<br>Staking `0xef3a1a60ecd6eece37a05da984be61f583b5db98e7996f8622443dd456b5c9e5` | `0x92d1960f7cd30d90755d457205863c186dea3e9431762314331a23485c841144` | `0x0bb579a19244e57112e2ea6725dbf0bb29b9092b570a444717371f3a63698cef` | 2026-12-27 15:29:46 EST |
| Ink Sepolia (763373) | `0x76c7907bcBf841Be371aF289669D78455cc2D103` | deployer / pending `0x76c7907bcBf841Be371aF289669D78455cc2D103` | deployer / pending `0x76c7907bcBf841Be371aF289669D78455cc2D103` | DEX `0x954ed53d71886eed14baa69448a48890d602d9bbd7225be99d26dba1c48267c1`<br>Staking `0x95a5827adb177389b21c19cd032c60b254ded1249a9b71fc8954b91fc78a2596` | `0x52b46e2ae0c76f0800e1fc8a85f3141f294457288a4a405b82f388325b97adf6` | `0x0bb579a19244e57112e2ea6725dbf0bb29b9092b570a444717371f3a63698cef` | 2026-12-27 15:30:11 EST |

Each scheduled batch was rehearsed on a local fork of every chain (warp past the delay, execute from a random address): all 9
executed, both owners became the timelock, and the renounce sequence succeeded while the governor kept its roles.
See `contracts/test/OwnershipStep1.t.sol`.

Per-chain details (operation ids, salts, tx blocks, gas): `ownershipStep1` in `deployments/<chainId>.json`.

Still owned by the deployer (not part of step 1): ASC token, CCIP BurnMintTokenPool, AscendMessenger, and the CCIP
TokenAdminRegistry administrator for ASC, plus ASC's CCIP admin pointer. `AscendVault` and the price consumers
(`NativeUsdOracle`, USDC/USD consumer) have no owner. The full handoff in `Handoff.s.sol` is still on hold.

Owner-only functions: DEX `setFeeParams`, `setTiers`, `setPriceFeed`, `setMaxOracleDeviation`; Staking `addRewardToken`;
plus `transferOwnership`/`renounceOwnership`. There is no pause and no admin withdrawal. Manual pool rebalancing is an ordinary
swap toward the oracle price (`scripts/rebalance-pools`) and never calls an owner function, so it keeps working unchanged
after the handover. `notifyRewardAmount` and `distributeFees` are permissionless.

## Amoy governor windows (2026-12-25)

The Amoy governor was redeployed as `0xF0Cf987C30FCa75aB08bb475Bce08F63073BBfD8` with the production windows (1-day voting delay,
5-day voting period), on the same timelock `0x42669F42205a65F48000B887A70fd202f69f2b6B`. It holds PROPOSER + CANCELLER; the previous
governor `0x8c7ed4Cd…4445` holds neither. Governance cannot change these windows itself: `setVotingDelay` / `setVotingPeriod` are
`onlyGovernance`, and the governor's allowlist does not include the governor as a target.

## CCIP 2.0.0 pool migration & 9-chain governor redeploy (2026-12-26)

All 9 testnets were migrated from CCIP v1.5.1 `BurnMintTokenPool` to CCIP v2.0.0 `BurnMintTokenPool` (full finality, `advancedPoolHooks = address(0)`, 100k ASC/day rate limits). Because `AscendGovernor`'s allowlist is immutable and v2.0.0 replaced `setChainRateLimiterConfig` (`0xcf7401f3`) with `setRateLimitConfig` (`0xdcbd41bc`), all 9 governors were redeployed on their existing timelocks with production windows (1-day voting delay, 5-day voting period), granted `PROPOSER_ROLE` and `CANCELLER_ROLE`, and the old governors' roles were revoked.

- The pending Dec 27 `acceptOwnership()` batches for DEX and Staking remain untouched (`isOperationPending == true` on all 9 chains).
- No deployer timelock role (`DEFAULT_ADMIN`, `PROPOSER`, `CANCELLER`) was renounced; tomorrow's Step 1 finish runs with `--no-renounce` until post-migration cleanup and final governance handoff.
- The new v2.0.0 pools remain deployer-owned until the final governance handoff.
