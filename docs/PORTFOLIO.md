# Portfolio page and first-run checklist

`/portfolio` is a read-only, cross-chain view of one wallet. It signs and sends nothing.

**Reads.** One Multicall3 request per testnet (all seven), each its own query, so a chain whose RPC fails shows as
"unavailable" and never blocks the others. Per chain: native balance (`getEthBalance` via Multicall3), `balanceOf` for ASC,
wrapped native, USDC (and Aave test USDC on Base), `sharesOf` + `pools` for every token pair in the Ascend DEX, vault
`balanceOf`/`maxWithdraw` (+ `convertToAssets` for the asset value), staking `balanceOf` and `earned` for each known reward token,
and the chain's Chainlink feeds. Logic is in `web/lib/portfolio.ts` (pure, unit-tested); the hook is
`web/components/portfolio/usePortfolio.ts`.

**Pricing.** Chainlink feeds where a testnet has them (ETH/USD, USDC/USD; POL is derived from LINK/USD ÷ LINK/POL as on the
dashboard). Robinhood has no feeds, so its ETH is valued with Ethereum Sepolia's ETH/USD feed and labelled as a reference. ASC has no market price:
it is shown at the **testnet convention of $0.05** and labelled "testnet price". Holdings with no price source are flagged, not guessed.

**Deep links.** Every feature page accepts `?chain=<id>` (`ChainParamSync`): it sets the viewing chain and, if a wallet is connected on another
network, asks the wallet to switch. `/liquidity?chain=…#remove` and `/vault?chain=…#withdraw` scroll to the withdraw sections.

**Get-started checklist** (`components/GetStarted.tsx`, home, dashboard, portfolio). Steps tick themselves: connected; native balance > 0 on any chain;
ASC held/staked/in LP; first swap and first bridge. Swap and bridge hashes are remembered in this browser
(`localStorage` `ascend.activity.v1`, hash + chain only) and only count once the receipt is verified `success` on-chain. Dismissal is stored in
`ascend.getstarted.dismissed.v1`; Portfolio shows a "show again" link.

**Limits.** Swaps/bridges made from another browser or wallet app are not detected by the checklist (no indexer). LP positions are found by
probing pairs of the tokens the UI knows (the DEX has no pool enumeration).
