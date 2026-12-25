import { zeroAddress } from "viem";
import { CHAIN_META, SUPPORTED_CHAINS, type SupportedChainId } from "./chains";
import { getAddresses } from "./contracts";

/** Per-testnet feature availability + where to get test tokens (pure; unit-tested). */

export interface Faucet { label: string; href: string; note: string }

/** Gas-token faucets per testnet. Notes say what each asks for (sign-in, captcha, mainnet balance) so nobody is surprised. */
export const GAS_FAUCETS: Record<SupportedChainId, Faucet[]> = {
  84532: [
    { label: "Coinbase CDP faucet", href: "https://portal.cdp.coinbase.com/products/faucet", note: "Coinbase sign-in" },
    { label: "Chainlink faucet", href: "https://faucets.chain.link/base-sepolia", note: "wallet connect" },
  ],
  80002: [
    { label: "Polygon faucet", href: "https://faucet.polygon.technology", note: "small daily amount" },
    { label: "Chainlink faucet", href: "https://faucets.chain.link/polygon-amoy", note: "wallet connect" },
  ],
  11155111: [
    { label: "Google Cloud faucet", href: "https://cloud.google.com/application/web3/faucet/ethereum/sepolia", note: "Google sign-in" },
    { label: "PoW faucet (pk910)", href: "https://sepolia-faucet.pk910.de", note: "no sign-in, mines in your browser" },
  ],
  421614: [
    { label: "Chainlink faucet", href: "https://faucets.chain.link/arbitrum-sepolia", note: "wallet connect" },
    { label: "Bridge from Sepolia", href: "https://bridge.arbitrum.io/?destinationChain=arbitrum-sepolia&sourceChain=sepolia", note: "uses Sepolia ETH" },
  ],
  11155420: [
    { label: "Superchain faucet", href: "https://console.optimism.io/faucet", note: "sign-in or wallet" },
    { label: "Chainlink faucet", href: "https://faucets.chain.link/optimism-sepolia", note: "wallet connect" },
  ],
  59141: [
    { label: "Linea faucet options", href: "https://docs.linea.build/get-started/how-to/get-testnet-eth", note: "Linea's list of faucets" },
    { label: "Chainlink faucet", href: "https://faucets.chain.link/linea-sepolia", note: "wallet connect" },
  ],
  46630: [
    { label: "Robinhood Chain faucet", href: "https://faucet.testnet.chain.robinhood.com", note: "browser check, once per 24 h" },
    { label: "Alchemy faucet", href: "https://www.alchemy.com/faucets/robinhood-testnet", note: "needs 0.001 ETH on Ethereum mainnet" },
  ],
  1301: [
    { label: "Superchain faucet", href: "https://console.optimism.io/faucet", note: "sign-in or wallet" },
    { label: "Alchemy faucet", href: "https://www.alchemy.com/faucets/unichain-sepolia", note: "Alchemy sign-in" },
  ],
  763373: [
    { label: "Superchain faucet", href: "https://console.optimism.io/faucet", note: "sign-in or wallet" },
    { label: "Ink faucet", href: "https://inkonchain.com/faucet", note: "wallet connect" },
  ],
};

export const USDC_FAUCET: Faucet = { label: "Circle USDC faucet", href: "https://faucet.circle.com", note: "captcha" };
export const LINK_FAUCET: Faucet = { label: "Chainlink LINK faucet", href: "https://faucets.chain.link", note: "optional: only to pay bridge fees in LINK" };

export type Availability = { ok: boolean; detail: string };

export interface ChainFeatures {
  id: SupportedChainId;
  swap: Availability;
  priceGuard: Availability;
  stake: Availability;
  bridge: Availability;
  vault: Availability;
  messenger: Availability;
}

export function chainFeatures(id: SupportedChainId): ChainFeatures {
  const m = CHAIN_META[id];
  const a = getAddresses(id);
  const laneNames = m.lanes.map((l) => CHAIN_META[l].short);
  return {
    id,
    swap: a.dex ? { ok: true, detail: "AscendDEX pools" } : { ok: false, detail: "not deployed yet" },
    priceGuard: m.hasVault
      ? { ok: true, detail: "Chainlink guard on USDC / wrapped-native pairs (ASC pairs have no feed)" }
      : { ok: false, detail: "no Chainlink testnet feeds on this network: swaps are not oracle-guarded" },
    stake: a.staking ? { ok: true, detail: "stake ASC for swap-fee discounts" } : { ok: false, detail: "not deployed yet" },
    bridge: a.asc && a.pool
      ? { ok: true, detail: `${m.lanes.length} lane${m.lanes.length === 1 ? "" : "s"}: ${laneNames.join(", ")}` }
      : { ok: false, detail: "not deployed yet" },
    vault: !m.hasVault
      ? { ok: false, detail: "not offered: no Chainlink feeds or Circle USDC on this testnet" }
      : a.vault
        ? { ok: true, detail: m.lendingIsMock ? "labelled mock lending market (testnet only)" : "Aave v3 testnet market" }
        : { ok: false, detail: "not deployed yet" },
    messenger: !m.hasVault
      ? { ok: false, detail: "not offered (no vault to mirror)" }
      : a.messenger
        ? { ok: true, detail: `mirrors vault positions over CCIP (${CHAIN_META[m.remote].short} peer)` }
        : { ok: false, detail: "not deployed yet" },
  };
}

export function allChainFeatures(): ChainFeatures[] {
  return SUPPORTED_CHAINS.map((c) => chainFeatures(c.id));
}

/** Unique bidirectional CCIP lanes across the mesh. */
export function laneCount(): number {
  const s = new Set<string>();
  for (const c of SUPPORTED_CHAINS) for (const l of CHAIN_META[c.id].lanes) s.add([c.id, l].sort((x, y) => x - y).join("-"));
  return s.size;
}

/** Chains where a given feature is live, by short name. */
export function chainsWith(feature: keyof Omit<ChainFeatures, "id">): SupportedChainId[] {
  return allChainFeatures().filter((f) => f[feature].ok).map((f) => f.id);
}

export function hasUsdc(id: SupportedChainId): boolean {
  return CHAIN_META[id].usdc !== zeroAddress;
}
