/** Site-wide notice about the 2024/25 ASC token on Polygon mainnet (DECISIONS D-21, docs/MIGRATION.md). */
export const LEGACY_ASC = "0x4456b0f017f6bf9b0aa7a0ac3d3f224902a1937a";

export function LegacyNotice() {
  return (
    <details role="note" className="group border-b border-warn/40 bg-warn/10 px-4 py-1.5 text-center text-xs text-warn">
      <summary className="cursor-pointer list-none">
        <strong>Legacy token notice:</strong> the older Polygon mainnet ASC is not this app&apos;s token; this app runs on testnets only.{" "}
        <span className="underline group-open:hidden">Details</span>
      </summary>
      <p className="mx-auto mt-1 max-w-3xl">
        The earlier ASC token on Polygon mainnet (
        <a className="underline" href={`https://polygonscan.com/token/${LEGACY_ASC}`} target="_blank" rel="noreferrer">
          {LEGACY_ASC.slice(0, 6)}…{LEGACY_ASC.slice(-4)}
        </a>
        ) is <strong>not</strong> the token used by this app. This v2 app runs on testnets only and its testnet ASC has no market value. Any future mainnet
        migration would be announced separately, be opt-in, and be based on a published snapshot — never send tokens to anyone claiming to &ldquo;migrate&rdquo;
        them for you.
      </p>
    </details>
  );
}
