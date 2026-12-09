import Link from "next/link";
import { LegacyNoticeLink } from "./LegacyNotice";

export const DISCLAIMER =
  "Ascend Finance is experimental, unaudited software running on public testnets only (Base Sepolia, Polygon Amoy, Ethereum Sepolia, Arbitrum Sepolia, OP Sepolia, Linea Sepolia and Robinhood Chain Testnet). Testnet tokens have no monetary value. ASC is a utility token used for swap-fee discounts and limited technical governance; it is not an investment, and nothing here is an offer, a promise of returns, or financial advice. Ascend is non-custodial: it never holds your keys, and only you can move your funds.";

export function Footer() {
  return (
    <footer className="glass-bar mt-16 border-t border-line">
      <div className="mx-auto max-w-6xl px-4 py-6 text-xs leading-relaxed text-slate">
        <p>{DISCLAIMER}</p>
        <p className="mt-2">
          Cross-chain transfers use Chainlink CCIP; prices use Chainlink Data Feeds.{" "}
          <Link className="underline hover:text-aqua" href="/networks">What works on each network &amp; test-token faucets</Link>.
        </p>
        <LegacyNoticeLink />
      </div>
    </footer>
  );
}
