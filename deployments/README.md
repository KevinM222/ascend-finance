# Deployments (testnets only)

`<chainId>.json` files are written by `DeployAscend` when run with `WRITE_DEPLOYMENTS=true`
(public addresses only — never keys). `84532` = Base Sepolia, `80002` = Polygon Amoy.
The web app reads these via `web/scripts/sync-deployments.mjs` → `web/lib/deployments.generated.ts`.

## Status (2026-12-04)

- **80002 Polygon Amoy — deployed** (`80002.json`): ASC, BurnMintTokenPool (registered in the CCIP TokenAdminRegistry, pool set,
  pool is an ASC minter), Staking, DEX (fee tiers + Chainlink feeds set), Vault (labelled mock lending market), Messenger,
  Timelock, Governor, oracles. **Not yet done on Amoy:** remote-chain pool config + messenger peer (`ConfigureRemote`, needs Base),
  seed liquidity, ownership handoff (`Handoff.s.sol`).
- **84532 Base Sepolia — not deployed** (deployer balance 0).
- The web app only lights up what is actually usable: vault + liquidity as soon as deployed; swap once a pool has liquidity;
  stake once ASC is obtainable; bridge once both chains are deployed and the pool lane is linked (`useFeatureReady`).

### Recovering a half-finished deploy
`DeployAscend` writes `<chainId>.json` only at the end. If a run stops part-way (e.g. out of gas), the contracts that did land are in
`contracts/broadcast/Deploy.s.sol/<chainId>/run-latest.json` (`contractAddress` per CREATE). Seed `<chainId>.json` with those
addresses (same keys as above), then re-run with `DEPLOY_RESUME=true`: only the missing pieces are sent. Note Foundry checks
`gasLimit × maxFeePerGas` against the balance per transaction; when funds are tight pass `--with-gas-price <max gwei>
--priority-gas-price <tip gwei>` (Amoy needs a ≥25 gwei tip) so the big last transaction isn't rejected up front.
