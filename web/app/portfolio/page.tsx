import type { Metadata } from "next";
import { PortfolioView } from "@/components/portfolio/PortfolioView";

export const metadata: Metadata = {
  title: "Portfolio — Ascend Finance",
  description: "Your balances, liquidity, vault and staking positions across all seven Ascend testnets in one read-only view.",
};

export default function PortfolioPage() {
  return <PortfolioView />;
}
