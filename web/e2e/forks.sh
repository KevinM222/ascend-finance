#!/usr/bin/env bash
# Starts anvil forks of Polygon Amoy (:8545) and Base Sepolia (:8546), deploys + links Ascend with
# the real deploy scripts (resumable mode), seeds demo state, and writes NEXT_PUBLIC_* env for the
# e2e build to e2e/.deployments/e2e.env. Fork-only: uses anvil's unlocked dev account #0, no key
# at all, and nothing is broadcast to a live network.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../.." && pwd)"
export PATH="$HOME/.foundry/bin:$PATH"
out="$here/.deployments"; logs="$here/.logs"
mkdir -p "$out" "$logs"; rm -f "$out"/*.json
# Fork upstreams must serve historical state (publicnode refuses archive reads after a few minutes).
AMOY_UP="${E2E_AMOY_UPSTREAM:-https://polygon-amoy.gateway.tenderly.co}"
BASE_UP="${E2E_BASE_UPSTREAM:-https://sepolia.base.org}"
# anvil dev account #0; anvil keeps it unlocked, so no key is needed (forge --unlocked).
DEV=0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266

for p in 8545 8546; do (fuser -k "$p/tcp" >/dev/null 2>&1 || true); done
anvil --fork-url "$AMOY_UP" --port 8545 --silent --gas-price 30000000000 >"$logs/anvil-amoy.log" 2>&1 & echo $! >"$logs/anvil-amoy.pid"
anvil --fork-url "$BASE_UP" --port 8546 --silent >"$logs/anvil-base.log" 2>&1 & echo $! >"$logs/anvil-base.pid"
for p in 8545 8546; do for _ in $(seq 60); do cast block-number --rpc-url "http://127.0.0.1:$p" >/dev/null 2>&1 && break; sleep 1; done; done

cd "$root/contracts"
export DEPLOYMENTS_DIR="../web/e2e/.deployments" WRITE_DEPLOYMENTS=true DEPLOY_RESUME=true
export POLYGON_AMOY_RPC_URL=http://127.0.0.1:8545 BASE_SEPOLIA_RPC_URL=http://127.0.0.1:8546
K=(--unlocked --sender "$DEV" --broadcast)
for u in 8545 8546; do forge script script/Deploy.s.sol:DeployAscend --rpc-url "http://127.0.0.1:$u" "${K[@]}" >"$logs/deploy-$u.log" 2>&1 || { tail -30 "$logs/deploy-$u.log"; exit 1; }; done
for u in 8545 8546; do forge script script/Deploy.s.sol:ConfigureRemote --rpc-url "http://127.0.0.1:$u" "${K[@]}" >"$logs/configure-$u.log" 2>&1 || { tail -30 "$logs/configure-$u.log"; exit 1; }; done
# Seed pools / stake on Amoy (home chain holds the ASC supply). Bigger WRAP so swaps have depth.
WRAP=50000000000000000000 LP_ASC=100000000000000000000000 STAKE=1000000000000000000000 \
  forge script script/Flows.s.sol:DemoFlows --rpc-url http://127.0.0.1:8545 "${K[@]}" >"$logs/flows-amoy.log" 2>&1 || { tail -30 "$logs/flows-amoy.log"; exit 1; }

node -e '
const fs=require("fs");const d=process.argv[1];
const m={80002:"POLYGON_AMOY",84532:"BASE_SEPOLIA"};const k={ASC:"ASC",Staking:"STAKING",DEX:"DEX",Vault:"VAULT",Messenger:"MESSENGER",TokenPool:"POOL"};
let s="NEXT_PUBLIC_POLYGON_AMOY_RPC_URL=http://127.0.0.1:8545\nNEXT_PUBLIC_BASE_SEPOLIA_RPC_URL=http://127.0.0.1:8546\n";
for(const id of [80002,84532]){const j=JSON.parse(fs.readFileSync(`${d}/${id}.json`));for(const [a,b] of Object.entries(k)) if(j[a]) s+=`NEXT_PUBLIC_${m[id]}_${b}=${j[a]}\n`;}
fs.writeFileSync(`${d}/e2e.env`,s);' "$out"
echo "forks ready; dev account $DEV; env -> $out/e2e.env"
