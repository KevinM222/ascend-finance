#!/usr/bin/env python3
"""Ascend DEX pool tools (testnets only): oracle-drift rebalancer + ASC pool seeder.

  rebalance [--chains base,amoy,...] [--threshold-bps 150] [--dry-run]
  seed --chain <name> --asc 100 [--asc-usd 0.05]        ASC/WETH pool at a reference ASC price in USD
  deepen --chain <name> --asc 50                         add to an existing ASC pool at its current ratio
  seed-usdc --chain <name> --usdc 5                      USDC/WETH pool at the Chainlink price (chains with feeds + USDC)

The rebalancer reads, on every chain, each pool whose two tokens both have a Chainlink-backed price feed in the
AscendDEX, compares the pool price with the oracle price and, when the drift is above the threshold, swaps from the
deployer wallet in the oracle-ward direction (those swaps are always allowed by the 3% guard) until the pool is back at
the oracle price. It never touches liquidity, never calls any owner function, and only needs `cast` (Foundry).

Secrets: keystore + password FILE paths come from env (default /home/box/ascend-secrets/...). Nothing secret is printed or
logged; RPC URLs are never logged. RPCs: <CHAIN>_RPC_URL env, else Alchemy via ALCHEMY_API_KEY, else a public RPC.
"""
import argparse, fcntl, json, math, os, subprocess, sys, time
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LOGDIR = Path(os.environ.get("ASCEND_LOG_DIR", "/workspace/ascend-finance-logs"))
KS = os.environ.get("ASCEND_KEYSTORE", "/home/box/ascend-secrets/ascend-testnet")
PW = os.environ.get("ASCEND_KEYSTORE_PASSWORD_FILE", "/home/box/ascend-secrets/keystore-password")
ME = os.environ.get("ASCEND_DEPLOYER", "0xd034068854612f7e98ea839df62B73ef5D464998")
MAXU = (1 << 256) - 1

# name: (chainId, rpc env var, alchemy slug, public rpc, gas reserve in native units, native symbol)
CHAINS = {
    "base":     (84532,    "BASE_SEPOLIA_RPC_URL",     "base-sepolia",     "https://sepolia.base.org", 0.004, "ETH"),
    "amoy":     (80002,    "POLYGON_AMOY_RPC_URL",     "polygon-amoy",     "https://rpc-amoy.polygon.technology", 0.15, "POL"),
    "sepolia":  (11155111, "SEPOLIA_RPC_URL",          "eth-sepolia",      "https://ethereum-sepolia-rpc.publicnode.com", 0.03, "ETH"),
    "arbitrum": (421614,   "ARBITRUM_SEPOLIA_RPC_URL", "arb-sepolia",      "https://sepolia-rollup.arbitrum.io/rpc", 0.005, "ETH"),
    "op":       (11155420, "OP_SEPOLIA_RPC_URL",       "opt-sepolia",      "https://sepolia.optimism.io", 0.005, "ETH"),
    "linea":    (59141,    "LINEA_SEPOLIA_RPC_URL",    "linea-sepolia",    "https://rpc.sepolia.linea.build", 0.005, "ETH"),
    "robinhood":(46630,    "ROBINHOOD_TESTNET_RPC_URL","robinhood-testnet","https://rpc.testnet.chain.robinhood.com", 0.005, "ETH"),
    "unichain": (1301,     "UNICHAIN_SEPOLIA_RPC_URL", "unichain-sepolia", "https://sepolia.unichain.org", 0.005, "ETH"),
    "ink":      (763373,   "INK_SEPOLIA_RPC_URL",      "ink-sepolia",      "https://rpc-gel-sepolia.inkonchain.com", 0.005, "ETH"),
}
TOKEN_KEYS = ["ASC", "USDC", "WrappedNative", "VaultAsset", "LendingAToken"]
ZERO = "0x" + "0" * 40


def now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


class Log:
    def __init__(self):
        LOGDIR.mkdir(parents=True, exist_ok=True)
        self.f = open(LOGDIR / "rebalance.log", "a")

    def __call__(self, level, chain, msg, **kw):
        rec = {"ts": now(), "level": level, "chain": chain, "msg": msg, **kw}
        line = json.dumps(rec, default=str)
        self.f.write(line + "\n"); self.f.flush()
        print(f"[{level}] {chain}: {msg}" + ("  " + " ".join(f"{k}={v}" for k, v in kw.items()) if kw else ""), flush=True)


