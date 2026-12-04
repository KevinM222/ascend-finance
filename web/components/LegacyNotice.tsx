"use client";

import { useEffect, useRef } from "react";

/** Site-wide notice about the 2024/25 ASC token on Polygon mainnet (DECISIONS D-21, docs/MIGRATION.md). */
export const LEGACY_ASC = "0x4456b0f017f6bf9b0aa7a0ac3d3f224902a1937a";

/**
 * Always visible in full on desktop; on phones it starts collapsed to its first line (tap to read the rest) so it
 * doesn't push the app below the fold. Text is unchanged.
 */
export function LegacyNotice() {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (ref.current && window.matchMedia?.("(max-width: 639px)")?.matches) ref.current.open = false;
  }, []);
  return (
    <div role="note" className="border-b border-warn/30 bg-[#2a2210]/80 px-4 py-2 text-center text-[11px] leading-snug text-warn backdrop-blur sm:text-xs">
      <details ref={ref} open className="mx-auto max-w-6xl [&>summary]:list-none [&>summary::-webkit-details-marker]:hidden">
        <summary className="cursor-pointer sm:hidden">
          <strong>Legacy token notice:</strong> the earlier ASC token on Polygon mainnet is <strong>not</strong> the token used by this app.{" "}
          <span className="underline sm:hidden">Details</span>
        </summary>
        <p className="mt-1 sm:mt-0">
          The earlier ASC token on Polygon mainnet (
          <a className="underline" href={`https://polygonscan.com/token/${LEGACY_ASC}`} target="_blank" rel="noreferrer">
            {LEGACY_ASC.slice(0, 6)}…{LEGACY_ASC.slice(-4)}
          </a>
          ) is <strong>not</strong> the token used by this app and is not connected to it. This v2 app runs on testnets only and its testnet ASC has no market value. Any future
          mainnet migration would be announced separately, be opt-in, and be based on a published snapshot — never send tokens to anyone claiming to &ldquo;migrate&rdquo; them for you.
        </p>
      </details>
    </div>
  );
}
