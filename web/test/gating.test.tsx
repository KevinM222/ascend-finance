import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { WagmiProvider, createConfig, http } from "wagmi";
import { mock } from "wagmi/connectors";
import { baseSepolia, polygonAmoy } from "viem/chains";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { ViewChainProvider } from "@/components/ViewChain";
import { RequireDeployed } from "@/components/Deployed";

// Fixed deployment state so gating tests don't depend on what is live: Amoy deployed, Base not.
vi.mock("@/lib/deployments.generated", () => ({
  DEPLOYMENTS: {
    80002: {
      asc: "0xB5Af70a3939B3a963ad467373c4995614D2cc110",
      staking: "0xAD48f505871C9526e6E53C64778bB8D5075A6fB4",
      dex: "0xb71f64a914441a7FAc9215B5989759c681C7478d",
      vault: "0xcafb4bc2B29200A073475F82b1F96C02d97f82e4",
      messenger: "0x9715Eba53D5cC87c806019860407cf8e8F409390",
      pool: "0x0D01377509093498BAd59894886E7D87eE1f22C3",
    },
  },
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

function wrap(children: ReactNode) {
  const config = createConfig({
    chains: [baseSepolia, polygonAmoy],
    connectors: [mock({ accounts: ["0x00000000000000000000000000000000000000aa"] })],
    transports: { [baseSepolia.id]: http("http://127.0.0.1:1"), [polygonAmoy.id]: http("http://127.0.0.1:1") },
  });
  return (
    <WagmiProvider config={config as unknown as Parameters<typeof WagmiProvider>[0]["config"]} reconnectOnMount={false}>
      <QueryClientProvider client={new QueryClient()}>
        <ViewChainProvider>{children}</ViewChainProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}

describe("feature gating", () => {
  it("shows a launching-soon state with a disabled action and one reason when contracts are not deployed", () => {
    render(
      wrap(
        <RequireDeployed chainId={84532} need={["dex"]} feature="Swap" summary="Swap tokens." action="Swap" preview={<p>preview</p>}>
          <p>form</p>
        </RequireDeployed>,
      ),
    );
    expect(screen.queryByText("form")).not.toBeInTheDocument();
    expect(screen.getByText("preview")).toBeInTheDocument();
    expect(screen.getByText("Launching on testnet soon")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Swap" })).toBeDisabled();
    expect(screen.getByTestId("launch-reason").textContent).toMatch(/Base Sepolia/);
    expect(document.body.textContent).not.toMatch(/deployments\/|NEXT_PUBLIC|not deployed/);
  });

  it("keeps the Amoy bridge gated while Base Sepolia is not deployed, even though Amoy contracts exist", () => {
    render(
      wrap(
        <RequireDeployed chainId={80002} need={["asc"]} gate="bridge" feature="Bridge ASC" action="Bridge">
          <p>bridge form</p>
        </RequireDeployed>,
      ),
    );
    expect(screen.queryByText("bridge form")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Bridge" })).toBeDisabled();
    expect(screen.getByTestId("launch-reason").textContent).toMatch(/live on Polygon Amoy.*Base Sepolia is deployed/);
  });

  it("lights up address-only features (vault) once deployed", () => {
    render(
      wrap(
        <RequireDeployed chainId={80002} need={["vault", "messenger"]} gate="vault" feature="USDC vault">
          <p>vault form</p>
        </RequireDeployed>,
      ),
    );
    expect(screen.getByText("vault form")).toBeInTheDocument();
  });
});
