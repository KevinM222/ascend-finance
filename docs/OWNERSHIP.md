# Ownership & admin model

## What "admin" can and cannot do
None of the Ascend contracts has a function that lets any admin move user funds. Owners can only:
- **AscendToken:** add or remove minters until `lockMinters()` (the CCIP pool is the only minter); set the CCIP admin pointer (who may register the token/pool in CCIP).
- **AscendDEX:** bounded default/per-pool fee params (`setFeeParams`, `setPoolConfig`, `clearPoolConfig`), `setTreasury`, discount tiers, oracle feeds, max oracle deviation.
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

Mainnet order (Kevin, 2026-12-28): (1) code freeze and full self-audit; (2) small mainnet launch on Base and Polygon, used only by Kevin, with the governance handover rehearsed on a mainnet fork first; (3) external audit of the live deployed contracts and config; (4) fix the findings, then open to the public. This replaces the old audit-before-mainnet order.

The requirements below still describe the governance end state; they are reached in the order above rather than all before the first mainnet launch.
Mainnet launch **requires**:
- this end state before any user funds are accepted;
- Safe signers on separate devices and hardware wallets;
- a **3-of-5** Safe threshold (Kevin, 2026-12-04; testnet rehearsal may use 2-of-3);
- a timelock delay ≥ 2 days;
- the governor controlling parameters.

No mainnet script exists. `NetworkConfig.get()` reverts on every chain except 84532 and 80002.

## Step 1 (2026-12-25 → 2026-12-27): DEX + Staking ownership → TimelockController — acceptance executed

Kevin approved pre-mainnet step 1 on testnet only. `AscendDEX` and `AscendStaking` are **Ownable2Step**, so the timelock
must call `acceptOwnership()` itself, and a timelock call only runs after its 2-day delay. Pattern (same as the Dec 23 Amoy
governance e2e, which moved the Amoy DEX to the Amoy timelock): the deployer calls `transferOwnership(timelock)`, then, using
its timelock PROPOSER role, schedules one `scheduleBatch` of `acceptOwnership()` on the DEX and Staking with delay 172800 s.
Salt `ascend.step1.dex-staking.accept.v1` (`0x1f6ba64a…78cc`). The executor role is open, so anyone can execute the batch once it is ready.

**The deployer kept its timelock roles (DEFAULT_ADMIN, PROPOSER, CANCELLER) until the acceptances executed, and still holds them (see the Dec 27 result below).**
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


## Step 1 result (2026-12-27): DEX and Staking are now owned by the timelock on all 9 testnets

On 2026-12-27, between 15:50 and 15:55 EST, the scheduled `acceptOwnership` batch was executed on each of the 9 timelocks
(`ownership-step1-finish.py <chain> --no-renounce`, after a `--dry --no-renounce` simulation that succeeded on all 9).
Every transaction has status 1. The Amoy batch targeted only Staking, because the Amoy DEX was already timelock-owned since Dec 23.

**No deployer timelock role was renounced or revoked.** The finish ran with `--no-renounce`; whether and when the deployer
renounces DEFAULT_ADMIN, PROPOSER and CANCELLER is Kevin's decision.

Post-execution on-chain reads, all 9 chains: `DEX.owner()` and `Staking.owner()` are the chain's timelock, `pendingOwner()` is
`0x0000…0000` on both, the accept operation is done, the current (Dec 26, CCIP 2.0) governor holds PROPOSER and CANCELLER,
the deployer still holds DEFAULT_ADMIN, PROPOSER and CANCELLER, EXECUTOR is open, and `getMinDelay()` is 172800.

