/** When to restore a wallet session after an iOS/Safari app-switch (WalletConnect / MetaMask / Coinbase Wallet). */
export function shouldReconnectOnReturn(p: {
  visible: boolean;
  isConnected: boolean;
  isConnecting: boolean;
  isReconnecting: boolean;
}): boolean {
  return p.visible && !p.isConnected && !p.isConnecting && !p.isReconnecting;
}
