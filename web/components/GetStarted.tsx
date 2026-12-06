"use client";

import Link from "next/link";
import { useAccount, useBalance } from "wagmi";
import { CHAIN_META, isSupportedChain } from "@/lib/chains";
import { Card } from "./ui";

/** Faucets that need no Ascend account. Some faucets ask for their own sign-in or a captcha; noted per link. */
export const FAUCETS = [
  { label: "Base Sepolia ETH (Coinbase CDP)", href: "https://portal.cdp.coinbase.com/products/faucet", note: "Coinbase sign-in" },
  { label: "Base Sepolia ETH (ethfaucet.com)", href: "https://ethfaucet.com", note: "address form" },
  { label: "Polygon Amoy POL", href: "https://faucet.polygon.technology", note: "Polygon faucet" },
  { label: "Testnet USDC (Circle)", href: "https://faucet.circle.com", note: "Base Sepolia & Amoy" },
  { label: "Testnet LINK (Chainlink)", href: "https://faucets.chain.link", note: "optional, only for paying bridge fees in LINK" },
] as const;

function Step({ n, done, title, children }: { n: number; done: boolean; title: string; children?: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span
        aria-hidden
        className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${done ? "bg-mint/20 text-mint" : "border border-line text-slate"}`}
      >
        {done ? "✓" : n}
      </span>
      <div className="text-sm">
        <p className={done ? "text-mint" : "text-sage"}>{title}</p>
        {children && <div className="mt-0.5 text-xs text-slate">{children}</div>}
      </div>
    </li>
  );
}

export function GetStarted() {
  const { isConnected, chainId } = useAccount();
  const onTestnet = isConnected && isSupportedChain(chainId);
  const { data: gas } = useBalance({ chainId: onTestnet ? chainId : undefined, query: { enabled: onTestnet } });
  const hasGas = !!gas && gas.value > 0n;
  const sym = onTestnet ? CHAIN_META[chainId].nativeSymbol : "ETH / POL";
  return (
    <Card title="Get started" right={<span className="text-[11px] text-slate">testnets only · test tokens have no value</span>}>
      <ol className="space-y-3" data-testid="get-started">
        <Step n={1} done={isConnected} title="Connect a wallet">
          Use the Connect button at the top. Ascend never holds your funds; every action is a transaction you sign.
        </Step>
        <Step n={2} done={onTestnet} title="Switch to a supported testnet (Base, Polygon Amoy, Sepolia, Arbitrum, OP, Linea or Robinhood)">
          Your wallet will be prompted to switch if needed.
        </Step>
        <Step n={3} done={hasGas} title={`Get a little test gas (${sym})`}>
          <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
            {FAUCETS.map((f) => (
              <li key={f.href}>
                <a className="underline hover:text-aqua" href={f.href} target="_blank" rel="noreferrer">
                  {f.label}
                </a>{" "}
                <span className="opacity-70">({f.note})</span>
              </li>
            ))}
          </ul>
        </Step>
        <Step n={4} done={false} title="Try a feature">
          <Link className="underline hover:text-aqua" href="/swap">Swap</Link>, <Link className="underline hover:text-aqua" href="/stake">stake ASC for fee discounts</Link>,{" "}
          <Link className="underline hover:text-aqua" href="/bridge">bridge ASC</Link> or use the <Link className="underline hover:text-aqua" href="/vault">USDC vault</Link>.
        </Step>
      </ol>
    </Card>
  );
}