| Chain | Timelock (now DEX and Staking owner) | Governor (PROPOSER + CANCELLER) | executeBatch tx | Block | Executed (ET) |
|---|---|---|---|---|---|
| Base Sepolia (84532) | `0x0ec2bdc79Fc3Ec8eA7FBfDC4fD8e6509790352C9` | `0x30a373508B079A5Cb12564Babde05d6f2E2f20a4` | `0x1e111cc3465038f3bb66d98cf15e12e4a9683a2c2ab902fc156757179c2a7cfb` | 77413846 | 15:50:38 |
| Polygon Amoy (80002) | `0x42669F42205a65F48000B887A70fd202f69f2b6B` | `0x1DFcCA19B9121076E18CFA6d0eC2cd0F4310b747` | `0x54f222e60f3e7fe9869b6850009f2697e7035e0da14438f6d8f712e2b930b4ce` | 56581808 | 15:51:08 |
| Ethereum Sepolia (11155111) | `0xe3d1F47eeDAa4C107baC24cBf0a14af14A0FE5ed` | `0x3A3fF8B66A87C3dBb1C94893EE19B38c287b3291` | `0xb37c20d6ebfb795c5271cd01aab8f79bdf845f37590167311852ee5242147712` | 12425528 | 15:51:48 |
| Arbitrum Sepolia (421614) | `0x0ec2bdc79Fc3Ec8eA7FBfDC4fD8e6509790352C9` | `0x0e22c9B30b1A136f128fD946FAfFe354BA962942` | `0xfd9fa575ba12f2208b4c63224c1c1a935ea39b6e3ebf9cabdb0286482e03d2f7` | 341643030 | 15:52:16 |
| OP Sepolia (11155420) | `0x76c7907bcBf841Be371aF289669D78455cc2D103` | `0x4ce77eDEB8cE683a1cF8eD5238a66580d71127F5` | `0x354439592ac3872c0f1c9a532786a3e5b8a28f429972b1d522dabd8a9a957164` | 53301112 | 15:52:44 |
| Linea Sepolia (59141) | `0x0ec2bdc79Fc3Ec8eA7FBfDC4fD8e6509790352C9` | `0xEf2b0fad0CB000931189482508D8Bf5B33E86d50` | `0xed79d3cbe5e089ce18b928536988cef96f5b36603a7e0f75fa266f3c5b5b5b18` | 34525630 | 15:53:14 |
| Robinhood Testnet (46630) | `0xde3f53180EAbeE181D0c4F76580dEaCb59950869` | `0xaa4dC3b5adCdBA5295b1c057F9D0B24DcBa5982d` | `0x857cf2a200187deadd6ceccebff60dce07a560f8a20369b2025930595b13f539` | 169673525 | 15:53:36 |
| Unichain Sepolia (1301) | `0x76c7907bcBf841Be371aF289669D78455cc2D103` | `0x9a02edB036D723822013c8ce97ea443f8ef5c9E3` | `0x74731255493d4d4fab00850ca785bcb8694c8fd70d57814c8d5b5dc8a3bdc038` | 71552405 | 15:53:52 |
| Ink Sepolia (763373) | `0x76c7907bcBf841Be371aF289669D78455cc2D103` | `0xe3a7E59Ff7ae18B7712F96d5FF8A98f3A144F823` | `0x0749265f1465279c8f3ce95e770d2f396e1e1ffec4f19abfb456f98229a4dc61` | 69401564 | 15:54:21 |

Consequence: changing DEX fee params, discount tiers, oracle feeds or max oracle deviation, or adding a Staking reward token,
now requires a timelock operation (2-day delay), proposed by the governor (allowlisted setters) or by the deployer while it
keeps PROPOSER. Manual pool rebalancing is an ordinary swap and is unaffected.

Health check after execution: 145 checks, 0 FAIL, 1 WARN (Amoy USDC/WPOL pool vs oracle −180 bps).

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

## AscendDEX v2 upgrade (2026-12-28): per-pool fees + treasury routing — timelock ops executed

