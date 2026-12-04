import { erc20Abi, zeroAddress, type Address } from "viem";
import { baseSepolia, polygonAmoy } from "viem/chains";
import { CHAIN_META, type SupportedChainId } from "./chains";
import { buildAscTransferMessage, type FeeMode } from "./ccip";

/**
 * Live testnet infrastructure that exists today, independent of Ascend's own contracts.
 * Feed addresses verified on-chain 2026-12-04 (description() + fresh latestRoundData).
 */
export interface FeedInfo {
  pair: string;
  address: Address;
  decimals: number;
  /** Heartbeat in seconds (Chainlink docs); used to label stale readings. */
  heartbeat: number;
}

export const FEEDS: Record<SupportedChainId, Record<"ethUsd" | "linkUsd" | "usdcUsd" | "linkNative", FeedInfo>> = {
  [baseSepolia.id]: {
    ethUsd: { pair: "ETH / USD", address: "0x4aDC67696bA383F43DD60A9e78F2C97Fbbfc7cb1", decimals: 8, heartbeat: 1200 },
    linkUsd: { pair: "LINK / USD", address: "0xb113F5A928BCfF189C998ab20d753a47F9dE5A61", decimals: 8, heartbeat: 86400 },
    usdcUsd: { pair: "USDC / USD", address: "0xd30e2101a97dcbAeBCBC04F14C3f624E67A35165", decimals: 8, heartbeat: 86400 },
    linkNative: { pair: "LINK / ETH", address: "0x56a43EB56Da12C0dc1D972ACb089c06a5dEF8e69", decimals: 18, heartbeat: 86400 },
  },
  [polygonAmoy.id]: {
    ethUsd: { pair: "ETH / USD", address: "0xF0d50568e3A7e8259E16663972b11910F89BD8e7", decimals: 8, heartbeat: 120 },
    linkUsd: { pair: "LINK / USD", address: "0xc2e2848e28B9fE430Ab44F55a8437a33802a219C", decimals: 8, heartbeat: 120 },
    usdcUsd: { pair: "USDC / USD", address: "0x1b8739bB4CdF0089d07097A9Ae5Bd274b29C6F16", decimals: 8, heartbeat: 3600 },
    // Chainlink labels this "LINK / MATIC"; MATIC is POL's former name.
    linkNative: { pair: "LINK / POL", address: "0x408D97c89c141e60872C0835e18Dd1E670CD8781", decimals: 18, heartbeat: 3600 },
  },
};

/** Chainlink's CCIP test token (burn & mint on every testnet lane). Used only to quote a sample transfer. */
export const CCIP_BNM: Record<SupportedChainId, Address> = {
  [baseSepolia.id]: "0x88A2d74F47a237a62e7A51cdDa67270CE381555e",
  [polygonAmoy.id]: "0xcab0EF91Bee323d1A617c0a027eE753aFd6997E4",
};

/** CCIP Risk Management Network proxy per chain (isCursed() = lane paused for safety). */
export const RMN_PROXY: Record<SupportedChainId, Address> = {
  [baseSepolia.id]: "0x99360767a4705f68CcCb9533195B761648d6d807",
  [polygonAmoy.id]: "0x7c1e545A40750Ee8761282382D51E017BAC68CBB",
};

/** Aave v3 Base Sepolia USDC market (the vault's lending market on Base). */
export const AAVE_BASE = {
  pool: "0x8bAB6d1b75f19e9eD9fCe8b9BD338844fF79aE27" as Address,
  asset: "0xba50Cd2A20f6DA35D788639E581bca8d0B5d4D5f" as Address,
  aToken: "0x10F1A9D11CDf50041f3f8cB7191CBE2f31750ACC" as Address,
  decimals: 6,
};

export const aggregatorAbi = [
  {
    type: "function",
    name: "latestRoundData",
    stateMutability: "view",
    inputs: [],
    outputs: [
      { name: "roundId", type: "uint80" },
      { name: "answer", type: "int256" },
      { name: "startedAt", type: "uint256" },
      { name: "updatedAt", type: "uint256" },
      { name: "answeredInRound", type: "uint80" },
    ],
  },
] as const;

export const rmnAbi = [{ type: "function", name: "isCursed", stateMutability: "view", inputs: [], outputs: [{ type: "bool" }] }] as const;
export const routerLaneAbi = [
  { type: "function", name: "isChainSupported", stateMutability: "view", inputs: [{ name: "chainSelector", type: "uint64" }], outputs: [{ type: "bool" }] },
] as const;

export interface Price {
  /** USD price scaled to 1e18 */
  usd: bigint;
  updatedAt: number;
}

/** answer (feed decimals) → 1e18 */
export function to18(answer: bigint, decimals: number): bigint {
  return decimals <= 18 ? answer * 10n ** BigInt(18 - decimals) : answer / 10n ** BigInt(decimals - 18);
}

/** Derived native/USD where no direct feed exists: LINK/USD ÷ LINK/native (both 1e18). */
export function deriveNativeUsd(linkUsd18: bigint, linkNative18: bigint): bigint {
  if (linkNative18 === 0n) return 0n;
  return (linkUsd18 * 10n ** 18n) / linkNative18;
}

export function isStale(updatedAt: number, heartbeat: number, nowSec = Math.floor(Date.now() / 1000)): boolean {
  return nowSec - updatedAt > heartbeat + 600;
}

/** Human "x min ago" for a unix timestamp. */
export function ago(ts: number, nowSec = Math.floor(Date.now() / 1000)): string {
  const d = Math.max(0, nowSec - ts);
  if (d < 60) return `${d}s ago`;
  if (d < 3600) return `${Math.floor(d / 60)} min ago`;
  if (d < 86400) return `${Math.floor(d / 3600)} h ago`;
  return `${Math.floor(d / 86400)} d ago`;
}

/** A sample 1-token CCIP transfer (CCIP-BnM) used to quote today's lane fee before ASC is live. */
export function sampleTransferMessage(source: SupportedChainId, receiver: Address, feeMode: FeeMode, amount = 10n ** 18n) {
  const m = CHAIN_META[source];
  return buildAscTransferMessage(CCIP_BNM[source], amount, receiver, feeMode === "link" ? m.link : zeroAddress);
}

/** Aave utilisation in bps from total supplied (aToken supply) and cash held by the aToken. */
export function utilisationBps(supplied: bigint, cash: bigint): number {
  if (supplied === 0n) return 0;
  const borrowed = supplied > cash ? supplied - cash : 0n;
  return Number((borrowed * 10_000n) / supplied);
}

/** Tokens worth showing in a wallet overview per chain (real testnet assets). */
export function walletTokens(chainId: SupportedChainId): { symbol: string; address: Address; decimals: number; note?: string }[] {
  const m = CHAIN_META[chainId];
  const list = [
    { symbol: "USDC", address: m.usdc, decimals: 6, note: "Circle testnet" },
    { symbol: m.wrappedNativeSymbol, address: m.wrappedNative, decimals: 18 },
    { symbol: "LINK", address: m.link, decimals: 18 },
  ];
  if (m.vaultAsset.toLowerCase() !== m.usdc.toLowerCase()) list.push({ symbol: "USDC", address: m.vaultAsset, decimals: 6, note: "Aave testnet" });
  return list;
}

export { erc20Abi };
