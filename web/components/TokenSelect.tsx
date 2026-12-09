"use client";

import type { TokenInfo } from "@/lib/tokens";

export function TokenSelect({ tokens, value, onChange, label }: { tokens: TokenInfo[]; value: number; onChange: (i: number) => void; label: string }) {
  return (
    <select
      aria-label={label}
      className="min-h-11 rounded-xl border border-line bg-black/35 px-3 py-2.5 text-sm text-sage outline-none focus:border-cyan"
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
    >
      {tokens.map((t, i) => (
        <option key={t.address} value={i}>
          {t.symbol}
        </option>
      ))}
    </select>
  );
}
