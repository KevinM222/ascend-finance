#!/usr/bin/env bash
# Re-creates contracts/lib (gitignored). Pinned versions.
set -euo pipefail
cd "$(dirname "$0")"
forge install foundry-rs/forge-std OpenZeppelin/openzeppelin-contracts@v5.1.0 smartcontractkit/chainlink-local@v0.2.5 --no-git
rm -rf lib/contracts-ccip-v2 && mkdir -p lib/contracts-ccip-v2
tmp=$(mktemp -d)
(cd "$tmp" && npm pack @chainlink/contracts-ccip@2.0.0 --quiet && tar -xzf chainlink-contracts-ccip-2.0.0.tgz -C "$(pwd)/lib/contracts-ccip-v2" --strip-components=1)
rm -rf "$tmp"
