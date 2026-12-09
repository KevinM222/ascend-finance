import type { Metadata } from "next";
import { NetworksView } from "@/components/NetworksView";

export const metadata: Metadata = {
  title: "Networks",
  description: "What works on each of Ascend's seven testnets, live pool depth, CCIP lanes and where to get test tokens.",
};

export default function NetworksPage() {
  return <NetworksView />;
}
