"use client";

import { useSyncExternalStore } from "react";

/** Site-wide notice about the 2024/25 ASC token on Polygon mainnet (DECISIONS D-21, docs/MIGRATION.md). */
export const LEGACY_ASC = "0x4456b0f017f6bf9b0aa7a0ac3d3f224902a1937a";

const KEY = "ascend:legacy-notice-dismissed";
const EVENT = "ascend:legacy-notice";

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
}
const dismissed = () => {
  try {
    return window.sessionStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
};
function setDismissed(v: boolean) {
  try {
    if (v) window.sessionStorage.setItem(KEY, "1");
    else window.sessionStorage.removeItem(KEY);
  } catch {
    /* storage unavailable: the notice just stays visible */
  }
  window.dispatchEvent(new Event(EVENT));
}

/**
 * One slim line with the key message; "Details" expands the full wording. Dismissible for the browser session
 * (the footer link brings it back, so the full text is always reachable).
 */
export function LegacyNotice() {
  const hidden = useSyncExternalStore(subscribe, dismissed, () => false);
  if (hidden) return null;
  return (
    <div role="note" className="border-b border-warn/30 bg-[#2a2210]/85 px-3 py-1.5 text-xs leading-snug text-warn backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-start gap-2">
        <details className="min-w-0 flex-1 [&>summary]:list-none [&>summary::-webkit-details-marker]:hidden">
          <summary className="flex min-h-11 cursor-pointer items-center truncate sm:min-h-0 sm:justify-center sm:text-center"><span className="min-w-0 truncate">
            <strong>Legacy token notice:</strong> the earlier ASC token on Polygon mainnet is <strong>not</strong> the token used by this app.{" "}
            <span className="whitespace-nowrap underline">Details</span>
          </span></summary>
          <p className="mx-auto mt-2 max-w-4xl pb-1 text-left sm:text-center">
            The earlier ASC token on Polygon mainnet (
            <a className="underline" href={`https://polygonscan.com/token/${LEGACY_ASC}`} target="_blank" rel="noreferrer">
              {LEGACY_ASC.slice(0, 6)}…{LEGACY_ASC.slice(-4)}
            </a>
            ) is <strong>not</strong> the token used by this app and is not connected to it. This v2 app runs on testnets only and its testnet ASC has no market value. Any future
            mainnet migration would be announced separately, be opt-in, and be based on a published snapshot — never send tokens to anyone claiming to &ldquo;migrate&rdquo; them for you.
          </p>
        </details>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Dismiss legacy token notice"
          className="-my-1.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-warn transition hover:bg-warn/15 sm:-my-0.5 sm:h-7 sm:w-7"
        >
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
            <path d="M3 3l8 8M11 3l-8 8" />
          </svg>
        </button>
      </div>
    </div>
  );
}

/** Footer link that brings a dismissed notice back. */
export function LegacyNoticeLink() {
  const hidden = useSyncExternalStore(subscribe, dismissed, () => false);
  if (!hidden) return null;
  return (
    <button type="button" onClick={() => setDismissed(false)} className="mt-2 block text-left underline hover:text-sage">
      Show the legacy ASC token notice again
    </button>
  );
}
