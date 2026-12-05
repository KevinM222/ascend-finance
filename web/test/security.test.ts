import { describe, expect, it } from "vitest";
import nextConfig, { securityHeaders } from "../next.config";

describe("security headers", () => {
  const byKey = Object.fromEntries(securityHeaders.map((h) => [h.key, h.value]));

  it("blocks framing (clickjacking) and plugin/base-uri abuse", () => {
    expect(byKey["X-Frame-Options"]).toBe("DENY");
    expect(byKey["Content-Security-Policy"]).toContain("frame-ancestors 'none'");
    expect(byKey["Content-Security-Policy"]).toContain("object-src 'none'");
    expect(byKey["Content-Security-Policy"]).toContain("base-uri 'self'");
  });

  it("does not restrict script/connect sources (would break wallets and RPC) without nonces", () => {
    expect(byKey["Content-Security-Policy"]).not.toMatch(/script-src|connect-src|default-src/);
  });

  it("keeps wallet popups working: COOP is same-origin-allow-popups, never same-origin (Coinbase Smart Wallet needs window.opener)", () => {
    expect(byKey["Cross-Origin-Opener-Policy"]).toBe("same-origin-allow-popups");
    expect(securityHeaders.some((h) => h.key === "Cross-Origin-Embedder-Policy")).toBe(false);
  });

  it("sets nosniff, a strict referrer policy and disables unused sensors", () => {
    expect(byKey["X-Content-Type-Options"]).toBe("nosniff");
    expect(byKey["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
    expect(byKey["Permissions-Policy"]).toContain("camera=()");
  });

  it("is applied to every route", async () => {
    const rules = await nextConfig.headers!();
    expect(rules).toHaveLength(1);
    expect(rules[0].source).toBe("/:path*");
    expect(rules[0].headers).toEqual(securityHeaders);
  });
});

describe("no secrets in the client bundle surface", () => {
  it("only NEXT_PUBLIC_* vars are read by app code (static guard)", async () => {
    const { readFileSync, readdirSync, statSync } = await import("node:fs");
    const { join } = await import("node:path");
    const walk = (d: string): string[] =>
      readdirSync(d).flatMap((f) => {
        const p = join(d, f);
        return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(f) ? [p] : [];
      });
    const offenders: string[] = [];
    for (const dir of ["app", "components", "lib"]) {
      for (const f of walk(join(__dirname, "..", dir))) {
        const src = readFileSync(f, "utf8");
        for (const m of src.matchAll(/process\.env\.([A-Z0-9_]+)/g)) {
          if (!m[1].startsWith("NEXT_PUBLIC_")) offenders.push(`${f}: ${m[1]}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
