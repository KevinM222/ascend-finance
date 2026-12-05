# Deployments (testnets only)

`<chainId>.json` files are written by `DeployAscend` when run with `WRITE_DEPLOYMENTS=true`
(public addresses only, never keys). `84532` = Base Sepolia, `80002` = Polygon Amoy.
The web app reads these via `web/scripts/sync-deployments.mjs` → `web/lib/deployments.generated.ts`.
Deployer (and, until the handoff, owner of everything): `0xd034068854612f7e98ea839df62B73ef5D464998`.

## Addresses

| Contract | Polygon Amoy (80002) | Base Sepolia (84532) |
|---|---|---|
| ASC token | [`0xB5Af70a3939B3a963ad467373c4995614D2cc110`](https://amoy.polygonscan.com/address/0xB5Af70a3939B3a963ad467373c4995614D2cc110) | [`0xB5Af70a3939B3a963ad467373c4995614D2cc110`](https://sepolia.basescan.org/address/0xB5Af70a3939B3a963ad467373c4995614D2cc110) |
| CCIP BurnMintTokenPool | [`0x0D01377509093498BAd59894886E7D87eE1f22C3`](https://amoy.polygonscan.com/address/0x0D01377509093498BAd59894886E7D87eE1f22C3) | [`0x0D01377509093498BAd59894886E7D87eE1f22C3`](https://sepolia.basescan.org/address/0x0D01377509093498BAd59894886E7D87eE1f22C3) |
| AscendStaking | [`0xAD48f505871C9526e6E53C64778bB8D5075A6fB4`](https://amoy.polygonscan.com/address/0xAD48f505871C9526e6E53C64778bB8D5075A6fB4) | [`0x76c7907bcBf841Be371aF289669D78455cc2D103`](https://sepolia.basescan.org/address/0x76c7907bcBf841Be371aF289669D78455cc2D103) |
| AscendDEX | [`0xb71f64a914441a7FAc9215B5989759c681C7478d`](https://amoy.polygonscan.com/address/0xb71f64a914441a7FAc9215B5989759c681C7478d) | [`0xb52eeAa2ad8109802c1CA18eFb10419a009b6481`](https://sepolia.basescan.org/address/0xb52eeAa2ad8109802c1CA18eFb10419a009b6481) |
| AscendVault (ERC-4626 USDC) | [`0xcafb4bc2B29200A073475F82b1F96C02d97f82e4`](https://amoy.polygonscan.com/address/0xcafb4bc2B29200A073475F82b1F96C02d97f82e4) | [`0x32f8ff9728911aB63E0254Cc32a9a5EbBFd7795a`](https://sepolia.basescan.org/address/0x32f8ff9728911aB63E0254Cc32a9a5EbBFd7795a) |
| AscendMessenger (CCIP data) | [`0x9715Eba53D5cC87c806019860407cf8e8F409390`](https://amoy.polygonscan.com/address/0x9715Eba53D5cC87c806019860407cf8e8F409390) | [`0xe3d1F47eeDAa4C107baC24cBf0a14af14A0FE5ed`](https://sepolia.basescan.org/address/0xe3d1F47eeDAa4C107baC24cBf0a14af14A0FE5ed) |
| TimelockController (2 days) | [`0xb52eeAa2ad8109802c1CA18eFb10419a009b6481`](https://amoy.polygonscan.com/address/0xb52eeAa2ad8109802c1CA18eFb10419a009b6481) | [`0x0ec2bdc79Fc3Ec8eA7FBfDC4fD8e6509790352C9`](https://sepolia.basescan.org/address/0x0ec2bdc79Fc3Ec8eA7FBfDC4fD8e6509790352C9) |
| AscendGovernor | [`0x92732D7a03A827C8caC55dD1752169B6637F0a78`](https://amoy.polygonscan.com/address/0x92732D7a03A827C8caC55dD1752169B6637F0a78) | [`0x0389ddA7655A714bbe2049B25e05EfDe53d2c008`](https://sepolia.basescan.org/address/0x0389ddA7655A714bbe2049B25e05EfDe53d2c008) |
| CCIP Router (Chainlink) | [`0x9C32fCB86BF0f4a1A8921a9Fe46de3198bb884B2`](https://amoy.polygonscan.com/address/0x9C32fCB86BF0f4a1A8921a9Fe46de3198bb884B2) | [`0xD3b06cEbF099CE7DA4AcCf578aaebFDBd6e88a93`](https://sepolia.basescan.org/address/0xD3b06cEbF099CE7DA4AcCf578aaebFDBd6e88a93) |
| USDC (testnet) | [`0x41E94Eb019C0762f9Bfcf9Fb1E58725BfB0e7582`](https://amoy.polygonscan.com/address/0x41E94Eb019C0762f9Bfcf9Fb1E58725BfB0e7582) | [`0x036CbD53842c5426634e7929541eC2318f3dCF7e`](https://sepolia.basescan.org/address/0x036CbD53842c5426634e7929541eC2318f3dCF7e) |
| Wrapped native (WPOL / WETH) | [`0x360ad4f9a9A8EFe9A8DCB5f461c4Cc1047E1Dcf9`](https://amoy.polygonscan.com/address/0x360ad4f9a9A8EFe9A8DCB5f461c4Cc1047E1Dcf9) | [`0x4200000000000000000000000000000000000006`](https://sepolia.basescan.org/address/0x4200000000000000000000000000000000000006) |
| Aave v3 pool (Base) / MockAaveV3Pool (Amoy) | [`0x0389ddA7655A714bbe2049B25e05EfDe53d2c008`](https://amoy.polygonscan.com/address/0x0389ddA7655A714bbe2049B25e05EfDe53d2c008) | [`0x8bAB6d1b75f19e9eD9fCe8b9BD338844fF79aE27`](https://sepolia.basescan.org/address/0x8bAB6d1b75f19e9eD9fCe8b9BD338844fF79aE27) |
| aUSDC (Base) / mock aToken (Amoy) | [`0xF9DedBC9Ca87B33E0060e8AC2Da1381C1a663994`](https://amoy.polygonscan.com/address/0xF9DedBC9Ca87B33E0060e8AC2Da1381C1a663994) | [`0x10F1A9D11CDf50041f3f8cB7191CBE2f31750ACC`](https://sepolia.basescan.org/address/0x10F1A9D11CDf50041f3f8cB7191CBE2f31750ACC) |
| USDC/USD price consumer | [`0xde3f53180EAbeE181D0c4F76580dEaCb59950869`](https://amoy.polygonscan.com/address/0xde3f53180EAbeE181D0c4F76580dEaCb59950869) | [`0xde3f53180EAbeE181D0c4F76580dEaCb59950869`](https://sepolia.basescan.org/address/0xde3f53180EAbeE181D0c4F76580dEaCb59950869) |
| Native/USD price consumer (Amoy: derived POL/USD) | [`0x76c7907bcBf841Be371aF289669D78455cc2D103`](https://amoy.polygonscan.com/address/0x76c7907bcBf841Be371aF289669D78455cc2D103) | [`0xBAab823dC2171214A38ECBE1e1cbA9F0C8b5aC90`](https://sepolia.basescan.org/address/0xBAab823dC2171214A38ECBE1e1cbA9F0C8b5aC90) |

CCIP chain selectors: Polygon Amoy `16281711391670634445`, Base Sepolia `10344971235874465080`. The Amoy lending pool is a labelled
`MockAaveV3Pool` (`lendingIsMock = true`); Base Sepolia uses the real Aave v3 test market. Source of truth: the JSON files in this folder.

## Status (2026-12-05, ET)

- **Both chains deployed, linked and exercised end to end.** ASC pools are registered in each chain's CCIP TokenAdminRegistry; both
  directions of the lane are configured with 100k ASC bucket / ~100k ASC per day (1.157407407407407407 ASC/s) rate limits, in and out.
- **Bridge directions verified live (both ways):**
  - Amoy → Base: 10,000 ASC, fee paid in native POL (≈ 2.8 POL), delivered.
  - Base → Amoy: 1,000 ASC, fee paid in LINK (0.036612172096551116 LINK), messageId
    `0x339ccccda3f5ae634cd8a53fb4a769f5fc27db98aa2584f997ad8cf3946917fc`, delivered (Amoy tx `0x785747263b86644dd6a35c618f1beb68910d7d82c93bc06e9582941d497e1c1a`).
  - Fee options: native gas token (default) or LINK. The user always pays Chainlink; Ascend adds nothing. The Router does not refund
    an overpaid native fee, so the UI sends exactly the quoted fee.
- **Supply is conserved across chains:** total ASC = the single 10,000,000 ASC initial mint (minted once, on Amoy; Base only ever
  receives bridged ASC). `LiveConfigFork.t.sol` asserts this, plus pools, lanes, rate limits and peers, against the live chains.
- Seeded: Amoy ASC/WPOL pool, Base USDC/WETH pool, vault deposits on both chains, ASC staked on both chains.
- **Not done (needs Kevin's go-ahead): ownership handoff.** Everything is still owned by the deployer. See `docs/OWNERSHIP.md` and
  `docs/HANDOFF-DRYRUN.md`; nothing has been broadcast.
- The web app only lights up what is actually usable (`useFeatureReady`): swap needs a seeded pool, stake needs ASC in
  circulation on that chain, bridge needs both chains deployed and the lane linked.

## Re-verify the live config (read-only)
```bash
cd contracts
BASE_SEPOLIA_RPC_URL=<rpc> POLYGON_AMOY_RPC_URL=<rpc> forge test --match-path 'test/fork/LiveConfigFork.t.sol' -vv
# every owner/admin role and what the handoff would change (read-only, nothing is sent):
forge script script/Handoff.s.sol:HandoffPreview --rpc-url <rpc>
```

### Recovering a half-finished deploy
`DeployAscend` writes `<chainId>.json` only at the end. If a run stops part-way (e.g. out of gas), the contracts that did land are in
`contracts/broadcast/Deploy.s.sol/<chainId>/run-latest.json` (`contractAddress` per CREATE). Seed `<chainId>.json` with those
addresses (same keys as above), then re-run with `DEPLOY_RESUME=true`: only the missing pieces are sent. Note Foundry checks
`gasLimit × maxFeePerGas` against the balance per transaction; when funds are tight pass `--with-gas-price <max gwei>
--priority-gas-price <tip gwei>` (Amoy needs a ≥25 gwei tip) so the big last transaction isn't rejected up front.