log = None


def rpc_for(name):
    _, env, slug, public, *_ = CHAINS[name]
    if os.environ.get(env):
        return os.environ[env]
    key = os.environ.get("ALCHEMY_API_KEY")
    if key and slug != "robinhood-testnet":  # Alchemy has no Robinhood endpoint: use the public RPC
        return f"https://{slug}.g.alchemy.com/v2/{key}"
    return public


def redact(s):
    return "\n".join(l for l in str(s).splitlines() if "alchemy" not in l.lower() and "http" not in l.lower())[:300]


TRANSIENT = ("chain id from fork endpoint", "timed out", "connection", "429", "503", "502", "error sending request")


def cast(*args, rpc, check=True, timeout=120):
    # Reads retry twice on flaky public RPCs; `send` never retries here (a retry could double-send).
    for attempt in range(1 if args and args[0] == "send" else 3):
        r = subprocess.run(["cast", *args, "--rpc-url", rpc], capture_output=True, text=True, timeout=timeout)
        if r.returncode == 0 or not any(t in (r.stderr or "").lower() for t in TRANSIENT):
            break
        time.sleep(2 + 3 * attempt)
    if r.returncode != 0 and check:
        raise RuntimeError(redact(r.stderr or r.stdout))
    return r.stdout.strip()


def call(addr, sig, args, rpc):
    out = cast("call", addr, sig, *map(str, args), rpc=rpc)
    return [t.split()[0] for t in out.splitlines() if t.strip()]


def u(addr, sig, args, rpc):
    return int(call(addr, sig, args, rpc)[0])


def deployment(name):
    return json.loads((ROOT / "deployments" / f"{CHAINS[name][0]}.json").read_text())


def gas_flags(name, rpc):
    if name == "amoy":  # Amoy rejects <25 gwei priority; maxFee = 2*base + tip
        base = int(cast("block", "latest", "-f", "baseFeePerGas", rpc=rpc))
        tip = 30_000_000_000
        return ["--priority-gas-price", str(tip), "--gas-price", str(2 * base + tip)]
    return []


def send(name, rpc, to, sig, args, value=None):
    cmd = ["send", to, sig, *map(str, args), "--keystore", KS, "--password-file", PW, "--json", "--timeout", "180",
           *gas_flags(name, rpc)]
    if value is not None:
        cmd += ["--value", str(value)]
    out = cast(*cmd, rpc=rpc, timeout=240)
    j = json.loads(out)
    if str(j.get("status")) not in ("0x1", "1", "success"):
        raise RuntimeError(f"tx failed {j.get('transactionHash')}")
    return j["transactionHash"]


def ensure_allowance(name, rpc, token, spender, need):
    if u(token, "allowance(address,address)(uint256)", [ME, spender], rpc) >= need:
        return
    send(name, rpc, token, "approve(address,uint256)", [spender, need])


def pool_state(dex, a, b, rpc):
    ra, rb = (int(x) for x in call(dex, "getReserves(address,address)(uint256,uint256)", [a, b], rpc))
    return ra, rb


def oracle_price(feed, rpc):
    out = call(feed, "getPrice()(uint256,uint256)", [], rpc)
    return int(out[0]), int(out[1])


def balance_native(rpc):
    return int(cast("balance", ME, rpc=rpc))


def swap_amount(ra, rb, dec_a, dec_b, o_ab, fee_pips):
    """o_ab = oracle price of A in B (whole tokens). Returns (token_in 'A'|'B', gross amount in)."""
    pa = (rb / 10**dec_b) / (ra / 10**dec_a)  # B per A in pool
    t = o_ab * 10**dec_b / 10**dec_a  # target raw rB/rA
    k = ra * rb
    if pa > o_ab:  # pool overvalues A -> sell A in
        ra2 = math.isqrt(int(k / t))
        eff = ra2 - ra; side = "A"
    else:
        rb2 = math.isqrt(int(k * t))
        eff = rb2 - rb; side = "B"
    return side, int(eff * 1_000_000 / (1_000_000 - fee_pips)) + 1, pa


