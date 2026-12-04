#!/usr/bin/env bash
# Rebuild the e2e app against e2e/.deployments/e2e.env and (re)start it on :3100.
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; . e2e/.deployments/e2e.env; set +a
export NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID="" NEXT_DIST_DIR=.next-e2e
fuser -k 3100/tcp >/dev/null 2>&1 || true
cp tsconfig.json e2e/.logs/tsconfig.bak  # next build rewrites tsconfig for the custom distDir; keep ours
npx next build >e2e/.logs/build.log 2>&1 || { cp e2e/.logs/tsconfig.bak tsconfig.json; tail -30 e2e/.logs/build.log; exit 1; }
cp e2e/.logs/tsconfig.bak tsconfig.json
nohup npx next start -p 3100 >e2e/.logs/server.log 2>&1 &
for _ in $(seq 30); do curl -sf -o /dev/null http://127.0.0.1:3100/ && exit 0; sleep 1; done; echo "server did not start"; exit 1
