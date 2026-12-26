# Ascend Finance

**v2, testnet-only:** non-custodial multichain DeFi utilities on **nine testnets**: Base Sepolia, Polygon Amoy, Ethereum Sepolia, Arbitrum Sepolia, OP Sepolia, Linea Sepolia, Robinhood Chain Testnet, Unichain Sepolia and Ink Sepolia:
- **ASC** utility token, used for swap-fee discounts and limited technical governance;
- ASC **staking**, which unlocks discounts and receives a fee-only stream;
- a modular **DEX** guarded by Chainlink Price Feeds;
- a non-custodial ERC-4626 **USDC vault** that supplies to Aave v3;
- ASC cross-chain transfers via **Chainlink CCIP** burn-and-mint token pools;
- a Next.js frontend with RainbowKit.

> Experimental, unaudited, testnets only. ASC is a utility token. It is not an investment, and nothing here is promised. Ascend never custodies user funds.
>
> **Legacy token:** the earlier ASC on Polygon mainnet (`0x4456b0f017f6bf9b0aa7a0ac3d3f224902a1937a`) is not used by v2 and is left untouched. See `docs/MIGRATION.md`.

## Live testnet deployment (2026-12-06)
Seven chains are deployed and linked over every CCIP lane that exists (16 pairs; Linea only reaches Ethereum Sepolia + OP Sepolia, Robinhood has no vault/oracle guard because Chainlink has no feeds there); see the lane matrix in [`deployments/README.md`](deployments/README.md). The original pair is exercised; ASC bridges **both ways** (Amoy → Base, Base → Amoy). Addresses, explorer links and verified
transactions: [`deployments/README.md`](deployments/README.md). **Update 2026-12-23:** Unichain Sepolia and Ink Sepolia were added, making nine testnets linked over 23 bidirectional CCIP lane pairs (see the Unichain & Ink section of `deployments/README.md`). Frontend: https://ascend-finance-v2.vercel.app.
The ownership handoff to the timelock + Safe is **prepared but not executed**: [`docs/OWNERSHIP.md`](docs/OWNERSHIP.md), [`docs/HANDOFF-DRYRUN.md`](docs/HANDOFF-DRYRUN.md). **Update 2026-12-25:** step 1 started on all nine testnets. DEX and Staking `transferOwnership(timelock)` are pending, and the timelock acceptance batches are scheduled for 2026-12-27 15:26–15:30 EST. The deployer keeps its timelock roles until then (see `docs/OWNERSHIP.md`).

The pre-v2 static site and the Hardhat v1 project were removed from the tree; they are preserved in git as tag `legacy-v1` and branch `legacy`.

## Layout
```
contracts/    Foundry: src/ (token, staking, dex, oracle, governance, vault, ccip, mocks), test/ (unit, integration, fork), script/
web/          Next.js 16 App Router + TypeScript + wagmi v2 + RainbowKit + viem + Tailwind v4 (+ Vitest)
deployments/  <chainId>.json, public testnet addresses written by the deploy script
docs/         ROADMAP, ARCHITECTURE, DECISIONS, DEPLOY, OWNERSHIP, HANDOFF-DRYRUN, MIGRATION, LICENSING, SECURITY-REVIEW, AUDIT-PREP
```

## Contracts
```bash
cd contracts
./install-deps.sh            # forge-std, OpenZeppelin v5.1.0, chainlink-local v0.2.5 (gitignored lib/)
forge build
forge test                   # unit + integration + invariants (fork tests auto-skip without RPC env)
BASE_SEPOLIA_RPC_URL=https://sepolia.base.org \
POLYGON_AMOY_RPC_URL=https://polygon-amoy-bor-rpc.publicnode.com \
forge test                   # + fork tests: real CCIP lane, real Aave v3, live feeds, live-config check, handoff rehearsal
```
Both RPC variables must be set (valid URLs) for any fork test to run; with neither set they skip. Fork tests are read-only (they use `vm.prank` on a local fork; nothing is broadcast). Useful subsets:
```bash
forge test --match-path 'test/fork/LiveConfigFork.t.sol' -vv   # live pools, lanes, rate limits, peers, cross-chain supply == 10,000,000 ASC
forge test --match-path 'test/fork/HandoffFork.t.sol' -vv      # full ownership handoff rehearsal on both live chains (throw-away 2-of-3 Safe)
FOUNDRY_INVARIANT_RUNS=1000 FOUNDRY_FUZZ_RUNS=5000 forge test --no-match-path 'test/fork/*'   # long fuzz/invariant campaign
```

### Testnet deployment (84532 / 80002 only; scripts revert elsewhere)
Use an encrypted Foundry keystore, never a raw key.

**One command, gated and resumable:**
```bash
KEYSTORE=/path/to/keystore PASSWORD_FILE=/path/to/password scripts/deploy-testnets.sh   # add PAY_IN_LINK=true to budget for LINK fees
```
1. **Preflight** (`script/Preflight.s.sol`, read-only) runs on both chains first. It prints the gas token and LINK each chain needs (measured gas × live gas price + 25% buffer, live CCIP `getFee` + 20%), what the deployer has, and exactly what is **MISSING**. With `PREFLIGHT_STRICT=true` it reverts, so nothing is broadcast unless **both** chains can finish.
   Run it alone: `DEPLOYER=0x… forge script script/Preflight.s.sol --rpc-url polygon_amoy` (or `base_sepolia`).
