# Deployments (testnets only)

`<chainId>.json` files are written by `DeployAscend` when run with `WRITE_DEPLOYMENTS=true`
(public addresses only — never keys). `84532` = Base Sepolia, `80002` = Polygon Amoy.
The web app reads these via `web/scripts/sync-deployments.mjs` → `web/lib/deployments.generated.ts`.

## Status (2026-12-04, 20:10 ET)

- **80002 Polygon Amoy and 84532 Base Sepolia: deployed** (`80002.json`, `84532.json`). ASC pools registered in each
  chain's CCIP TokenAdminRegistry; `ConfigureRemote` run on both chains (pool lanes + messenger peers, 100k ASC/day rate limits).
- Seeded: Amoy ASC/WPOL pool (500 ASC + 0.027 WPOL), 900 ASC staked, vault 8 USDC; Base USDC/WETH pool (3 USDC + 0.00216 WETH),
  vault 40 Aave-test USDC.
- ASC supply exists only on Amoy (home chain). Base gets ASC only via an Amoy → Base CCIP transfer.
- Not done yet: ownership handoff (`Handoff.s.sol`).
- The web app only lights up what is actually usable (`useFeatureReady`): swap needs a seeded pool, stake needs ASC in
  circulation on that chain, bridge needs both chains deployed and the lane linked.

### Recovering a half-finished deploy
`DeployAscend` writes `<chainId>.json` only at the end. If a run stops part-way (e.g. out of gas), the contracts that did land are in
`contracts/broadcast/Deploy.s.sol/<chainId>/run-latest.json` (`contractAddress` per CREATE). Seed `<chainId>.json` with those
addresses (same keys as above), then re-run with `DEPLOY_RESUME=true`: only the missing pieces are sent. Note Foundry checks
`gasLimit × maxFeePerGas` against the balance per transaction; when funds are tight pass `--with-gas-price <max gwei>
--priority-gas-price <tip gwei>` (Amoy needs a ≥25 gwei tip) so the big last transaction isn't rejected up front.
