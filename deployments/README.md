# Deployments (testnets only)

`<chainId>.json` files are written by `DeployAscend` when run with `WRITE_DEPLOYMENTS=true`
(public addresses only — never keys). `84532` = Base Sepolia, `80002` = Polygon Amoy.
The web app reads these via `web/scripts/sync-deployments.mjs` → `web/lib/deployments.generated.ts`.
