import { zeroAddress, type Address } from "viem";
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
  ].filter((t) => t.address !== zeroAddress); // Robinhood testnet has no USDC
  // On Base Sepolia the vault uses Aave's test USDC, which is a different token from Circle USDC.
  if (m.vaultAsset !== zeroAddress && m.vaultAsset.toLowerCase() !== m.usdc.toLowerCase()) {
    list.push({ symbol: "USDC (Aave testnet)", address: m.vaultAsset, decimals: 6 });
  }
  const asc = getAddresses(chainId).asc;
  if (asc) list.push({ symbol: "ASC", address: asc, decimals: 18 });
  return list;
}

/**
 * Default swap pair for the UI. Prefer a pair that actually has a seeded pool on that
 * testnet: ASC/wrapped-native on every testnet but Base (the USDC pools on the new chains are small), USDC/WETH on Base Sepolia.
 */
export function defaultSwapPair(tokens: TokenInfo[], chainId: SupportedChainId): { inIdx: number; outIdx: number } {
  const idx = (symbol: string) => tokens.findIndex((t) => t.symbol === symbol);
  const wrapped = idx(chainId === 80002 ? "WPOL" : "WETH");
  const asc = idx("ASC");
  const usdc = idx("USDC");
  // Every testnet except Base has its seeded ASC / wrapped-native pool as the pool that always exists.
  if (chainId !== 84532 && asc >= 0 && wrapped >= 0) return { inIdx: asc, outIdx: wrapped };
  if (usdc >= 0 && wrapped >= 0) return { inIdx: usdc, outIdx: wrapped };
  if (tokens.length >= 2) return { inIdx: 0, outIdx: 1 };
  return { inIdx: 0, outIdx: 0 };
}