def rebalance_chain(name, threshold_bps, dry, max_pool_frac=0.25):
    rpc = rpc_for(name)
    d = deployment(name)
    dex = d["DEX"]
    toks = []
    for k in TOKEN_KEYS:
        a = d.get(k)
        if a and a != ZERO and a.lower() not in [t.lower() for t in toks]:
            toks.append(a)
    feeds = {}
    for t in toks:
        f = call(dex, "priceFeeds(address)(address)", [t], rpc)[0]
        if f != ZERO:
            feeds[t] = f
    if len(feeds) < 2:
        log("INFO", name, "no two feed-priced tokens: nothing to guard (ASC pairs are unguarded by design)")
        return {"checked": 0, "fixed": 0, "problems": 0}
    stats = {"checked": 0, "fixed": 0, "problems": 0}
    ft = list(feeds)
    for i in range(len(ft)):
        for j in range(i + 1, len(ft)):
            a, b = ft[i], ft[j]
            sa = call(a, "symbol()(string)", [], rpc)[0].strip('"'); sb = call(b, "symbol()(string)", [], rpc)[0].strip('"')
            pair = f"{sa}/{sb}"
            try:
                ra, rb = pool_state(dex, a, b, rpc)
                if ra == 0 or rb == 0:
                    log("INFO", name, f"{pair}: no pool"); continue
                da, db = u(a, "decimals()(uint8)", [], rpc), u(b, "decimals()(uint8)", [], rpc)
                (pa_usd, ta), (pb_usd, tb) = oracle_price(feeds[a], rpc), oracle_price(feeds[b], rpc)
                age_h = (time.time() - min(ta, tb)) / 3600
                if age_h > 72:
                    log("WARN", name, f"{pair}: oracle stale ({age_h:.0f}h), skipping"); stats["problems"] += 1; continue
                o = pa_usd / pb_usd
                stats["checked"] += 1
                pool_p = (rb / 10**db) / (ra / 10**da)
                drift = (pool_p / o - 1) * 10000
                if abs(drift) <= threshold_bps:
                    log("OK", name, f"{pair}: drift {drift:+.0f} bps", pool=f"{pool_p:.6g}", oracle=f"{o:.6g}"); continue
                fee_pips = u(dex, "feeForPool(address,address,address)(uint256)", [a, b, ME], rpc)
                side, amt, _ = swap_amount(ra, rb, da, db, o, fee_pips)
                tin, tout, rin = (a, b, ra) if side == "A" else (b, a, rb)
                sin = sa if side == "A" else sb
                din = da if side == "A" else db
                amt = min(amt, int(rin * max_pool_frac))
                bal = u(tin, "balanceOf(address)(uint256)", [ME], rpc)
                wrapped = d["WrappedNative"].lower() == tin.lower()
                if bal < amt and wrapped and not dry:
                    spare = balance_native(rpc) - int(CHAINS[name][4] * 1e18)
                    wrap = min(amt - bal, max(spare, 0))
                    if wrap > 0:
                        send(name, rpc, tin, "deposit()", [], value=wrap)
                        bal += wrap
                        log("INFO", name, f"wrapped {wrap/1e18:.6f} native")
                use = min(amt, bal)
                if use < max(amt // 20, 1):
                    log("WARN", name, f"{pair}: drift {drift:+.0f} bps but deployer lacks {sin} (need {amt/10**din:.6g}, have {bal/10**din:.6g})")
                    stats["problems"] += 1; continue
                if dry:
                    log("DRY", name, f"{pair}: drift {drift:+.0f} bps; would swap {use/10**din:.6g} {sin}"); continue
                out_q = int(call(dex, "quote(address,address,uint256,address)(uint256,uint256)", [tin, tout, use, ME], rpc)[0])
                ensure_allowance(name, rpc, tin, dex, use)
                dl = int(time.time()) + 900
                tx = send(name, rpc, dex, "swapExactIn(address,address,uint256,uint256,address,uint256)",
                          [tin, tout, use, out_q * 99 // 100, ME, dl])
                ra2, rb2 = pool_state(dex, a, b, rpc)
                d2 = ((rb2 / 10**db) / (ra2 / 10**da) / o - 1) * 10000
                log("FIXED", name, f"{pair}: drift {drift:+.0f} -> {d2:+.0f} bps (swapped {use/10**din:.6g} {sin})", tx=tx)
                stats["fixed"] += 1
                if abs(d2) > threshold_bps:
                    log("WARN", name, f"{pair}: still {d2:+.0f} bps after partial rebalance (limited by funds or the per-run cap)")
                    stats["problems"] += 1
            except Exception as e:  # keep going on the other pools/chains
                log("ERROR", name, f"{pair}: {redact(e)}"); stats["problems"] += 1
    return stats


def cmd_rebalance(a):
    names = list(CHAINS) if a.chains == "all" else a.chains.split(",")
    total = {"checked": 0, "fixed": 0, "problems": 0}
    for n in names:
        try:
            s = rebalance_chain(n, a.threshold_bps, a.dry_run)
            for k in total: total[k] += s[k]
        except Exception as e:
            log("ERROR", n, redact(e)); total["problems"] += 1
    log("SUMMARY", "all", "rebalance run finished", **total)
    return 1 if total["problems"] else 0


def cmd_seed(a):
    name = a.chain
    rpc = rpc_for(name); d = deployment(name); dex = d["DEX"]; asc = d["ASC"]; weth = d["WrappedNative"]
    # ETH/USD reference: the chain's own feed if the DEX has one, else Ethereum Sepolia's (Robinhood has none)
    feed = call(dex, "priceFeeds(address)(address)", [weth], rpc)[0]
    if feed != ZERO:
        eth_usd = oracle_price(feed, rpc)[0] / 1e18
    else:
        sd = deployment("sepolia"); sr = rpc_for("sepolia")
        eth_usd = oracle_price(call(sd["DEX"], "priceFeeds(address)(address)", [sd["WrappedNative"]], sr)[0], sr)[0] / 1e18
    asc_amt = int(a.asc * 10**18)
    weth_amt = int(a.asc * a.asc_usd / eth_usd * 10**18)
    bal_asc = u(asc, "balanceOf(address)(uint256)", [ME], rpc)
    if bal_asc < asc_amt:
        log("ERROR", name, f"need {a.asc} ASC, have {bal_asc/1e18}"); return 1
    have = u(weth, "balanceOf(address)(uint256)", [ME], rpc)
    if have < weth_amt:
        w = weth_amt - have
        if balance_native(rpc) < w + int(CHAINS[name][4] * 1e18):
            log("ERROR", name, "not enough native for WETH + gas reserve"); return 1
        tx = send(name, rpc, weth, "deposit()", [], value=w); log("SEED", name, f"wrapped {w/1e18:.6f} ETH", tx=tx)
    for t, amt in ((asc, asc_amt), (weth, weth_amt)):
        ensure_allowance(name, rpc, t, dex, amt)
    dl = int(time.time()) + 900
    tx = send(name, rpc, dex, "addLiquidity(address,address,uint256,uint256,uint256,uint256,address,uint256)",
              [asc, weth, asc_amt, weth_amt, asc_amt * 99 // 100, weth_amt * 99 // 100, ME, dl])
    log("SEED", name, f"ASC/WETH pool: {a.asc} ASC + {weth_amt/1e18:.6f} WETH (ASC ref ${a.asc_usd}, ETH ${eth_usd:.2f})", tx=tx)
    return 0


def cmd_deepen(a):
    """Add liquidity to an EXISTING ASC/wrapped-native pool at its current ratio (never moves the price)."""
    name = a.chain
    rpc = rpc_for(name); d = deployment(name); dex = d["DEX"]; asc = d["ASC"]; weth = d["WrappedNative"]
    ra, rw = pool_state(dex, asc, weth, rpc)
    if not ra or not rw:
        log("ERROR", name, "no ASC pool yet; use `seed`"); return 1
    asc_amt = int(a.asc * 10**18)
    weth_amt = asc_amt * rw // ra + 1
    if u(asc, "balanceOf(address)(uint256)", [ME], rpc) < asc_amt:
        log("ERROR", name, f"not enough ASC for {a.asc}"); return 1
    have = u(weth, "balanceOf(address)(uint256)", [ME], rpc)
    if have < weth_amt:
        w = weth_amt - have
        if balance_native(rpc) < w + int(CHAINS[name][4] * 1e18):
            log("ERROR", name, "not enough native for WETH + gas reserve"); return 1
        tx = send(name, rpc, weth, "deposit()", [], value=w); log("SEED", name, f"wrapped {w/1e18:.6f}", tx=tx)
    for t, amt in ((asc, asc_amt), (weth, weth_amt)):
        ensure_allowance(name, rpc, t, dex, amt)
    tx = send(name, rpc, dex, "addLiquidity(address,address,uint256,uint256,uint256,uint256,address,uint256)",
              [asc, weth, asc_amt, weth_amt, asc_amt * 99 // 100, weth_amt * 99 // 100, ME, int(time.time()) + 900])
    ra2, rw2 = pool_state(dex, asc, weth, rpc)
    log("SEED", name, f"deepened ASC pool by {a.asc} ASC + {weth_amt/1e18:.6f} wrapped; now {ra2/1e18:.2f} ASC / {rw2/1e18:.6f}", tx=tx)
    return 0


def cmd_seed_usdc(a):
    name = a.chain
    rpc = rpc_for(name); d = deployment(name); dex = d["DEX"]; usdc = d["USDC"]; weth = d["WrappedNative"]
    if usdc == ZERO:
        log("ERROR", name, "no USDC on this chain"); return 1
    fe = call(dex, "priceFeeds(address)(address)", [weth], rpc)[0]; fu = call(dex, "priceFeeds(address)(address)", [usdc], rpc)[0]
    if fe == ZERO or fu == ZERO:
        log("ERROR", name, "DEX has no feed for USDC/WETH"); return 1
    eth_usd, usdc_usd = oracle_price(fe, rpc)[0] / 1e18, oracle_price(fu, rpc)[0] / 1e18
    usdc_amt = int(a.usdc * 1e6)
    weth_amt = int(usdc_amt / 1e6 * usdc_usd / eth_usd * 1e18)
    have_u = u(usdc, "balanceOf(address)(uint256)", [ME], rpc)
    if have_u < usdc_amt:
        log("ERROR", name, f"need {a.usdc} USDC, have {have_u/1e6}"); return 1
    ra, rb = pool_state(dex, usdc, weth, rpc)
    if ra and rb:
        log("ERROR", name, "USDC/WETH pool already exists; use `rebalance` instead"); return 1
    have = u(weth, "balanceOf(address)(uint256)", [ME], rpc)
    if have < weth_amt:
        w = weth_amt - have
        if balance_native(rpc) < w + int(CHAINS[name][4] * 1e18):
            log("ERROR", name, "not enough native for WETH + gas reserve"); return 1
        tx = send(name, rpc, weth, "deposit()", [], value=w); log("SEED", name, f"wrapped {w/1e18:.6f} ETH", tx=tx)
    for t, amt in ((usdc, usdc_amt), (weth, weth_amt)):
        ensure_allowance(name, rpc, t, dex, amt)
    dl = int(time.time()) + 900
    tx = send(name, rpc, dex, "addLiquidity(address,address,uint256,uint256,uint256,uint256,address,uint256)",
              [usdc, weth, usdc_amt, weth_amt, usdc_amt * 99 // 100, weth_amt * 99 // 100, ME, dl])
    log("SEED", name, f"USDC/WETH pool: {a.usdc} USDC + {weth_amt/1e18:.6f} WETH (ETH ${eth_usd:.2f} by Chainlink)", tx=tx)
    return 0


def main():
    global log
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sp = p.add_subparsers(dest="cmd", required=True)
    r = sp.add_parser("rebalance"); r.add_argument("--chains", default="all"); r.add_argument("--threshold-bps", type=float, default=150)
    r.add_argument("--dry-run", action="store_true")
    s = sp.add_parser("seed"); s.add_argument("--chain", required=True, choices=list(CHAINS)); s.add_argument("--asc", type=float, required=True)
    s.add_argument("--asc-usd", type=float, default=0.05)
    dp = sp.add_parser("deepen"); dp.add_argument("--chain", required=True, choices=list(CHAINS)); dp.add_argument("--asc", type=float, required=True)
    su = sp.add_parser("seed-usdc"); su.add_argument("--chain", required=True, choices=list(CHAINS)); su.add_argument("--usdc", type=float, required=True)
    a = p.parse_args()
    LOGDIR.mkdir(parents=True, exist_ok=True)
    lock = open(LOGDIR / "rebalance.lock", "w")
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        print("another run holds the lock; exiting"); return 0
    log = Log()
    return {"rebalance": cmd_rebalance, "seed": cmd_seed, "seed-usdc": cmd_seed_usdc, "deepen": cmd_deepen}[a.cmd](a)


if __name__ == "__main__":
    sys.exit(main())
