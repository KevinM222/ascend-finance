"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ConnectButton, NetworkSelector } from "./Wallet";

export const NAV = [
  { href: "/", label: "Dashboard" },
  { href: "/swap", label: "Swap" },
  { href: "/liquidity", label: "Liquidity" },
  { href: "/stake", label: "Stake" },
  { href: "/bridge", label: "Bridge" },
  { href: "/vault", label: "Vault" },
  { href: "/about", label: "About" },
] as const;

export function Header() {
  const path = usePathname();
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-ink/85 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-4 px-4 py-3">
        <Link href="/" className="flex items-center gap-2">
          <Image src="/logo.webp" alt="Ascend logo" width={36} height={36} className="rounded-lg" priority />
          <span className="font-display text-lg font-semibold brand-text">Ascend</span>
          <span className="rounded-md border border-warn/50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-warn">Testnet</span>
        </Link>
        <nav className="order-3 flex w-full gap-1 overflow-x-auto md:order-none md:w-auto">
          {NAV.map((n) => {
            const active = n.href === "/" ? path === "/" : path.startsWith(n.href);
            return (
              <Link
                key={n.href}
                href={n.href}
                className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-sm transition ${active ? "bg-panel-2 text-aqua" : "text-slate hover:text-sage"}`}
              >
                {n.label}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <NetworkSelector />
          <ConnectButton />
        </div>
      </div>
    </header>
  );
}
