# Ascend Finance

**v2, testnet-only:** non-custodial multichain DeFi utilities on **Base Sepolia** and **Polygon Amoy**:
- **ASC** utility token, used for swap-fee discounts and limited technical governance;
- ASC **staking**, which unlocks discounts and receives a fee-only stream;
- a modular **DEX** guarded by Chainlink Price Feeds;
- a non-custodial ERC-4626 **USDC vault** that supplies to Aave v3;
- ASC cross-chain transfers via **Chainlink CCIP** burn-and-mint token pools;
- a Next.js frontend with RainbowKit.

> Experimental, unaudited, testnets only. ASC is a utility token. It is not an investment, and nothing here is promised. Ascend never custodies user funds.
>
> **Legacy token:** the earlier ASC on Polygon mainnet (`0x4456b0f017f6bf9b0aa7a0ac3d3f224902a1937a`) is not used by v2 and is left untouched. See `docs/MIGRATION.md`.

The pre-v2 static site and the Hardhat v1 project now live in `legacy/` for reference.

## Layout
```
contracts/    Foundry: src/ (token, staking, dex, oracle, governance, vault, ccip, mocks), test/ (unit, integration, fork), script/
web/          Next.js 16 App Router + TypeScript + wagmi v2 + RainbowKit + viem + Tailwind v4 (+ Vitest)
deployments/  <chainId>.json, public testnet addresses written by the deploy script
docs/         ROADMAP, ARCHITECTURE, DECISIONS, OWNERSHIP, MIGRATION, LICENSING, SECURITY-REVIEW
legacy/       the original static site + AscendDEX (Hardhat v1), unchanged
```

## Contracts
```bash
cd contracts
./install-deps.sh            # forge-std, OpenZeppelin v5.1.0, chainlink-local v0.2.5 (gitignored lib/)
forge build
forge test                   # unit + integration (fork tests auto-skip without RPC env)
BASE_SEPOLIA_RPC_URL=https://sepolia.base.org \
POLYGON_AMOY_RPC_URL=https://polygon-amoy-bor-rpc.publicnode.com \
forge test                   # + live-fork tests: real CCIP lane, real Aave v3, live feeds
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
- Bridge: `script/Flows.s.sol:BridgeASC`. Fees are paid in the native gas token by default; `PAY_IN_LINK=true` pays in LINK (from Amoy ≈0.02 LINK vs ≈2.8 POL).
- Demo flows: `script/Flows.s.sol:DemoFlows` (stake, liquidity, swap, fee distribution, vault).
- Ownership handoff (see `docs/OWNERSHIP.md`): `script/Handoff.s.sol` `DeploySafe` → `HandoffStart` → wait 2 days → `HandoffFinish`.
- Sync the web app: `cd web && npm run sync:deployments`.

**Funding needed (preflight, 2026-12-04, Amoy gas 60 gwei, Base 0.006 gwei)** for a full deploy + link + demo + one bridge per chain:

| Chain | Native-fee mode (default, no LINK) | LINK-fee mode |
|---|---|---|
| Polygon Amoy | **5.20 POL** (CCIP fee to Base ≈ 2.8 POL) | **1.84 POL + 0.024 LINK** |
| Base Sepolia | **0.0014 ETH** | 0.0012 ETH + 0.037 LINK |

Deploy alone (no demo or bridge) is ≈1.34 POL on Amoy at 60 gwei, so 1 POL is not enough even for that.

**Invariant / fuzz suites:** `forge test --match-path "test/invariant/*"` (64 runs × depth 64; `FOUNDRY_INVARIANT_RUNS=256` for longer).

## Web
```bash
cd web
npm install
cp .env.example .env.local   # optional: NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID, RPC overrides
npm run dev                  # http://localhost:3000
npm test && npm run build
npm run gen:abis             # refresh lib/abis.ts after `forge build`
# End-to-end (Playwright) against local anvil forks of both testnets:
npm run e2e:forks            # anvil forks :8545/:8546 + real deploy scripts + demo state (fork-only dev key)
E2E_CHROME=/usr/bin/google-chrome npm run e2e   # builds into .next-e2e, injects a mock wallet, runs desktop + mobile
```

- **Wallets:** injected (MetaMask, Rabby, …) and Coinbase Wallet always. WalletConnect, MetaMask Mobile and Rainbow appear when `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` is set.
- **Tabs:** Dashboard · Swap · Liquidity · Stake · Bridge · Vault · About.
- The wallet connects only when you click **Connect wallet**.
- **Vercel:** project `ascend-finance-v2` has Root Directory `web` and (until PR #1 merges) Production Branch `v2-rebuild`. CLI deploys must be run from the **repository root**, not `web/`. See `docs/DEPLOY.md`.
- **Bridge fees are paid by the user** to Chainlink, in ETH/POL by default or LINK if chosen. Before you confirm, the bridge shows the live `getFee` quote, what the recipient receives (1:1), the estimated arrival (about 20–30 min) and the pool's current rate-limit capacity. Ascend never subsidises or marks up CCIP fees.

## Licensing
Ascend code is MIT. The Chainlink CCIP token-pool contracts are imported dependencies under BUSL-1.1 with Chainlink's CCIP use grant; see `docs/LICENSING.md` (not legal advice).

## Domains and cut-over
See `docs/DEPLOY.md`. Today the legacy site stays at https://ascendfinance.technology (GitHub Pages) and v2 is at https://ascend-finance-v2.vercel.app. At Kevin's go, both the apex and the Vercel address will serve v2, and the legacy site will move to https://legacy.ascendfinance.technology. Do not merge PR #1 or change DNS until that plan is executed.
