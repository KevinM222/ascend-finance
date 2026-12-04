#!/usr/bin/env bash
# Full testnet bring-up with a funding gate. Testnets only (84532 / 80002).
# Usage: KEYSTORE=/path PASSWORD_FILE=/path [PAY_IN_LINK=true] scripts/deploy-testnets.sh
# Nothing is broadcast unless BOTH chains pass the preflight. Re-runnable: deploy and configure
# steps skip whatever is already on-chain (DEPLOY_RESUME), so a failed run can just be repeated.
set -euo pipefail
cd "$(dirname "$0")/../contracts"
: "${KEYSTORE:?set KEYSTORE}"; : "${PASSWORD_FILE:?set PASSWORD_FILE}"
export BASE_SEPOLIA_RPC_URL="${BASE_SEPOLIA_RPC_URL:-https://sepolia.base.org}"
export POLYGON_AMOY_RPC_URL="${POLYGON_AMOY_RPC_URL:-https://polygon-amoy-bor-rpc.publicnode.com}"
K=(--keystore "$KEYSTORE" --password-file "$PASSWORD_FILE")
SENDER=$(cast wallet address "${K[@]}")
export DEPLOYER="$SENDER" PREFLIGHT_STRICT=true

for n in polygon_amoy base_sepolia; do
  echo "== preflight $n"; forge script script/Preflight.s.sol --rpc-url "$n" | sed -n '/== Preflight/,$p'
done

export WRITE_DEPLOYMENTS=true DEPLOY_RESUME=true
for n in polygon_amoy base_sepolia; do
  forge script script/Deploy.s.sol:DeployAscend --rpc-url "$n" "${K[@]}" --broadcast --slow
done
for n in polygon_amoy base_sepolia; do
  forge script script/Deploy.s.sol:ConfigureRemote --rpc-url "$n" "${K[@]}" --broadcast --slow
done
echo "Deployed + linked. Next: DemoFlows / BridgeASC (see README), then: cd ../web && npm run sync:deployments"
