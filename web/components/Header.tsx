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
    <header className="glass-bar sticky top-0 z-30">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 sm:py-3">
        <Link href="/" className="group flex items-center gap-2.5">
          <Image src="/logo-mark.webp" alt="Ascend logo" width={40} height={40} className="logo-glow transition-transform group-hover:scale-105" priority />
          <span className="font-display text-xl font-semibold tracking-tight brand-text">Ascend</span>
          <span className="rounded-md border border-warn/50 bg-warn/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-warn">Testnet</span>
        </Link>
        <nav aria-label="Main" className="nav-fade no-scrollbar order-3 -mx-4 flex w-[calc(100%+2rem)] gap-1 overflow-x-auto px-4 md:order-none md:mx-0 md:w-auto md:px-0">
          {NAV.map((n) => {
            const active = n.href === "/" ? path === "/" : path.startsWith(n.href);
            return (
              <Link
                key={n.href}
                href={n.href}
                className={`whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition ${active ? "bg-cyan/15 text-aqua shadow-[inset_0_0_0_1px_rgba(52,218,219,0.35)]" : "text-slate hover:bg-white/5 hover:text-sage"}`}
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
      <div className="nav-glow-line" aria-hidden="true" />
    </header>
  );
}
