# Deployments (testnets only)

`<chainId>.json` files are written by `DeployAscend` when run with `WRITE_DEPLOYMENTS=true`
(public addresses only, never keys). `84532` = Base Sepolia, `80002` = Polygon Amoy, `11155111` = Ethereum Sepolia, `421614` = Arbitrum Sepolia, `11155420` = OP Sepolia, `59141` = Linea Sepolia, `46630` = Robinhood Chain Testnet, `1301` = Unichain Sepolia, `763373` = Ink Sepolia.
The web app reads these via `web/scripts/sync-deployments.mjs` → `web/lib/deployments.generated.ts`.
Deployer (and, until the handoff, owner of everything): `0xd034068854612f7e98ea839df62B73ef5D464998`.

## Addresses

| Contract | Polygon Amoy (80002) | Base Sepolia (84532) |
|---|---|---|
| ASC token | [`0xB5Af70a3939B3a963ad467373c4995614D2cc110`](https://amoy.polygonscan.com/address/0xB5Af70a3939B3a963ad467373c4995614D2cc110) | [`0xB5Af70a3939B3a963ad467373c4995614D2cc110`](https://sepolia.basescan.org/address/0xB5Af70a3939B3a963ad467373c4995614D2cc110) |
| CCIP BurnMintTokenPool | [`0x0D01377509093498BAd59894886E7D87eE1f22C3`](https://amoy.polygonscan.com/address/0x0D01377509093498BAd59894886E7D87eE1f22C3) | [`0x0D01377509093498BAd59894886E7D87eE1f22C3`](https://sepolia.basescan.org/address/0x0D01377509093498BAd59894886E7D87eE1f22C3) |
| AscendStaking | [`0xaa4dC3b5adCdBA5295b1c057F9D0B24DcBa5982d`](https://amoy.polygonscan.com/address/0xaa4dC3b5adCdBA5295b1c057F9D0B24DcBa5982d) | [`0x37358a65df4cBE81f264F760187815C0C03a81a1`](https://sepolia.basescan.org/address/0x37358a65df4cBE81f264F760187815C0C03a81a1) |
| AscendDEX | [`0x7899C0BceFbd70590fb224098C95db30479Ac428`](https://amoy.polygonscan.com/address/0x7899C0BceFbd70590fb224098C95db30479Ac428) | [`0xe25E02f8961C8727BC58a49C7e0f13Ac4063328A`](https://sepolia.basescan.org/address/0xe25E02f8961C8727BC58a49C7e0f13Ac4063328A) |
| AscendVault (ERC-4626 USDC) | [`0xcafb4bc2B29200A073475F82b1F96C02d97f82e4`](https://amoy.polygonscan.com/address/0xcafb4bc2B29200A073475F82b1F96C02d97f82e4) | [`0x32f8ff9728911aB63E0254Cc32a9a5EbBFd7795a`](https://sepolia.basescan.org/address/0x32f8ff9728911aB63E0254Cc32a9a5EbBFd7795a) |
| AscendMessenger (CCIP data) | [`0x9715Eba53D5cC87c806019860407cf8e8F409390`](https://amoy.polygonscan.com/address/0x9715Eba53D5cC87c806019860407cf8e8F409390) | [`0xe3d1F47eeDAa4C107baC24cBf0a14af14A0FE5ed`](https://sepolia.basescan.org/address/0xe3d1F47eeDAa4C107baC24cBf0a14af14A0FE5ed) |
| TimelockController (2 days) | [`0x42669F42205a65F48000B887A70fd202f69f2b6B`](https://amoy.polygonscan.com/address/0x42669F42205a65F48000B887A70fd202f69f2b6B) | [`0x0ec2bdc79Fc3Ec8eA7FBfDC4fD8e6509790352C9`](https://sepolia.basescan.org/address/0x0ec2bdc79Fc3Ec8eA7FBfDC4fD8e6509790352C9) |
| AscendGovernor | [`0xF0Cf987C30FCa75aB08bb475Bce08F63073BBfD8`](https://amoy.polygonscan.com/address/0xF0Cf987C30FCa75aB08bb475Bce08F63073BBfD8) | [`0xc0F68772a16D4f839e7168F4db6F171Cdcac905c`](https://sepolia.basescan.org/address/0xc0F68772a16D4f839e7168F4db6F171Cdcac905c) |
| CCIP Router (Chainlink) | [`0x9C32fCB86BF0f4a1A8921a9Fe46de3198bb884B2`](https://amoy.polygonscan.com/address/0x9C32fCB86BF0f4a1A8921a9Fe46de3198bb884B2) | [`0xD3b06cEbF099CE7DA4AcCf578aaebFDBd6e88a93`](https://sepolia.basescan.org/address/0xD3b06cEbF099CE7DA4AcCf578aaebFDBd6e88a93) |
| USDC (testnet) | [`0x41E94Eb019C0762f9Bfcf9Fb1E58725BfB0e7582`](https://amoy.polygonscan.com/address/0x41E94Eb019C0762f9Bfcf9Fb1E58725BfB0e7582) | [`0x036CbD53842c5426634e7929541eC2318f3dCF7e`](https://sepolia.basescan.org/address/0x036CbD53842c5426634e7929541eC2318f3dCF7e) |
| Wrapped native (WPOL / WETH) | [`0x360ad4f9a9A8EFe9A8DCB5f461c4Cc1047E1Dcf9`](https://amoy.polygonscan.com/address/0x360ad4f9a9A8EFe9A8DCB5f461c4Cc1047E1Dcf9) | [`0x4200000000000000000000000000000000000006`](https://sepolia.basescan.org/address/0x4200000000000000000000000000000000000006) |
| Aave v3 pool (Base) / MockAaveV3Pool (Amoy) | [`0x0389ddA7655A714bbe2049B25e05EfDe53d2c008`](https://amoy.polygonscan.com/address/0x0389ddA7655A714bbe2049B25e05EfDe53d2c008) | [`0x8bAB6d1b75f19e9eD9fCe8b9BD338844fF79aE27`](https://sepolia.basescan.org/address/0x8bAB6d1b75f19e9eD9fCe8b9BD338844fF79aE27) |
| aUSDC (Base) / mock aToken (Amoy) | [`0xF9DedBC9Ca87B33E0060e8AC2Da1381C1a663994`](https://amoy.polygonscan.com/address/0xF9DedBC9Ca87B33E0060e8AC2Da1381C1a663994) | [`0x10F1A9D11CDf50041f3f8cB7191CBE2f31750ACC`](https://sepolia.basescan.org/address/0x10F1A9D11CDf50041f3f8cB7191CBE2f31750ACC) |
| USDC/USD price consumer | [`0xde3f53180EAbeE181D0c4F76580dEaCb59950869`](https://amoy.polygonscan.com/address/0xde3f53180EAbeE181D0c4F76580dEaCb59950869) | [`0xde3f53180EAbeE181D0c4F76580dEaCb59950869`](https://sepolia.basescan.org/address/0xde3f53180EAbeE181D0c4F76580dEaCb59950869) |
| Native/USD price consumer (Amoy: derived POL/USD) | [`0x9B06B66aE3622288D975Dc5AD992126C75809D56`](https://amoy.polygonscan.com/address/0x9B06B66aE3622288D975Dc5AD992126C75809D56) | [`0xBAab823dC2171214A38ECBE1e1cbA9F0C8b5aC90`](https://sepolia.basescan.org/address/0xBAab823dC2171214A38ECBE1e1cbA9F0C8b5aC90) |

CCIP chain selectors: Polygon Amoy `16281711391670634445`, Base Sepolia `10344971235874465080`. The Amoy lending pool is a labelled
`MockAaveV3Pool` (`lendingIsMock = true`); Base Sepolia uses the real Aave v3 test market. Source of truth: the JSON files in this folder.

### Governance redeploy (2026-12-23, ET)
`AscendGovernor` was redeployed on all 7 testnets so its immutable allowlist points at the current `AscendDEX` / `AscendStaking` (the Dec 23 redeploy). Each new governor is PROPOSER + CANCELLER on its timelock; executor stays open (`address(0)`); the deployer stays timelock admin/proposer until the handoff (on hold). The old governors are kept under `previous."2026-12-23-pre-governor-redeploy"`.
On **Polygon Amoy** a fresh test `TimelockController` `0x42669F42205a65F48000B887A70fd202f69f2b6B` was deployed with a 3-minute delay and the new governor uses short voting windows (60 s delay, 180 s period) so a full proposal lifecycle could run the same day. After the test, the delay was restored to **2 days** (scheduled `0x7711a0a9…3a48`, executed `0x0e1a83d1…ae32`; `getMinDelay()` = 172800). The Amoy DEX `0x7899C0Bc…c428` is now owned by this timelock (accepted through governance proposal 1). **Mainnet values: 2-day timelock, 1-day voting delay, 5-day voting period, 4% quorum, 10k ASC proposal threshold.**

## Additional chains (added 2026-12-06): five more CCIP testnets

Same stack on each (ASC burn-and-mint + CCIP pool, DEX, staking, vault on a labelled MOCK lending market, messenger, timelock, governor). ASC is minted only on Amoy; every other chain only ever receives bridged ASC. Ownership is still the deployer's: **no `lockPeers`, no handoff.**

| Contract | Ethereum Sepolia (11155111) | Arbitrum Sepolia (421614) | OP Sepolia (11155420) | Linea Sepolia (59141) | Robinhood Chain Testnet (46630) |
|---|---|---|---|---|---|
| ASC token | [`0xb52eeAa2ad8109802c1CA18eFb10419a009b6481`](https://sepolia.etherscan.io/address/0xb52eeAa2ad8109802c1CA18eFb10419a009b6481) | [`0xB5Af70a3939B3a963ad467373c4995614D2cc110`](https://sepolia.arbiscan.io/address/0xB5Af70a3939B3a963ad467373c4995614D2cc110) | [`0x0D01377509093498BAd59894886E7D87eE1f22C3`](https://sepolia-optimism.etherscan.io/address/0x0D01377509093498BAd59894886E7D87eE1f22C3) | [`0xB5Af70a3939B3a963ad467373c4995614D2cc110`](https://sepolia.lineascan.build/address/0xB5Af70a3939B3a963ad467373c4995614D2cc110) | [`0xB5Af70a3939B3a963ad467373c4995614D2cc110`](https://explorer.testnet.chain.robinhood.com/address/0xB5Af70a3939B3a963ad467373c4995614D2cc110) |
| CCIP BurnMintTokenPool | [`0xAD48f505871C9526e6E53C64778bB8D5075A6fB4`](https://sepolia.etherscan.io/address/0xAD48f505871C9526e6E53C64778bB8D5075A6fB4) | [`0x0D01377509093498BAd59894886E7D87eE1f22C3`](https://sepolia.arbiscan.io/address/0x0D01377509093498BAd59894886E7D87eE1f22C3) | [`0xF9f17780bB7D4Ee68D0488aA6BCB4ac3B1120435`](https://sepolia-optimism.etherscan.io/address/0xF9f17780bB7D4Ee68D0488aA6BCB4ac3B1120435) | [`0x0D01377509093498BAd59894886E7D87eE1f22C3`](https://sepolia.lineascan.build/address/0x0D01377509093498BAd59894886E7D87eE1f22C3) | [`0x0D01377509093498BAd59894886E7D87eE1f22C3`](https://explorer.testnet.chain.robinhood.com/address/0x0D01377509093498BAd59894886E7D87eE1f22C3) |
| AscendStaking | [`0xF41305431604bF115CceBc540c0cc12b0DFC406e`](https://sepolia.etherscan.io/address/0xF41305431604bF115CceBc540c0cc12b0DFC406e) | [`0x223405e843841fEde36CEB74134BdA92C6F2d49A`](https://sepolia.arbiscan.io/address/0x223405e843841fEde36CEB74134BdA92C6F2d49A) | [`0x525B750695dBd6b826628eE61C8F35eaDA209F5E`](https://sepolia-optimism.etherscan.io/address/0x525B750695dBd6b826628eE61C8F35eaDA209F5E) | [`0x1C440B91ade6424Ee08A4Fb1dca7E51454e52e6d`](https://sepolia.lineascan.build/address/0x1C440B91ade6424Ee08A4Fb1dca7E51454e52e6d) | [`0x194910C512C97E7CEfc6db9Fa2F6B4c17B3Ba64C`](https://explorer.testnet.chain.robinhood.com/address/0x194910C512C97E7CEfc6db9Fa2F6B4c17B3Ba64C) |
| AscendDEX | [`0xa80778d9F1cB2c3f0E3160e74cdE694Df71732ab`](https://sepolia.etherscan.io/address/0xa80778d9F1cB2c3f0E3160e74cdE694Df71732ab) | [`0xDdb4312De4fe8e29be58d648D4D52F1f8fd1B7F6`](https://sepolia.arbiscan.io/address/0xDdb4312De4fe8e29be58d648D4D52F1f8fd1B7F6) | [`0x5AFC7ce1E35E217a2673E1d23FD048C374748782`](https://sepolia-optimism.etherscan.io/address/0x5AFC7ce1E35E217a2673E1d23FD048C374748782) | [`0xc9785452402fd77ed3C1E95e6E2e97908923151b`](https://sepolia.lineascan.build/address/0xc9785452402fd77ed3C1E95e6E2e97908923151b) | [`0x8Fe9A2E8e34b45ba43196295E89096973D831a53`](https://explorer.testnet.chain.robinhood.com/address/0x8Fe9A2E8e34b45ba43196295E89096973D831a53) |
| AscendVault (ERC-4626 USDC) | [`0x2F8c4e4452c52dC922A29a4aa64D30aCa5034D32`](https://sepolia.etherscan.io/address/0x2F8c4e4452c52dC922A29a4aa64D30aCa5034D32) | [`0x0389ddA7655A714bbe2049B25e05EfDe53d2c008`](https://sepolia.arbiscan.io/address/0x0389ddA7655A714bbe2049B25e05EfDe53d2c008) | [`0x333D1b7dd954E58C7ca12D88Cea10EAd9e448BdA`](https://sepolia-optimism.etherscan.io/address/0x333D1b7dd954E58C7ca12D88Cea10EAd9e448BdA) | [`0x0389ddA7655A714bbe2049B25e05EfDe53d2c008`](https://sepolia.lineascan.build/address/0x0389ddA7655A714bbe2049B25e05EfDe53d2c008) | n/a |
| AscendMessenger (CCIP data) | [`0x23563F639A9f7516409fDCF4C8Cf388d5B3A052F`](https://sepolia.etherscan.io/address/0x23563F639A9f7516409fDCF4C8Cf388d5B3A052F) | [`0x333D1b7dd954E58C7ca12D88Cea10EAd9e448BdA`](https://sepolia.arbiscan.io/address/0x333D1b7dd954E58C7ca12D88Cea10EAd9e448BdA) | [`0xcafb4bc2B29200A073475F82b1F96C02d97f82e4`](https://sepolia-optimism.etherscan.io/address/0xcafb4bc2B29200A073475F82b1F96C02d97f82e4) | [`0x333D1b7dd954E58C7ca12D88Cea10EAd9e448BdA`](https://sepolia.lineascan.build/address/0x333D1b7dd954E58C7ca12D88Cea10EAd9e448BdA) | n/a |
| TimelockController (2 days) | [`0xe3d1F47eeDAa4C107baC24cBf0a14af14A0FE5ed`](https://sepolia.etherscan.io/address/0xe3d1F47eeDAa4C107baC24cBf0a14af14A0FE5ed) | [`0x0ec2bdc79Fc3Ec8eA7FBfDC4fD8e6509790352C9`](https://sepolia.arbiscan.io/address/0x0ec2bdc79Fc3Ec8eA7FBfDC4fD8e6509790352C9) | [`0x76c7907bcBf841Be371aF289669D78455cc2D103`](https://sepolia-optimism.etherscan.io/address/0x76c7907bcBf841Be371aF289669D78455cc2D103) | [`0x0ec2bdc79Fc3Ec8eA7FBfDC4fD8e6509790352C9`](https://sepolia.lineascan.build/address/0x0ec2bdc79Fc3Ec8eA7FBfDC4fD8e6509790352C9) | [`0xde3f53180EAbeE181D0c4F76580dEaCb59950869`](https://explorer.testnet.chain.robinhood.com/address/0xde3f53180EAbeE181D0c4F76580dEaCb59950869) |
| AscendGovernor | [`0x03545c8d2605589CD76fF72f4660a7e59891a4ee`](https://sepolia.etherscan.io/address/0x03545c8d2605589CD76fF72f4660a7e59891a4ee) | [`0xF41305431604bF115CceBc540c0cc12b0DFC406e`](https://sepolia.arbiscan.io/address/0xF41305431604bF115CceBc540c0cc12b0DFC406e) | [`0xa7063e3AafB214245d4A051D57642F9c8D60F0ce`](https://sepolia-optimism.etherscan.io/address/0xa7063e3AafB214245d4A051D57642F9c8D60F0ce) | [`0xaa4dC3b5adCdBA5295b1c057F9D0B24DcBa5982d`](https://sepolia.lineascan.build/address/0xaa4dC3b5adCdBA5295b1c057F9D0B24DcBa5982d) | [`0x40aD190b609375508e116278fd4105901BbDfEA4`](https://explorer.testnet.chain.robinhood.com/address/0x40aD190b609375508e116278fd4105901BbDfEA4) |
| CCIP Router (Chainlink) | [`0x0BF3dE8c5D3e8A2B34D2BEeB17ABfCeBaf363A59`](https://sepolia.etherscan.io/address/0x0BF3dE8c5D3e8A2B34D2BEeB17ABfCeBaf363A59) | [`0x2a9C5afB0d0e4BAb2BCdaE109EC4b0c4Be15a165`](https://sepolia.arbiscan.io/address/0x2a9C5afB0d0e4BAb2BCdaE109EC4b0c4Be15a165) | [`0x114A20A10b43D4115e5aeef7345a1A71d2a60C57`](https://sepolia-optimism.etherscan.io/address/0x114A20A10b43D4115e5aeef7345a1A71d2a60C57) | [`0xB4431A6c63F72916151fEA2864DBB13b8ce80E8a`](https://sepolia.lineascan.build/address/0xB4431A6c63F72916151fEA2864DBB13b8ce80E8a) | [`0x30D197C6F5bE050D5525dD94d01760FaCdB67e7C`](https://explorer.testnet.chain.robinhood.com/address/0x30D197C6F5bE050D5525dD94d01760FaCdB67e7C) |
| USDC (Circle testnet) | [`0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238`](https://sepolia.etherscan.io/address/0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238) | [`0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d`](https://sepolia.arbiscan.io/address/0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d) | [`0x5fd84259d66Cd46123540766Be93DFE6D43130D7`](https://sepolia-optimism.etherscan.io/address/0x5fd84259d66Cd46123540766Be93DFE6D43130D7) | [`0xFEce4462D57bD51A6A552365A011b95f0E16d9B7`](https://sepolia.lineascan.build/address/0xFEce4462D57bD51A6A552365A011b95f0E16d9B7) | n/a |
| Wrapped native (WETH) | [`0x097D90c9d3E0B50Ca60e1ae45F6A81010f9FB534`](https://sepolia.etherscan.io/address/0x097D90c9d3E0B50Ca60e1ae45F6A81010f9FB534) | [`0xE591bf0A0CF924A0674d7792db046B23CEbF5f34`](https://sepolia.arbiscan.io/address/0xE591bf0A0CF924A0674d7792db046B23CEbF5f34) | [`0x4200000000000000000000000000000000000006`](https://sepolia-optimism.etherscan.io/address/0x4200000000000000000000000000000000000006) | [`0x06565ed324Ee9fb4DB0FF80B7eDbE4Cb007555a3`](https://sepolia.lineascan.build/address/0x06565ed324Ee9fb4DB0FF80B7eDbE4Cb007555a3) | [`0x7943e237c7F95DA44E0301572D358911207852Fa`](https://explorer.testnet.chain.robinhood.com/address/0x7943e237c7F95DA44E0301572D358911207852Fa) |
| MockAaveV3Pool | [`0xbbC9176B4E23cff6E1B2b3b295402A34bF889a20`](https://sepolia.etherscan.io/address/0xbbC9176B4E23cff6E1B2b3b295402A34bF889a20) | [`0x32f8ff9728911aB63E0254Cc32a9a5EbBFd7795a`](https://sepolia.arbiscan.io/address/0x32f8ff9728911aB63E0254Cc32a9a5EbBFd7795a) | [`0xe3d1F47eeDAa4C107baC24cBf0a14af14A0FE5ed`](https://sepolia-optimism.etherscan.io/address/0xe3d1F47eeDAa4C107baC24cBf0a14af14A0FE5ed) | [`0x32f8ff9728911aB63E0254Cc32a9a5EbBFd7795a`](https://sepolia.lineascan.build/address/0x32f8ff9728911aB63E0254Cc32a9a5EbBFd7795a) | n/a |
| USDC/USD price consumer | [`0x23e0eFAbc429228182FB7285D48Ec52D5C4D8006`](https://sepolia.etherscan.io/address/0x23e0eFAbc429228182FB7285D48Ec52D5C4D8006) | [`0xde3f53180EAbeE181D0c4F76580dEaCb59950869`](https://sepolia.arbiscan.io/address/0xde3f53180EAbeE181D0c4F76580dEaCb59950869) | [`0xBAab823dC2171214A38ECBE1e1cbA9F0C8b5aC90`](https://sepolia-optimism.etherscan.io/address/0xBAab823dC2171214A38ECBE1e1cbA9F0C8b5aC90) | [`0xde3f53180EAbeE181D0c4F76580dEaCb59950869`](https://sepolia.lineascan.build/address/0xde3f53180EAbeE181D0c4F76580dEaCb59950869) | n/a |
| ETH/USD price consumer | [`0x32f8ff9728911aB63E0254Cc32a9a5EbBFd7795a`](https://sepolia.etherscan.io/address/0x32f8ff9728911aB63E0254Cc32a9a5EbBFd7795a) | [`0xBAab823dC2171214A38ECBE1e1cbA9F0C8b5aC90`](https://sepolia.arbiscan.io/address/0xBAab823dC2171214A38ECBE1e1cbA9F0C8b5aC90) | [`0x0ec2bdc79Fc3Ec8eA7FBfDC4fD8e6509790352C9`](https://sepolia-optimism.etherscan.io/address/0x0ec2bdc79Fc3Ec8eA7FBfDC4fD8e6509790352C9) | [`0xBAab823dC2171214A38ECBE1e1cbA9F0C8b5aC90`](https://sepolia.lineascan.build/address/0xBAab823dC2171214A38ECBE1e1cbA9F0C8b5aC90) | n/a |

CCIP selectors: Ethereum Sepolia `16015286601757825753`, Arbitrum Sepolia `3478487238524512106`, OP Sepolia `5224473277236331295`, Linea Sepolia `5719461335882077547`, Robinhood Chain Testnet `2032988798112970440`.

### Lane matrix (verified against Chainlink's directory API, 2026-12-06)
All pairs have lanes in both directions, **except** Linea Sepolia ↔ {Arbitrum Sepolia, Base Sepolia, Polygon Amoy, Robinhood} and Robinhood ↔ OP Sepolia. Those pairs are not wired (no lane exists); the UI only offers real lanes (`CHAIN_META[id].lanes`). 16 pairs / 32 directions are configured on both pools, each with the 100k ASC bucket / ~100k ASC per day rate limit, and the messenger peers are set where both sides have a messenger (checked on-chain, 0 mismatches).

| | Base | Amoy | Sepolia | Arbitrum | OP | Linea | Robinhood |
|---|---|---|---|---|---|---|---|
| Base | – | ✓ | ✓ | ✓ | ✓ | ✗ | ✓ |
| Amoy | ✓ | – | ✓ | ✓ | ✓ | ✗ | ✓ |
| Sepolia | ✓ | ✓ | – | ✓ | ✓ | ✓ | ✓ |
| Arbitrum | ✓ | ✓ | ✓ | – | ✓ | ✗ | ✓ |
| OP | ✓ | ✓ | ✓ | ✓ | – | ✓ | ✗ |
| Linea | ✗ | ✗ | ✓ | ✗ | ✓ | – | ✗ |
| Robinhood | ✓ | ✓ | ✓ | ✓ | ✗ | ✗ | – |

### Notes per chain
- **Robinhood Chain Testnet** is CCIP-supported but Chainlink publishes **no testnet data feeds** for it (feeds exist only on mainnet) and there is no Circle USDC. So there the DEX runs without the oracle price guard, and the vault + messenger are **not deployed** (the UI says so). Bridging ASC works.
- **Linea Sepolia** has no LINK token configured in the app (fees are paid in native ETH); the bridge hides the LINK option there.
- Vaults on the new chains use the same clearly labelled mock lending market as Amoy (Aave's test market is wired only on Base).
- **Deploy gotcha on newer Ethereum testnets:** Foundry's local gas estimate is far too low for contract creation on Sepolia (state-creation gas is higher there), so deploys failed out-of-gas until run with `--skip-simulation --gas-estimate-multiplier 125` (uses the node's `eth_estimateGas`). `forge script ... DeployAscend` is resumable (`DEPLOY_RESUME=true`).
- Gas on the new L2s came from the deployer's Sepolia ETH through the official bridges (Arbitrum Inbox `depositEth`, OP `OptimismPortal`, Linea L1 message service, Robinhood Delayed Inbox).
- `ConfigureRemote` now links every lane in `NetworkConfig.lanes(chain)` whose deployment file exists (`REMOTE_CHAIN_ID=<id>` for one). `BridgeASC` takes `DEST_CHAIN_ID`.

### Live bridge checks on the new chains (2026-12-06, ET; ASC, native-fee)
Confirmed by destination ASC balances (deployer `0xd034…4998`). Track any message at `https://ccip.chain.link/msg/<messageId>`. Testnet delivery is typically 20–30 minutes (source finality).

| Direction | ASC | CCIP messageId | Status (as of 1:26 PM ET) |
|---|---|---|---|
| Base Sepolia → Ethereum Sepolia | 10 | `0x35278d3d1df7b6a8034588d0def26f37c335070bfc8146064c19b63b3b0b4883` | delivered (balance landed ~1:04 PM ET) |
| Base Sepolia → Arbitrum Sepolia | 5 | `0x4dc11e96ffa9a904bc6aae907f405ee566d5079e21f78b23608c09273f63316a` | delivered (balance landed ~1:09 PM ET) |
| Base Sepolia → OP Sepolia | 5 | `0xfa3be9f987effa9af451a014a83aa79cef26d3419705af4359dc6ec646e4007c` | delivered (balance landed ~1:09 PM ET) |
| Base Sepolia → Robinhood Testnet | 5 | `0xc1951c0af7bb964f3bfc0ffed9051d3b1e5ce67c089be4fff401dfdb07cc40a9` | delivered (balance landed ~1:09 PM ET) |
| Ethereum Sepolia → Base Sepolia | 5 | `0xf538ad8fc674953f88629d57b4f026bb26325a1914a2e0c2027a03549dbef091` | delivered (src `0x6cd8296a132f7c7b8adbe81cb6dd80127098225240d59f44297e136ccae55ccc`; balance landed ~1:26 PM ET) |
| Ethereum Sepolia → Linea Sepolia | 3 | `0xe17ed8e532c31282e48670677a67ed7b80fabbad1de856740c3b170d467d0ae1` | delivered (src `0x272794cab7fff9268a257c56a70e9dbd831c518bf3b7bf6fbce7356435fb3a31`; balance landed ~1:26 PM ET) |
| Arbitrum Sepolia → Base Sepolia | 2 | `0x68ddca8f1766a3fd2f3029311d262e5d3100434e91196671e116a91f494b448a` | delivered (src `0x8e14e94a863c47ecf7a015132a8ef9412eb95ccb462369f673655ec90ebd026d`; dest tx `0x736edd4b9fe1257fe11e421f7207745c0d9767d8f337a55877cfa737bc34e347`; confirmed via CCIP explorer API 2026-12-09) |
| OP Sepolia → Base Sepolia | 2 | `0x09c0e80ddccb5a7f284144525150245a55b882de8c24428855518604c7b01f69` | delivered (src `0xc5131afe3042e5957d1908540781eb1b55f6fba933d392737ed89367896c4ca8`; dest tx `0x75f9e5b6801373fc3d9960d28b695c3107c6280f6a00de1c16a3995c75fc2ea8`; confirmed via CCIP explorer API 2026-12-09) |
| OP Sepolia → Linea Sepolia | 1 | `0x7dcbe58864a6fdcb3ee00e2479ccedcf9acac63b1165bb4008f212b628b8fdbb` | delivered (src `0xd8e9a2cdd94867b4df9925c895be926b454baaee701f9763da369a14ac81d7b1`; dest tx `0xfc8facf716d05a4b99a2e93c5c9bfa1383a8b8c7468f32ad8537db6b4188a0d1`; confirmed via CCIP explorer API 2026-12-09) |
| Robinhood Testnet → Base Sepolia | 2 | `0x70caa71dd3538ddae8a93dd384524ef0344ad74251541f915ee91d00320308c6` | delivered (src `0xda99e3e6aa17b8046be315ade0e5e2728da6094bea4f206689e41df34cb956fb`; dest tx `0xae71d6d718572ec759abda7ab03c74f10ec799d9d724b3b715090733ef80e3cd`; confirmed via CCIP explorer API 2026-12-09) |
| Ethereum Sepolia → Linea Sepolia | 40 | `0x7fabc3b71c242666b8a4bfe552769b83eb663d12d8a6e48de1ac50eafee9fbdb` | delivered (dest tx `0xb1d7f8c8578d47aba61d1e39e2583f16ef94442155ae6ccb164d8fb69c1be467`; balance landed ~8:09 AM ET 2026-12-09) |

### Seeded test pools on the new chains (2026-12-09, ET)
ASC/WETH, ASC referenced at **$0.05** (a testnet convention; ASC has no market price), WETH at the chain's Chainlink ETH/USD (Robinhood has no feed, so Ethereum Sepolia's price is used). Created with `scripts/ascend_pools.py seed`; ASC pairs are not oracle-guarded.

| Chain | Pool | Add-liquidity tx |
|---|---|---|
| Ethereum Sepolia | 100 ASC + 0.003417 WETH | `0xb74501c312093873f8ca7ea3c2405abea77e0547685cbaddf9a12a3256e88d48` |
| Arbitrum Sepolia | 100 ASC + 0.003396 WETH | `0x844115bf895a958840d0a1d3aed213e191330dff057d505aa6361a6faa8cedd8` |
| OP Sepolia | 100 ASC + 0.003396 WETH | `0x2b3ed222df596aa9b3f188e9ea95eb9f6108fab9244b372a95ecfa58e9bcb6e1` |
| Robinhood Testnet | 100 ASC + 0.003417 WETH | `0x53565f9b75810bcad107e0188863844eb7a2e3c3ec310159967f94cf328dae7d` |
| Linea Sepolia | 40 ASC + 0.001356 WETH | `0x80081c36bd443522bd22798c62f6618720174de9920aa275397043aaf9f95717` |

**Deepened 2026-12-09 ~8:50 AM ET** (`ascend_pools.py deepen`, at the pool's own ratio) with 280 ASC bridged from Base Sepolia (fees paid in LINK, ≈ 0.29 LINK total; messages `0x50c8b0c8…`, `0x1fc3a23e…`, `0xce8b65e4…`, `0x3417fdc2…`, all delivered): Ethereum Sepolia → 120 ASC / 0.0041 WETH (`0x48f3a0c5…`), Arbitrum → 210 ASC / 0.00713 WETH (`0xad9ef5a5…`), OP → 210 ASC / 0.00713 WETH (`0x1cb6ddcb…`), Robinhood → 210 ASC / 0.00717 WETH (`0xe2b312c2…`). Linea: +50 ASC bridged from Sepolia (`0x2883b311…`, delivered ~9:06 AM ET) → 88 ASC / 0.00298 WETH (`0xd7a7a6b7…`).

**USDC/WETH pools seeded 2026-12-11 (ET)** after Kevin sent Circle testnet USDC from faucet.circle.com to the deployer on Ethereum Sepolia, Arbitrum Sepolia, OP Sepolia and Linea Sepolia (`scripts/ascend_pools.py seed-usdc --chain <chain> --usdc 8`, priced at each chain's Chainlink ETH/USD and USDC/USD). Each pool started at 8 USDC + ~0.0055 WETH; the deployer kept 12–15 USDC per chain as a keeper buffer.

| Chain | Pool at seed | Wrap tx | Add-liquidity tx |
|---|---|---|---|
| Ethereum Sepolia | 8 USDC + 0.005490 WETH | `0x9e1744fb852c33a8ad07022028e30b17fd1a35170c3b727dd6fc5bcce7f033eb` | `0x03efe262fb7ddd4adb83dab68d4f7bcb6465f4e50b8565d8e7d3b54fbcdd9001` |
| Arbitrum Sepolia | 8 USDC + 0.005521 WETH | `0x548c931d6eda274fb8bf6f0cbf8bf3eaf03986d4c8ae11b3a09f0383d18117b9` | `0x50ed199f928d3e2d78d3303589e89e62483b47434ef6d71ef623f5e0e38bf18a` |
| OP Sepolia | 8 USDC + 0.005521 WETH | `0xe2491415a998125bf2010f7f7f901ef4505fbf00008c0663a38d0522e9f3d7b0` | `0x2f5b3e8ba92a8578b18734f7c0db9ec4e7de279de99a9dc3bc10572b739069e6` |
| Linea Sepolia | 8 USDC + 0.005508 WETH | `0x6c46873d256e0e83e5fc1c3617c79ee1e8be1378a1b1593f27b0705a04a4f2bc` | `0xa3a151ca1c8f7abdf751938a7ea31e980da84ce6105be522d000a3b5616cbe28` |

Test swaps (0.05 USDC → WETH, then 0.00003 WETH → USDC) succeeded on all four. The pools are small (≈ $16 depth), so the 3% Chainlink guard blocks single swaps much above ~0.1 USDC (0.2 USDC reverted `OracleDeviation` on a fresh pool); deepen them with more USDC + WETH if larger trades are wanted. Robinhood testnet has no USDC. The keeper that holds guarded pools near Chainlink: `docs/POOL-KEEPER.md`.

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

## Unichain Sepolia (1301) & Ink Sepolia (763373)

Added 2026-12-23 (9-chain CCIP mesh, 23 bidirectional lane pairs / 46 directions). Both chains have Chainlink ETH/USD & USDC/USD price feeds and Circle testnet USDC (labelled mock lending market for the vault).

| Contract | Unichain Sepolia (1301) | Ink Sepolia (763373) |
|---|---|---|
| ASC token | `0x0D01377509093498BAd59894886E7D87eE1f22C3` | `0x0D01377509093498BAd59894886E7D87eE1f22C3` |
| CCIP BurnMintTokenPool | `0xF9f17780bB7D4Ee68D0488aA6BCB4ac3B1120435` | `0xF9f17780bB7D4Ee68D0488aA6BCB4ac3B1120435` |
| AscendStaking | `0xb52eeAa2ad8109802c1CA18eFb10419a009b6481` | `0xb52eeAa2ad8109802c1CA18eFb10419a009b6481` |
| AscendDEX | `0xAD48f505871C9526e6E53C64778bB8D5075A6fB4` | `0xAD48f505871C9526e6E53C64778bB8D5075A6fB4` |
| AscendVault | `0x333D1b7dd954E58C7ca12D88Cea10EAd9e448BdA` | `0x333D1b7dd954E58C7ca12D88Cea10EAd9e448BdA` |
| AscendMessenger | `0xcafb4bc2B29200A073475F82b1F96C02d97f82e4` | `0xcafb4bc2B29200A073475F82b1F96C02d97f82e4` |
| TimelockController | `0x76c7907bcBf841Be371aF289669D78455cc2D103` | `0x76c7907bcBf841Be371aF289669D78455cc2D103` |
| AscendGovernor | `0x9715Eba53D5cC87c806019860407cf8e8F409390` | `0x9715Eba53D5cC87c806019860407cf8e8F409390` |
| CCIP lanes | Base, Sepolia, Arbitrum, OP (4) | Base, Sepolia, Arbitrum (3) |

## Ownership step 1 (2026-12-25)

DEX and Staking ownership is being moved to each chain's TimelockController (Ownable2Step). The transfers are pending and the
acceptance batches are scheduled; they can be executed from **2026-12-27, 15:26–15:30 EST**. Until then `owner()` still reads the
deployer (except the Amoy DEX, owned by the Amoy timelock since Dec 23), and `pendingOwner()` reads the timelock. The deployer keeps
its timelock roles until the acceptances have executed. Details: `ownershipStep1` in each `<chainId>.json` and `docs/OWNERSHIP.md`.

## Amoy governor voting windows restored (2026-12-25)

The Dec 23 Amoy governor `0x8c7ed4Cd9d41680f178849b7894BfC84824C4445` kept the short e2e voting windows (60 s delay, 180 s period).
Its immutable allowlist does not permit proposals that target the governor itself (`setVotingDelay` / `setVotingPeriod`), so it
could not be changed by governance. It was replaced with `RedeployGovernor` against the same Amoy timelock
`0x42669F42205a65F48000B887A70fd202f69f2b6B`: new governor [`0xF0Cf987C30FCa75aB08bb475Bce08F63073BBfD8`](https://amoy.polygonscan.com/address/0xF0Cf987C30FCa75aB08bb475Bce08F63073BBfD8),
`votingDelay()` = 86400, `votingPeriod()` = 432000. The new governor holds PROPOSER + CANCELLER on the timelock; both were revoked
from the old governor. The old address is kept under `previous."2026-12-25-pre-governor-windows-restore"` in `80002.json`.
The scheduled step 1 Staking `acceptOwnership` batch is unaffected (still pending, ready 2026-12-27 15:27:00 EST).
