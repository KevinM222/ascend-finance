# Ascend web (testnet)

Next.js 16 App Router + TypeScript + wagmi v3 + viem + Tailwind v4.

- `lib/chains.ts` — Base Sepolia / Polygon Amoy metadata (CCIP selectors, routers, USDC, WETH/WPOL). No mainnets.
- `lib/contracts.ts` — Ascend addresses from `NEXT_PUBLIC_*` env (unset until an approved deployment).
- `lib/abis.ts` — generated from Foundry artifacts (`npm run gen:abis`).
- `lib/ccip.ts` — CCIP message / extraArgs encoding for the bridge (user → Chainlink router directly).
- `components/` — wallet (connect on click only), network selector, approvals, tx status, disclaimers.

Scripts: `npm run dev`, `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`.
