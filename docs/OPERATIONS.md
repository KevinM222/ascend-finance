# Operations (testnets)

Box-only tooling. Nothing here needs, or is allowed to hold, the deployer key except the pool keeper.

| Script | What | Keys? | Writes? |
|---|---|---|---|
| `scripts/health-check` | RPC freshness, contract code, CCIP lanes vs the mesh, pools, feed freshness, keeper gas, live site + `/api/ccip` | none | no (log only) |
| `scripts/rebalance-pools` | keeps guarded pools within 1.5% of Chainlink (see `POOL-KEEPER.md`) | deployer keystore | yes, testnet swaps |
| `scripts/ascend_pools.py seed / seed-usdc` | create ASC/WETH or USDC/WETH test pools | deployer keystore | yes |

```bash
source /tmp/ascend-env.sh
scripts/health-check            # human summary; exit 1 on any FAIL
scripts/health-check --json     # machine-readable
scripts/health-check --chains linea,op --site ""   # skip the website checks
```

Logs: `/workspace/ascend-finance-logs/health.log` and `rebalance.log` (JSON lines). Neither scheduler is enabled; Kevin
approves any recurring schedule.

## Bridge tracking in the app

`/api/ccip?q=<source tx hash | message id>` is a read-only proxy of the public CCIP Explorer (which sends no CORS headers).
The Bridge page records each transfer you send in `localStorage` (no server state) and shows sent → finalized → committed →
delivered, with links to the source tx, the CCIP message and the destination tx. Any transfer can be looked up by hash.

## Ownership step 1: finishing after the 2-day delay

From **2026-12-27 15:31 EST**, on each testnet, the scheduled timelock batch (`ownershipStep1` in `deployments/<chainId>.json`)
can be executed by anyone: `Timelock.executeBatch(targets, [0,…], [acceptOwnership(),…], 0x0, salt)`. Then check that
`owner()` is the timelock on the DEX and Staking. Only after that, and only if the governor still holds PROPOSER and CANCELLER
and `getMinDelay()` is 172800, does the deployer renounce PROPOSER, CANCELLER and DEFAULT_ADMIN (admin last). If any check
fails, stop on that chain and do not renounce. Box helper (not in the repo): `/workspace/ascend-finance-logs/ownership-step1-finish.py <chain> [--dry]`.

## AscendDEX v2 timelock execution (ready 2026-12-30 07:13 EST)

From **2026-12-30 07:13 EST**, execute the scheduled DEX v2 ownership acceptances (and the Base Sepolia `setPoolConfig(USDC, VaultAsset, 80, true)` batch) using `/workspace/ascend-finance-logs/dex-v2-timelock-finish.py <chain> [--dry]`. Deployer timelock roles are left intact.
