# Ascend Finance

**v2 (in progress, testnet-only):** non-custodial multichain DeFi utilities on Base Sepolia and Polygon Amoy — ASC utility token (swap-fee discounts + limited technical governance), ASC staking, a modular DEX with Chainlink Price Feeds, ASC cross-chain via Chainlink CCIP burn-and-mint token pools, and a Next.js frontend.

> Experimental, unaudited, testnets only. ASC is a utility token — not an investment, no promised returns. Ascend never custodies user funds.

The original static site (`index.html`, `Staking.html`, `dex.html`, `whitepaper.html`, `roadmap.html`) and the Hardhat v1 project (`AscendDEX/`) remain in place and still power https://ascendfinance.technology (GitHub Pages).

## Layout

```
contracts/   Foundry: src/ (token, staking, dex, oracle, governance, vault, ccip), test/ (unit, integration, fork), script/ (deploy, configure, hand-over)
web/         Next.js 16 App Router + TypeScript + wagmi v3 + viem + Tailwind v4 (+ Vitest)
docs/        ROADMAP.md (repo review), ARCHITECTURE.md, DECISIONS.md
```

## Contracts

```bash
cd contracts
./install-deps.sh            # forge-std, OpenZeppelin v5.1.0, chainlink-local v0.2.5 (gitignored lib/)
forge build
forge test                   # unit + integration (fork tests auto-skip)
BASE_SEPOLIA_RPC_URL=https://sepolia.base.org \
POLYGON_AMOY_RPC_URL=https://polygon-amoy-bor-rpc.publicnode.com \
forge test --match-path 'test/fork/*'   # fork tests against live CCIP + feeds (read-only)
```

### Deploying (requires Kevin's explicit approval — nothing has been deployed)

1. Create an encrypted keystore (never paste a raw key): `cast wallet import ascend-testnet --interactive`
2. Dry-run (simulation only): `forge script script/Deploy.s.sol:DeployAscend --rpc-url polygon_amoy` (and `base_sepolia`)
3. Broadcast, per chain: add `--account ascend-testnet --broadcast`
4. Link chains (pools + messengers, rate limits): `script/Deploy.s.sol:ConfigureRemote` on each chain
5. Optional hand-over to governance: `script/Deploy.s.sol:HandOverToGovernance`

Scripts revert on any chain other than 84532 / 80002.

## Web

```bash
cd web
npm install
cp .env.example .env.local   # public addresses only, after an approved deployment
npm run dev                  # http://localhost:3000
npm test                     # vitest
npm run build
npm run gen:abis             # refresh lib/abis.ts after `forge build`
```

Tabs: Dashboard · Swap · Liquidity · Stake · Bridge · Vault · About. The wallet connects only when you click **Connect wallet**.

See `docs/ARCHITECTURE.md` and `docs/DECISIONS.md`.
