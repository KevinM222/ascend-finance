#!/usr/bin/env bash
# Re-creates contracts/lib (gitignored). Pinned versions.
set -euo pipefail
cd "$(dirname "$0")"
forge install foundry-rs/forge-std OpenZeppelin/openzeppelin-contracts@v5.1.0 smartcontractkit/chainlink-local@v0.2.5 --no-git
