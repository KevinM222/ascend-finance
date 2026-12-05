import type { NextConfig } from "next";

/**
 * Baseline hardening headers for a wallet-connected dapp. The CSP here is deliberately limited to
 * directives that cannot break wallets/RPC/WalletConnect (clickjacking, base-uri, plugins, forms);
 * a full script-src/connect-src policy needs nonces and is tracked in docs/SECURITY-REVIEW.md.
 * HSTS is already sent by Vercel.
 */
export const securityHeaders = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  // e2e builds use a separate output dir so they never clobber the normal build.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    // Optional x402 payment modules referenced by @coinbase/cdp-sdk; not used by Ascend.
    resolveAlias: Object.fromEntries(
      ["@x402/core/client", "@x402/evm", "@x402/evm/exact/client", "@x402/evm/upto/client", "@x402/svm/exact/client"].map((m) => [m, "./lib/stubs/empty-module.js"]),
    ),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
