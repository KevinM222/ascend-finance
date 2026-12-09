"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { ConnectButton, NetworkSelector } from "./Wallet";

export const NAV = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/portfolio", label: "Portfolio" },
  { href: "/swap", label: "Swap" },
  { href: "/liquidity", label: "Liquidity" },
  { href: "/stake", label: "Stake" },
  { href: "/bridge", label: "Bridge" },
  { href: "/vault", label: "Vault" },
  { href: "/networks", label: "Networks" },
  { href: "/about", label: "About" },
] as const;

function isActive(path: string, href: string) {
  return path.startsWith(href);
}

export function Header() {
  const path = usePathname();
  // The mobile menu is "open for" a path, so it closes by itself after navigating (no effect needed).
  const [openFor, setOpenFor] = useState<string | null>(null);
  const open = openFor === path;
  const current = NAV.find((n) => isActive(path, n.href))?.label;

  return (
    <header className="glass-bar sticky top-0 z-30" onKeyDown={(e) => e.key === "Escape" && setOpenFor(null)}>
      <div className="mx-auto flex max-w-6xl items-center gap-x-2 px-3 py-2.5 sm:gap-x-3 sm:px-4 sm:py-3 lg:gap-x-4">
        <Link href="/" className="group flex min-h-11 shrink-0 items-center gap-2 sm:gap-2.5" aria-label="Ascend home">
          <Image src="/logo-mark.webp" alt="" width={40} height={40} className="logo-glow h-9 w-9 transition-transform group-hover:scale-105 sm:h-10 sm:w-10" priority />
          <span className="font-display text-xl font-semibold tracking-tight brand-text">Ascend</span>
          <span className="rounded-md border border-warn/50 bg-warn/10 px-1 py-0.5 text-[9px] sm:px-1.5 sm:text-[10px] font-semibold uppercase tracking-wide text-warn">Testnet</span>
        </Link>

        <nav aria-label="Main" className="hidden items-center gap-0.5 lg:flex">
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              aria-current={isActive(path, n.href) ? "page" : undefined}
              className={`whitespace-nowrap rounded-lg px-1.5 py-2 text-sm font-medium transition xl:px-2 ${isActive(path, n.href) ? "bg-cyan/15 text-aqua shadow-[inset_0_0_0_1px_rgba(52,218,219,0.35)]" : "text-slate hover:bg-white/5 hover:text-sage"}`}
            >
              {n.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <div className="hidden xl:block">
            <NetworkSelector className="w-40" />
          </div>
          <ConnectButton />
          <button
            type="button"
            aria-expanded={open}
            aria-controls="mobile-menu"
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setOpenFor(open ? null : path)}
            className="flex h-11 min-w-11 items-center justify-center gap-2 rounded-xl border border-line bg-white/[0.04] px-3 text-sm font-medium text-sage transition hover:border-cyan hover:text-aqua lg:hidden"
          >
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              {open ? <path d="M4 4l10 10M14 4L4 14" /> : <path d="M3 5h12M3 9h12M3 13h12" />}
            </svg>
            <span className="hidden min-[420px]:inline">{open ? "Close" : (current ?? "Menu")}</span>
          </button>
        </div>
      </div>

      {/* Mobile: always show which testnet you're looking at (the full selector lives in the desktop bar). */}
      {!open && path !== "/" && (
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 pb-2 xl:hidden" data-testid="mobile-network">
          <span className="text-[11px] uppercase tracking-wide text-slate">Viewing</span>
          <NetworkSelector label="Viewing network" className="min-h-11 py-1.5 text-xs" />
        </div>
      )}
      {open && (
        <div id="mobile-menu" className="mx-auto max-w-6xl px-4 pb-4 lg:hidden">
          <nav aria-label="Mobile" className="glass grid grid-cols-2 gap-2 rounded-2xl p-3">
            <Link href="/" className="col-span-2 min-h-11 rounded-xl px-3 py-3 text-sm font-medium text-sage hover:bg-white/5">
              Home
            </Link>
            {NAV.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                aria-current={isActive(path, n.href) ? "page" : undefined}
                className={`min-h-11 rounded-xl px-3 py-3 text-sm font-medium transition ${isActive(path, n.href) ? "bg-cyan/15 text-aqua shadow-[inset_0_0_0_1px_rgba(52,218,219,0.35)]" : "text-sage hover:bg-white/5"}`}
              >
                {n.label}
              </Link>
            ))}
            <div className="col-span-2 mt-1 flex items-center justify-between gap-3 border-t border-white/10 pt-3">
              <span className="text-xs text-slate">Network</span>
              <NetworkSelector />
            </div>
          </nav>
        </div>
      )}
      <div className="nav-glow-line" aria-hidden="true" />
    </header>
  );
}
