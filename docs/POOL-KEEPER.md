# Pool keeper (testnets only)

Keeps the Ascend DEX pools close to Chainlink's price so the on-chain 3% `OracleDeviation` guard never blocks a normal swap.
It is a **box script** run from the deployer wallet; nothing about it is in GitHub or Vercel and the deployer key is never
put in a CI/hosting secret.

## Run it

```bash
source /tmp/ascend-env.sh                          # RPC URLs (+ KS/ME); keystore + password stay under /home/box/ascend-secrets
scripts/rebalance-pools                            # all chains, fix any pool more than 150 bps from the oracle
scripts/rebalance-pools --dry-run                  # report only, no transactions
scripts/rebalance-pools --chains base,amoy         # subset
scripts/rebalance-pools --threshold-bps 100
```

Schedule (every 30 min is plenty; it exits 0 when all is well, 1 when something needs attention, and holds a file lock so
overlapping runs are harmless):

```cron
*/30 * * * * . /tmp/ascend-env.sh && /workspace/ascend-finance/scripts/rebalance-pools >/dev/null 2>&1
```

Output: JSON lines in `/workspace/ascend-finance-logs/rebalance.log` (`OK`, `FIXED`, `WARN`, `ERROR`, `SUMMARY`; RPC URLs and
keys are never logged).

## What it does (and does not)

* For every pool on every chain whose two tokens both have a Chainlink-backed feed in the DEX (`priceFeeds(token)`), it
  compares pool price with oracle price. Above the threshold it swaps from the deployer wallet **toward** the oracle price
  (that direction is always allowed by the guard) just enough to close the gap, capped at 25% of the pool per run.
* It skips a feed that is more than 72 h stale. It wraps spare native token into WETH/WPOL when it needs it (keeping a gas
  reserve). If the deployer lacks the token it needs, it logs `WARN … deployer lacks <token>` and exits 1.
* It never adds/removes liquidity, never calls an owner function, never bridges.
* ASC pools (ASC has no Chainlink feed) and everything on Robinhood testnet (no Chainlink testnet feeds) are **not
  oracle-guarded** and are not touched; the Swap page says so.

## Seeding

```bash
scripts/ascend_pools.py seed --chain sepolia --asc 100 --asc-usd 0.05   # ASC/WETH, ETH price from the chain's Chainlink feed
scripts/ascend_pools.py seed-usdc --chain sepolia --usdc 5               # USDC/WETH at the Chainlink price
```

ASC's reference price on the new chains is a testnet convention of **$0.05**. ASC has no market price.

## Funding the keeper

The keeper spends testnet tokens the deployer already holds. Circle USDC (Base/Sepolia/…) only comes from faucets, so a
`USDC/WETH` pool that drifts the "USDC is overpriced" way needs USDC in the deployer wallet. Top up from the Coinbase CDP
faucet (Base Sepolia, Ethereum Sepolia) or faucet.circle.com. WETH is wrapped from native automatically.
