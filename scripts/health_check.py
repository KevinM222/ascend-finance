#!/usr/bin/env python3
"""Ascend testnet health check (read-only; no keys, no transactions).

  scripts/health-check [--chains base,amoy,...] [--site https://ascendfinance.technology] [--json]

Per chain: RPC reachable + fresh blocks, contract code at every deployed address, CCIP token-pool lanes vs the expected
mesh, pools with liquidity, Chainlink feed freshness for guarded tokens, pool-vs-oracle drift per guarded pool (WARN > --drift-warn-bps, FAIL > 300 bps), deployer gas left for the
keeper. Plus the live site and its /api/ccip proxy. Exit 0 = all OK, 1 = a FAIL (WARNs don't fail the run).
Logs JSON lines to /workspace/ascend-finance-logs/health.log. RPC URLs and keys are never printed.
"""
import argparse, json, sys, time, urllib.request
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import ascend_pools as P  # noqa: E402

EXPECTED_LANES = {  # mirrors contracts/script/NetworkConfig.sol lanes()
    "base": ["amoy", "sepolia", "arbitrum", "op", "robinhood", "unichain", "ink"],
    "amoy": ["base", "sepolia", "arbitrum", "op", "robinhood"],
    "sepolia": ["base", "amoy", "arbitrum", "op", "linea", "robinhood", "unichain", "ink"],
    "arbitrum": ["base", "amoy", "sepolia", "op", "robinhood", "unichain", "ink"],
    "op": ["base", "amoy", "sepolia", "arbitrum", "linea", "unichain"],
    "linea": ["sepolia", "op"],
    "robinhood": ["base", "amoy", "sepolia", "arbitrum"],
    "unichain": ["base", "sepolia", "arbitrum", "op"],
    "ink": ["base", "sepolia", "arbitrum"],
}
CODE_KEYS = ["ASC", "DEX", "TokenPool", "Staking", "Vault", "Messenger", "Governor", "Timelock"]
results = []
DRIFT_FAIL_BPS = 300  # AscendDEX maxOracleDeviationBps: beyond this, swaps away from the oracle revert


def rec(level, chain, check, msg, **kw):
    r = {"ts": datetime.now(timezone.utc).isoformat(timespec="seconds"), "level": level, "chain": chain, "check": check, "msg": msg, **kw}
    results.append(r)


