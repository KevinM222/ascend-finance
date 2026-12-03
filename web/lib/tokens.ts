import type { Address } from "viem";
import { CHAIN_META, type SupportedChainId } from "./chains";
import { getAddresses } from "./contracts";

export interface TokenInfo {
  symbol: string;
  address: Address;
  decimals: number;
}

/** Tokens the UI offers on each testnet. ASC appears only once its address is configured. */
export function tokensFor(chainId: SupportedChainId): TokenInfo[] {
  const m = CHAIN_META[chainId];
  const list: TokenInfo[] = [
    { symbol: "USDC", address: m.usdc, decimals: 6 },
    { symbol: m.wrappedNativeSymbol, address: m.wrappedNative, decimals: 18 },
  ];
  const asc = getAddresses(chainId).asc;
  if (asc) list.push({ symbol: "ASC", address: asc, decimals: 18 });
  return list;
}