On 2026-12-28, `AscendDEX` was redeployed on all 9 testnets with per-pool fees in pips (`1e6` denominator; default `3,000` = `0.30%`, stable preset `80` = `0.008%` with no staking discount and no protocol cut) and protocol fees routed to a governance-set `treasury` (defaulting to each chain's `TimelockController`, keeping ASC purely utility-only). All 21 deployer-owned pools were migrated to the new DEX contracts.

Each new DEX initiated `transferOwnership(timelock)` and scheduled its 2-day (`172800s`) timelock operation (deployer kept its timelock roles). On Base Sepolia, the batch also schedules a real governance parameter change: `setPoolConfig(USDC, VaultAsset, 80, true)` (0.008% flat stable pool). Ready from **2026-12-30 06:59–07:12 EST**; full log and executor script in `/workspace/ascend-finance-logs/dex-upgrade-2026-12-28.md` and `dex-v2-timelock-finish.py`.

| Chain | New DEX v2 | Timelock op id | Ready (ET) |
|---|---|---|---|
| Base Sepolia (84532) | `0x33521f5e5c0Ab1c855542bD81aD5E09554ae46a4` | `0x9092e415e418efc9f541ebc9b00cefe950e758835725c91b0f919a01ea908330` | 2026-12-30 06:59:53 EST |
| Polygon Amoy (80002) | `0x7b7c96ECBDE3A0616B954B7f1500Fd66675801bE` | `0x6de0b8d88415c16e63efb5cdb4dba0f3e35cc8e3f0030a30e9c33dd99badc6fd` | 2026-12-30 07:01:58 EST |
| Ethereum Sepolia (11155111) | `0x8ED09C7DF0682FD48a1a334074535614320167c4` | `0xc50c8ad6e550e36a41fea7cb35e02ae5fa04ef2f24ebfa816d0ec8241b719975` | 2026-12-30 07:04:48 EST |
| Arbitrum Sepolia (421614) | `0xeE89aC8E052f45567213b107f66E2fa08b7281ED` | `0x6036bea625c9325dd98adc1a2355dbae2be36008f417dc7a50842c2bbf31011d` | 2026-12-30 07:05:43 EST |
| OP Sepolia (11155420) | `0x6af853d60d249F0C14EeDd311705D1aa2fAC7747` | `0xb3ed075f98df6d6eb66f7f806057c18dc1979c34499734a521452e60657c6228` | 2026-12-30 07:07:08 EST |
| Linea Sepolia (59141) | `0xB394666B8181DedF6347C2E11912D2ED7D575794` | `0xdb91d20122512cacc551117b8eb1983bcbd24c879e9d044f31ba84779ebfc85e` | 2026-12-30 07:08:54 EST |
| Robinhood Chain Testnet (46630) | `0xa80778d9F1cB2c3f0E3160e74cdE694Df71732ab` | `0xdd3b4122a55e2af858f7004dde2bbd11b21ca67c2d969cb12a8cce50465c7412` | 2026-12-30 07:09:23 EST |
| Unichain Sepolia (1301) | `0xc0491Cf2dB6f8827b0647FF564Aac4f04aEc2E2c` | `0x39c4c34eacd35b42a230eecafb4bfcc90ce23b1d8f9e5635d42b3e583fe9c392` | 2026-12-30 07:10:36 EST |
| Ink Sepolia (763373) | `0x03545c8d2605589CD76fF72f4660a7e59891a4ee` | `0x91cfbea303a96361ce66c0e9566bda4ebc8e5bd3ebf8d002265a44d70ee229ca` | 2026-12-30 07:12:20 EST |

### Governor redeploy for the DEX v2 allowlist (2026-12-28)

The CCIP 2.0 governors still pointed at the pre-upgrade DEX, so `AscendGovernor` was redeployed on all 9 testnets via `contracts/script/RedeployGovernor.s.sol` on the same timelocks. The new allowlist covers the DEX v2 address (`setFeeParams`, `setPoolConfig`, `clearPoolConfig`, `setTreasury`, `setTiers`, `setPriceFeed`, `setMaxOracleDeviation`, `acceptOwnership`) plus the unchanged Staking (`addRewardToken`, `acceptOwnership`) and CCIP pool (`setRateLimitConfig`, `acceptOwnership`) entries. Voting delay 86400 s, period 432000 s, threshold 10k ASC, quorum 4%, timestamp clock.

Each new governor was granted PROPOSER and CANCELLER; both were revoked from the previous governor. The deployer keeps DEFAULT_ADMIN, PROPOSER and CANCELLER (renouncing remains Kevin's decision). The scheduled Dec 30 DEX v2 operations were not touched during that redeploy and were executed on 2026-12-30 (see below).

| Chain | New governor (PROPOSER + CANCELLER) | Previous governor (roles revoked) |
|---|---|---|
| Base Sepolia (84532) | `0xE7F70bA4103730f1899c8d70f498De3C7174e541` | `0x30a373508B079A5Cb12564Babde05d6f2E2f20a4` |
| Polygon Amoy (80002) | `0xC70261Fa49EFfa93924918e1C352A8dC7Bd8E072` | `0x1DFcCA19B9121076E18CFA6d0eC2cd0F4310b747` |
| Ethereum Sepolia (11155111) | `0x496e44d8C801733DAef71f850C9aF6fD3CD8CDd0` | `0x3A3fF8B66A87C3dBb1C94893EE19B38c287b3291` |
| Arbitrum Sepolia (421614) | `0x055EC02Ae464Cb906681dE6cBd2b0073ec713370` | `0x0e22c9B30b1A136f128fD946FAfFe354BA962942` |
| OP Sepolia (11155420) | `0x4DC1A3df53A030917879cbe2A2e4A1C7bf27DB9C` | `0x4ce77eDEB8cE683a1cF8eD5238a66580d71127F5` |
| Linea Sepolia (59141) | `0x9b7732788257a6D1e2FEb78bF493fd58234E3d75` | `0xEf2b0fad0CB000931189482508D8Bf5B33E86d50` |
| Robinhood Chain Testnet (46630) | `0x23F8395bDab03F81f9e193dF05D89d48D2808d05` | `0xaa4dC3b5adCdBA5295b1c057F9D0B24DcBa5982d` |
| Unichain Sepolia (1301) | `0xB8F4d43d6532eDD74C3E285234B488b7cC718cd1` | `0x9a02edB036D723822013c8ce97ea443f8ef5c9E3` |
| Ink Sepolia (763373) | `0xFca1f35a172fd52Cf5907Fbc15388F89E866B166` | `0xe3a7E59Ff7ae18B7712F96d5FF8A98f3A144F823` |

Previous governors are archived under `previous."2026-12-28-pre-dex-v2-governor"` in each deployments JSON. Full tx list: `/workspace/ascend-finance-logs/dex-upgrade-2026-12-28.md`.

### Protocol cut routed to Kevin's ASC treasury wallet (2026-12-28)

Kevin decided the DEX v2 protocol cut goes to his dedicated ASC treasury wallet `0x2f9b8f092999befafb20c9a577156b16de805c1b` (same address on every EVM chain) instead of the timelock. While the deployer was still `owner()` of each DEX v2 (before the timelock `acceptOwnership` ops executed on Dec 30), the deployer called `setTreasury(0x2f9b8f09…5c1b)` on all 9 testnets. `treasury()` reads back as that wallet on all 9. `protocolShareBps` is unchanged at 1667; stable pools take no protocol cut.

The cut is **pulled, not pushed**: each volatile swap accrues the protocol cut in `protocolFees[tokenIn]` inside the DEX, and anyone can call the permissionless `distributeFees(token)`, which transfers the accrued amount to the current `treasury`.

The scheduled Dec 30 operations do not touch the treasury: eight chains schedule only `acceptOwnership()`, and Base Sepolia batches `acceptOwnership()` with `setPoolConfig(USDC, VaultAsset, 80, true)`. `dex-v2-timelock-finish.py` now also checks `treasury()` equals the ASC treasury wallet after execution.

The deployer keeps its timelock admin roles until mainnet; see D-28 for the mainnet order.

| Chain | DEX v2 | setTreasury tx |
|---|---|---|
| Base Sepolia (84532) | `0x33521f5e5c0Ab1c855542bD81aD5E09554ae46a4` | `0x17c6122cc9ac8e40653b3cde26fdd4dbdd7cd2a1c8484c3eb8ad0f03024bf722` |
| Polygon Amoy (80002) | `0x7b7c96ECBDE3A0616B954B7f1500Fd66675801bE` | `0x1fbcf8f2e445a5d3a80b30eb122989508159d8b0b8ae3b7371d56c5842cad05f` |
| Ethereum Sepolia (11155111) | `0x8ED09C7DF0682FD48a1a334074535614320167c4` | `0x05e1907c6d53ada883dfea9a4e25d1c335f6f943153d929d9a21d806c16bf85a` |
| Arbitrum Sepolia (421614) | `0xeE89aC8E052f45567213b107f66E2fa08b7281ED` | `0x80656a2a86b90257d5e4cf0622203cade216e70d72262a30f8e06b328733d190` |
| OP Sepolia (11155420) | `0x6af853d60d249F0C14EeDd311705D1aa2fAC7747` | `0x98a94303f30f7da0b8c2ccecf6ae03e856c9366665d33c8317a7e24bfad5200d` |
| Linea Sepolia (59141) | `0xB394666B8181DedF6347C2E11912D2ED7D575794` | `0xcf49a0a0d4c8c4fd76d734914af0d9d7da84343d4710519743dbc43b2bd3bf50` |
| Robinhood Chain Testnet (46630) | `0xa80778d9F1cB2c3f0E3160e74cdE694Df71732ab` | `0x9e2fcae1839c0436bbd84c7b4aaf4ed6ca454eeb472ee6e06039fc6565c1527f` |
| Unichain Sepolia (1301) | `0xc0491Cf2dB6f8827b0647FF564Aac4f04aEc2E2c` | `0x322ecf71dce3db89be1bc77dcfd1dcc4eaa7615671d18abd028dda52bc55f7cd` |
| Ink Sepolia (763373) | `0x03545c8d2605589CD76fF72f4660a7e59891a4ee` | `0xf5f70b218ef0fd4ce2f6a50964bff94c1ebf12e448d6ce76babbac657574f455` |

## AscendDEX v2 timelock execution (2026-12-30)

At Kevin's request, the scheduled DEX v2 timelock operations were executed on all 9 testnets on 2026-12-30 at about 21:00 EST. The earlier scheduled run had not executed them. All 9 operations were ready, none had previously executed, and all dry runs passed. Amoy used Alchemy with a 30 gwei priority fee.

Verified on every chain: the timelock operation is done, DEX v2 `owner()` is that chain's timelock, `pendingOwner()` is the zero address, and `treasury()` remains Kevin's ASC treasury wallet `0x2F9B8F092999bEFafb20c9a577156b16dE805C1B`. On Base Sepolia, `poolConfig(USDC, VaultAsset)` now returns `80` pips (0.008%), custom fee set, and stable mode. Future owner-only DEX changes go through the 2-day timelock.

No deployer timelock roles were renounced. The deployer still holds DEFAULT_ADMIN, PROPOSER and CANCELLER on all 9 chains.

| Chain | Executed (ET) | Execution tx | Owner (timelock) |
|---|---|---|---|
| Base Sepolia (84532) | 2026-12-30 20:59:12 EST | `0x31177e8413636518ba082f08c7a69ca4640d0ca42adbb47119aa9b7416265bed` | `0x0ec2bdc79Fc3Ec8eA7FBfDC4fD8e6509790352C9` |
| Polygon Amoy (80002) | 2026-12-30 20:59:15 EST | `0x02559f9e94ee66aefebb3cfc9326816140021501ac931144fb10d3d5102d67e4` | `0x42669F42205a65F48000B887A70fd202f69f2b6B` |
| Ethereum Sepolia (11155111) | 2026-12-30 20:59:13 EST | `0x7dc16d4ff7a5601936122e3bc71a24b3d722a5d1af3a7ed6fab70a83743de99d` | `0xe3d1F47eeDAa4C107baC24cBf0a14af14A0FE5ed` |
| Arbitrum Sepolia (421614) | 2026-12-30 20:59:50 EST | `0xa183cd7f1b3c785f110e74cdc69c26a097d3d9f295e68a0fbc6c325481744f6e` | `0x0ec2bdc79Fc3Ec8eA7FBfDC4fD8e6509790352C9` |
| OP Sepolia (11155420) | 2026-12-30 20:59:51 EST | `0x378c859fceb59988a8a4afe032d82d3e65e64836ffea9f45fb955d9f8a73b3f6` | `0x76c7907bcBf841Be371aF289669D78455cc2D103` |
| Linea Sepolia (59141) | 2026-12-30 20:59:53 EST | `0x25bc894d096c7e1b30121b1d1883e172f60c78cf060f0a499f72c8f3cd999c12` | `0x0ec2bdc79Fc3Ec8eA7FBfDC4fD8e6509790352C9` |
| Robinhood Chain Testnet (46630) | 2026-12-30 21:00:12 EST | `0x522b94ef668e562f3a468fbd81245be40c62132b2a5915935446e99c38a7168a` | `0xde3f53180EAbeE181D0c4F76580dEaCb59950869` |
| Unichain Sepolia (1301) | 2026-12-30 21:00:24 EST | `0x9f4ae14290e3e6e02d3f4620a6540ea154ed18c03ef712821f4970bc04e5fbc6` | `0x76c7907bcBf841Be371aF289669D78455cc2D103` |
| Ink Sepolia (763373) | 2026-12-30 21:00:29 EST | `0xeee1fbbc38879209b6f65ce30728a46d061d01b5625c45706ab4199ca071f6a2` | `0x76c7907bcBf841Be371aF289669D78455cc2D103` |

Health check after execution: 145 checks, 136 PASS, 0 WARN, 9 FAIL.

- **FAIL:** base      drift  USDC/WETH: pool vs oracle +460 bps (warn > 150, fail > 300); beyond the 3% guard: run scripts/rebalance-pools
- **FAIL:** base      drift  WETH/USDC: pool vs oracle -440 bps (warn > 150, fail > 300); beyond the 3% guard: run scripts/rebalance-pools
- **FAIL:** amoy      drift  USDC/WPOL: pool vs oracle +486 bps (warn > 150, fail > 300); beyond the 3% guard: run scripts/rebalance-pools
- **FAIL:** sepolia   drift  USDC/WETH: pool vs oracle +413 bps (warn > 150, fail > 300); beyond the 3% guard: run scripts/rebalance-pools
- **FAIL:** arbitrum  drift  USDC/WETH: pool vs oracle +443 bps (warn > 150, fail > 300); beyond the 3% guard: run scripts/rebalance-pools
- **FAIL:** op        drift  USDC/WETH: pool vs oracle +450 bps (warn > 150, fail > 300); beyond the 3% guard: run scripts/rebalance-pools
- **FAIL:** linea     drift  USDC/WETH: pool vs oracle +448 bps (warn > 150, fail > 300); beyond the 3% guard: run scripts/rebalance-pools
- **FAIL:** unichain  drift  USDC/WETH: pool vs oracle +368 bps (warn > 150, fail > 300); beyond the 3% guard: run scripts/rebalance-pools
- **FAIL:** ink       drift  USDC/WETH: pool vs oracle +733 bps (warn > 150, fail > 300); beyond the 3% guard: run scripts/rebalance-pools