def check_chain(name, drift_warn_bps):
    rpc = P.rpc_for(name)
    d = P.deployment(name)
    try:
        ts = int(P.cast("block", "latest", "-f", "timestamp", rpc=rpc, timeout=30))
        num = int(P.cast("block-number", rpc=rpc, timeout=30))
    except Exception as e:
        rec("FAIL", name, "rpc", f"RPC unreachable: {P.redact(e)}"); return
    age = time.time() - ts
    rec("OK" if age < 600 else "WARN", name, "rpc", f"block {num}, {age:.0f}s old")
    for k in CODE_KEYS:
        a = d.get(k)
        if not a or a == P.ZERO:
            continue
        code = P.cast("code", a, rpc=rpc, timeout=30)
        rec("OK" if len(code) > 4 else "FAIL", name, "code", f"{k} {'has code' if len(code) > 4 else 'HAS NO CODE'}", address=a)
    # lanes
    try:
        pver = P.cast("call", d["TokenPool"], "typeAndVersion()(string)", rpc=rpc).strip('"')
        rec("OK" if "2.0.0" in pver else "WARN", name, "pool-ver", pver)
        sels = P.cast("call", d["TokenPool"], "getSupportedChains()(uint64[])", rpc=rpc)
        got = {s.strip().split()[0] for s in sels.strip().strip("[]").split(",") if s.strip()}
        want = {str(P.deployment(o)["chainSelector"]) for o in EXPECTED_LANES[name]}
        missing = sorted(o for o in EXPECTED_LANES[name] if str(P.deployment(o)["chainSelector"]) not in got)
        extra = len(got - want)
        lvl = "OK" if not missing else "FAIL"
        rec(lvl, name, "lanes", f"{len(want) - len(missing)}/{len(want)} expected lanes on the ASC pool" + (f"; missing {','.join(missing)}" if missing else "") + (f"; {extra} extra" if extra else ""))
    except Exception as e:
        rec("FAIL", name, "lanes", P.redact(e))
    # pools
    toks = [(k, d[k]) for k in ["ASC", "USDC", "WrappedNative", "VaultAsset"] if d.get(k) and d[k] != P.ZERO]
    seen, live = set(), []
    for i in range(len(toks)):
        for j in range(i + 1, len(toks)):
            (ka, a), (kb, b) = toks[i], toks[j]
            key = tuple(sorted([a.lower(), b.lower()]))
            if a.lower() == b.lower() or key in seen:
                continue
            seen.add(key)
            ra, rb = P.pool_state(d["DEX"], a, b, rpc)
            if ra and rb:
                live.append(f"{ka}/{kb}")
    asc_pool = any(p.startswith("ASC/") for p in live)
    rec("OK" if asc_pool else "WARN", name, "pools", f"{len(live)} pool(s) with liquidity: {', '.join(live) or 'none'}")
    # feeds + drift (reuse the keeper's dry-run logic, quietly)
    for k in ["USDC", "WrappedNative"]:
        a = d.get(k)
        if not a or a == P.ZERO:
            continue
        f = P.call(d["DEX"], "priceFeeds(address)(address)", [a], rpc)[0]
        if f == P.ZERO:
            continue
        try:
            _, ts = P.oracle_price(f, rpc)
            h = (time.time() - ts) / 3600
            rec("OK" if h < 26 else "WARN", name, "feed", f"{k} feed updated {h:.1f} h ago")
        except Exception as e:
            rec("FAIL", name, "feed", f"{k} feed read failed: {P.redact(e)}")
    # pool-vs-oracle drift for every guarded pool (both tokens have a Chainlink-backed feed), same math as the keeper
    try:
        dex = d["DEX"]
        feeds = {}
        toks = []
        for k in P.TOKEN_KEYS:
            a = d.get(k)
            if a and a != P.ZERO and a.lower() not in [t.lower() for t in toks]:
                toks.append(a)
        for t in toks:
            f = P.call(dex, "priceFeeds(address)(address)", [t], rpc)[0]
            if f != P.ZERO:
                feeds[t] = f
        ft = list(feeds)
        guarded = 0
        for i in range(len(ft)):
            for j in range(i + 1, len(ft)):
                a, b = ft[i], ft[j]
                ra, rb = P.pool_state(dex, a, b, rpc)
                if ra == 0 or rb == 0:
                    continue
                sa = P.call(a, "symbol()(string)", [], rpc)[0].strip('"'); sb = P.call(b, "symbol()(string)", [], rpc)[0].strip('"')
                da, db = P.u(a, "decimals()(uint8)", [], rpc), P.u(b, "decimals()(uint8)", [], rpc)
                pa, _ = P.oracle_price(feeds[a], rpc); pb, _ = P.oracle_price(feeds[b], rpc)
                if pb == 0:
                    rec("FAIL", name, "drift", f"{sa}/{sb}: oracle price is 0"); continue
                guarded += 1
                drift = ((rb / 10**db) / (ra / 10**da) / (pa / pb) - 1) * 10000
                ad = abs(drift)
                lvl = "FAIL" if ad > DRIFT_FAIL_BPS else "WARN" if ad > drift_warn_bps else "OK"
                rec(lvl, name, "drift", f"{sa}/{sb}: pool vs oracle {drift:+.0f} bps (warn > {drift_warn_bps:g}, fail > {DRIFT_FAIL_BPS})"
                    + ("; beyond the 3% guard: run scripts/rebalance-pools" if lvl == "FAIL" else ""))
        if guarded == 0:
            rec("OK", name, "drift", "no guarded pools (ASC pairs are unguarded by design)")
    except Exception as e:
        rec("FAIL", name, "drift", f"drift check failed: {P.redact(e)}")
    # keeper gas
    bal = P.balance_native(rpc) / 1e18
    reserve = P.CHAINS[name][4]
    rec("OK" if bal > 2 * reserve else "WARN", name, "gas", f"deployer {bal:.4f} {P.CHAINS[name][5]} (keeper reserve {reserve})")


def check_site(site):
    for path, want in [("/", 200), ("/networks", 200), ("/portfolio", 200), ("/api/ccip?q=0x7fabc3b71c242666b8a4bfe552769b83eb663d12d8a6e48de1ac50eafee9fbdb", 200)]:
        t0 = time.time()
        try:
            req = urllib.request.Request(site + path, headers={"user-agent": "ascend-health-check"})
            with urllib.request.urlopen(req, timeout=20) as r:
                code = r.status
        except urllib.error.HTTPError as e:
            code = e.code
        except Exception as e:
            rec("FAIL", "site", "http", f"{path}: {str(e)[:120]}"); continue
        ms = (time.time() - t0) * 1000
        rec("OK" if code == want else "FAIL", "site", "http", f"{path} -> {code} in {ms:.0f} ms")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--chains", default="all")
    ap.add_argument("--site", default="https://ascendfinance.technology")
    ap.add_argument("--json", action="store_true")
    ap.add_argument("--drift-warn-bps", type=float, default=150,
                    help="WARN when a guarded pool drifts more than this many bps from the oracle (default 150, the keeper threshold); FAIL above 300")
    a = ap.parse_args()
    names = list(P.CHAINS) if a.chains == "all" else a.chains.split(",")
    for n in names:
        try:
            check_chain(n, a.drift_warn_bps)
        except Exception as e:
            rec("FAIL", n, "chain", P.redact(e))
    if a.site:
        check_site(a.site.rstrip("/"))
    P.LOGDIR.mkdir(parents=True, exist_ok=True)
    with open(P.LOGDIR / "health.log", "a") as f:
        for r in results:
            f.write(json.dumps(r) + "\n")
    fails = sum(r["level"] == "FAIL" for r in results); warns = sum(r["level"] == "WARN" for r in results)
    if a.json:
        print(json.dumps({"fails": fails, "warns": warns, "results": results}, indent=1))
    else:
        for r in results:
            print(f"[{r['level']:4}] {r['chain']:9} {r['check']:6} {r['msg']}")
        print(f"\n{len(results)} checks: {fails} FAIL, {warns} WARN")
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
