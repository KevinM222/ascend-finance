import { Card, PageHeader } from "@/components/ui";
import { DISCLAIMER } from "@/components/Footer";

export const metadata = { title: "About — Ascend Finance (testnet)" };

const PROPERTIES = [
  "No admin, owner or governance function can move user funds: vault assets, staked ASC, LP reserves and claimable distributions only move on the user's own transaction.",
  "Withdrawals (vault, staking, liquidity) are always available and never depend on oracles, CCIP, pauses or admins.",
  "Governance is limited to an allowlist of bounded technical parameters (fee ≤ 1%, protocol share ≤ 50%, discount tiers, price feeds, CCIP rate limits) and runs through a timelock.",
  "ASC has no pause, blacklist or forced transfer. Minting is restricted to Chainlink CCIP token pools and can be permanently locked.",
  "The app connects to your wallet only when you click “Connect wallet”, and you sign every transaction yourself.",
];

export default function About() {
  return (
    <div className="max-w-3xl">
      <PageHeader title="About Ascend" subtitle="Non-custodial multichain DeFi utilities on nine testnets (Base, Polygon, Ethereum, Arbitrum, OP, Linea, Robinhood Chain, Unichain and Ink), built on Chainlink." />
      <div className="space-y-4">
        <Card title="What ASC is for">
          <ul className="list-disc space-y-2 pl-5 text-sm text-sage">
            <li>
              <b>Swap-fee discounts:</b> staked ASC (held ≥ 24h) lowers your AscendDEX swap fee by tier.
            </li>
            <li>
              <b>Limited technical governance:</b> vote on bounded protocol parameters. Governance cannot touch user balances.
            </li>
            <li>
              <b>Cross-chain:</b> ASC moves between the nine testnets via Chainlink CCIP burn-and-mint token pools (23 lanes; see Networks).
            </li>
          </ul>
        </Card>
        <Card title="Non-custodial properties (enforced in code)">
          <ul className="list-disc space-y-2 pl-5 text-sm text-sage">
            {PROPERTIES.map((g) => (
              <li key={g}>{g}</li>
            ))}
          </ul>
        </Card>
        <Card title="Important">
          <p className="text-sm leading-relaxed text-sage">{DISCLAIMER}</p>
        </Card>
      </div>
    </div>
  );
}