2. **Deploy** (`Deploy.s.sol:DeployAscend` with `DEPLOY_RESUME=true WRITE_DEPLOYMENTS=true`). Any contract already recorded in `deployments/<chainId>.json` with code on-chain is reused, and every config step checks state first, so a failed run can simply be repeated.
3. **Link** (`Deploy.s.sol:ConfigureRemote`), file-driven from both `deployments/*.json` (env overrides: `LOCAL_POOL LOCAL_MESSENGER REMOTE_POOL REMOTE_TOKEN REMOTE_MESSENGER`). Skips lanes and peers that are already set.

Then:
- Bridge: `script/Flows.s.sol:BridgeASC` (works from either chain; destination is the other one). Fees are paid in the native gas token by default; `PAY_IN_LINK=true` pays in LINK. Measured: Amoy → Base ≈ 2.8 POL or ≈ 0.02 LINK; Base → Amoy ≈ 0.000185 ETH or ≈ 0.03 LINK (0.0366 LINK for 1,000 ASC on 2026-12-05). Fees move with gas prices; the UI shows the live quote.
- Demo flows: `script/Flows.s.sol:DemoFlows` (stake, liquidity, swap, fee distribution, vault).
- Ownership handoff (see `docs/OWNERSHIP.md`; **not executed**): `script/Handoff.s.sol` `HandoffPreview` (read-only role report) → `DeploySafe` → `HandoffStart` → wait 2 days → `HandoffFinish`.
- Sync the web app: `cd web && npm run sync:deployments`.

**Funding needed (preflight, 2026-12-04, Amoy gas 60 gwei, Base 0.006 gwei)** for a full deploy + link + demo + one bridge per chain:

| Chain | Native-fee mode (default, no LINK) | LINK-fee mode |
|---|---|---|
| Polygon Amoy | **5.20 POL** (CCIP fee to Base ≈ 2.8 POL) | **1.84 POL + 0.024 LINK** |
| Base Sepolia | **0.0014 ETH** | 0.0012 ETH + 0.037 LINK |

Deploy alone (no demo or bridge) is ≈1.34 POL on Amoy at 60 gwei, so 1 POL is not enough even for that.

**Invariant / fuzz suites:** `forge test --match-path "test/invariant/*"` (64 runs × depth 64 by default; the 2026-12-05 campaign used 1000 invariant runs and 5000 fuzz runs and passed, see `docs/SECURITY-REVIEW.md`).

**Static analysis:** `cd contracts && slither . --filter-paths "lib/|test/|script/" --exclude-informational --exclude-optimization` (slither 0.11; results triaged in `docs/SECURITY-REVIEW.md`).

## Web
```bash
cd web
npm install
cp .env.example .env.local   # optional: NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID, RPC overrides
npm run dev                  # http://localhost:3000
npm test && npm run build    # vitest (incl. wording + security-header tests), then next build
npx tsc --noEmit && npx eslint app components lib test
npm run gen:abis             # refresh lib/abis.ts after `forge build`
# End-to-end (Playwright) against local anvil forks of both testnets:
npm run e2e:forks            # anvil forks :8545/:8546 + real deploy scripts + demo state (fork-only dev key)
E2E_CHROME=/usr/bin/google-chrome npm run e2e   # builds into .next-e2e, injects a mock wallet, runs desktop + mobile
```

- **Wallets:** injected (MetaMask, Rabby, …) and Coinbase Wallet always. WalletConnect, MetaMask Mobile and Rainbow appear when `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` is set.
- **Tabs:** Dashboard · Swap · Liquidity · Stake · Bridge · Vault · About.
- The wallet connects only when you click **Connect wallet**.
- **Vercel:** project `ascend-finance-v2` has Root Directory `web` and (until PR #1 merges) Production Branch `v2-rebuild`. CLI deploys must be run from the **repository root**, not `web/`. See `docs/DEPLOY.md`.
- **Bridge fees are paid by the user** to Chainlink, in ETH/POL by default or LINK if chosen. Before you confirm, the bridge shows the live `getFee` quote, what the recipient receives (1:1), the estimated arrival (an estimate, about 20–30 min) and the pool's current rate-limit capacity. Ascend never subsidises or marks up CCIP fees.

## Licensing
Ascend code is MIT. The Chainlink CCIP token-pool contracts are imported dependencies under BUSL-1.1 with Chainlink's CCIP use grant; see `docs/LICENSING.md` (not legal advice).

## Domains and cut-over
See `docs/DEPLOY.md`. The cut-over is done: https://ascendfinance.technology and https://ascend-finance-v2.vercel.app serve v2 from Vercel (production branch `v2-rebuild`). The legacy site is gone from the live domain and preserved only as tag `legacy-v1` / branch `legacy`.
