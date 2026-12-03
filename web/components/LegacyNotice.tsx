/** Site-wide notice about the 2024/25 ASC token on Polygon mainnet (DECISIONS D-21, docs/MIGRATION.md). */
export const LEGACY_ASC = "0x4456b0f017f6bf9b0aa7a0ac3d3f224902a1937a";

export function LegacyNotice() {
  return (
    <div role="note" className="border-b border-warn/40 bg-warn/10 px-4 py-2 text-center text-xs text-warn">
      <strong>Legacy token notice:</strong> the earlier ASC token on Polygon mainnet (
      <a className="underline" href={`https://polygonscan.com/token/${LEGACY_ASC}`} target="_blank" rel="noreferrer">
        {LEGACY_ASC.slice(0, 6)}…{LEGACY_ASC.slice(-4)}
      </a>
      ) is <strong>not</strong> the token used by this app and is not connected to it. This v2 app runs on testnets only and its testnet ASC has no market value. Any future
      mainnet migration would be announced separately, be opt-in, and be based on a published snapshot — never send tokens to anyone claiming to &ldquo;migrate&rdquo; them for you.
    </div>
  );
}
