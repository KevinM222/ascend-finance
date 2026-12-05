/**
 * Minimal injected EIP-1193 wallet for e2e tests. It forwards every request to the anvil fork of
 * the currently selected chain; anvil's dev accounts are unlocked, so eth_sendTransaction is signed
 * by the node. Exposed as window.ethereum (legacy injection) and announced via EIP-6963.
 */
export function mockWalletScript(opts: { account: string; rpc: Record<number, string>; startChainId: number }) {
  return `(() => {
    const RPC = ${JSON.stringify(opts.rpc)};
    let chainId = ${opts.startChainId};
    let connected = false;
    const account = ${JSON.stringify(opts.account)};
    const listeners = {};
    const emit = (ev, data) => (listeners[ev] || []).forEach((f) => { try { f(data); } catch (e) {} });
    const hex = (n) => "0x" + n.toString(16);
    let id = 1;
    async function rpc(method, params) {
      const url = RPC[chainId];
      if (!url) throw Object.assign(new Error("Unsupported chain in mock wallet"), { code: 4901 });
      const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: id++, method, params: params || [] }) });
      const j = await r.json();
      if (j.error) throw Object.assign(new Error(j.error.message), { code: j.error.code, data: j.error.data });
      return j.result;
    }
    const provider = {
      isMetaMask: false,
      isAscendE2E: true,
      async request({ method, params }) {
        window.__walletCalls = (window.__walletCalls || []).concat([method]);
        switch (method) {
          case "eth_requestAccounts": connected = true; emit("connect", { chainId: hex(chainId) }); return [account];
          case "eth_accounts": return connected ? [account] : [];
          case "eth_chainId": return hex(chainId);
          case "net_version": return String(chainId);
          case "wallet_switchEthereumChain": {
            const next = parseInt(params[0].chainId, 16);
            if (!RPC[next]) throw Object.assign(new Error("Unrecognized chain"), { code: 4902 });
            chainId = next; emit("chainChanged", hex(chainId)); return null;
          }
          case "wallet_addEthereumChain": return null;
          case "wallet_requestPermissions": connected = true; return [{ parentCapability: "eth_accounts" }];
          case "wallet_getPermissions": return connected ? [{ parentCapability: "eth_accounts" }] : [];
          case "wallet_revokePermissions": connected = false; emit("accountsChanged", []); return null;
          case "eth_sendTransaction": {
            const tx = Object.assign({}, params[0], { from: account });
            // Like real wallets, pad the gas estimate (EIP-2200 sentry / 63-64ths headroom).
            if (!tx.gas) { const est = BigInt(await rpc("eth_estimateGas", [tx])); tx.gas = "0x" + ((est * 13n) / 10n).toString(16); }
            return rpc("eth_sendTransaction", [tx]);
          }
          default: return rpc(method, params);
        }
      },
      on(ev, f) { (listeners[ev] = listeners[ev] || []).push(f); return provider; },
      removeListener(ev, f) { listeners[ev] = (listeners[ev] || []).filter((x) => x !== f); return provider; },
      __setChain(n) { chainId = n; emit("chainChanged", hex(n)); },
    };
    window.ethereum = provider;
    const info = { uuid: "00000000-0000-4000-8000-00000000e2e0", name: "E2E Wallet", icon: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E", rdns: "technology.ascendfinance.e2e" };
    const announce = () => window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info, provider }) }));
    window.addEventListener("eip6963:requestProvider", announce);
    announce();
  })();`;
}
