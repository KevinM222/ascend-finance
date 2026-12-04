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
Use an encrypted Foundry keystore (`--keystore <file> --password-file <file>`), never a raw key. Set `K="--keystore … --password-file …"`.

1. Deploy both chains:
   `WRITE_DEPLOYMENTS=true forge script script/Deploy.s.sol:DeployAscend --rpc-url polygon_amoy $K --broadcast`
   Then run the same with `--rpc-url base_sepolia`.
2. Link the chains (pools, rate limits, messengers): `script/Deploy.s.sol:ConfigureRemote` on each chain.
   - Env: `LOCAL_POOL LOCAL_MESSENGER REMOTE_POOL REMOTE_TOKEN REMOTE_MESSENGER`.
3. Exercise the flows:
   - Bridge with `script/Flows.s.sol:BridgeASC`. Use `PAY_IN_LINK=true` from Amoy: the CCIP fee is ≈0.02 LINK, versus ≈2.8 POL in native.
   - Run `script/Flows.s.sol:DemoFlows` for stake, liquidity, swap, fee distribution and the vault.
4. Ownership handoff (see `docs/OWNERSHIP.md`): `script/Handoff.s.sol` `DeploySafe` → `HandoffStart` → wait 2 days → `HandoffFinish`.
5. Sync the web app: `cd web && npm run sync:deployments`.

## Web
```bash
cd web
npm install
cp .env.example .env.local   # optional: NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID, RPC overrides
npm run dev                  # http://localhost:3000
npm test && npm run build
npm run gen:abis             # refresh lib/abis.ts after `forge build`
```

- **Wallets:** injected (MetaMask, Rabby, …) and Coinbase Wallet always. WalletConnect, MetaMask Mobile and Rainbow appear when `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` is set.
- **Tabs:** Dashboard · Swap · Liquidity · Stake · Bridge · Vault · About.
- The wallet connects only when you click **Connect wallet**.

## Licensing
Ascend code is MIT. The Chainlink CCIP token-pool contracts are imported dependencies under BUSL-1.1 with Chainlink's CCIP use grant; see `docs/LICENSING.md` (not legal advice).

## Domains and cut-over
See `docs/DEPLOY.md`. Today the legacy site stays at https://ascendfinance.technology (GitHub Pages) and v2 is at https://ascend-finance-v2.vercel.app. At Kevin's go, both the apex and the Vercel address will serve v2, and the legacy site will move to https://legacy.ascendfinance.technology. Do not merge PR #1 or change DNS until that plan is executed.
