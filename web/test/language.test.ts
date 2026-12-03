import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

/** Guards the "utility-only" language rule across all UI source. */
const BANNED = [/\bAPY\b/i, /\bAPR\b/i, /guaranteed/i, /passive income/i, /revenue[- ]share/i, /\bprofit/i, /\bearn (up to|yield)/i, /\bdividend/i, /moon/i, /guarantee/i, /risk[- ]free/i, /high[- ]yield/i, /\bfixed (rate|return)/i, /\breturns? on (your )?investment/i];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.(tsx?|md)$/.test(f) ? [p] : [];
  });
}

describe("utility-only language", () => {
  const root = join(__dirname, "..");
  const sources = [...files(join(root, "app")), ...files(join(root, "components"))];
  it.each(sources)("%s has no investment / yield-promise wording", (f) => {
    const text = readFileSync(f, "utf8");
    for (const re of BANNED) expect(text, `${re} in ${f}`).not.toMatch(re);
  });
});
