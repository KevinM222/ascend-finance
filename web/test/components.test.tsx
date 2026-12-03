import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { WagmiProvider, createConfig, http } from "wagmi";
import { mock } from "wagmi/connectors";
import { baseSepolia, polygonAmoy } from "viem/chains";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { ConnectButton } from "@/components/Wallet";
import { ViewChainProvider } from "@/components/ViewChain";
import { Footer, DISCLAIMER } from "@/components/Footer";
import { RequireDeployed } from "@/components/Deployed";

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

describe("wallet connect", () => {
  it("does not connect on load; shows connectors only after a click", async () => {
    render(wrap(<ConnectButton />));
    const btn = screen.getByRole("button", { name: /connect wallet/i });
    expect(btn).toBeInTheDocument();
    expect(screen.queryByText(/disconnect/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/mock connector/i)).not.toBeInTheDocument();
    fireEvent.click(btn);
    expect(await screen.findByText(/mock connector/i)).toBeInTheDocument();
  });

  it("connects through the chosen connector on user action", async () => {
    render(wrap(<ConnectButton />));
    fireEvent.click(screen.getByRole("button", { name: /connect wallet/i }));
    fireEvent.click(await screen.findByText(/mock connector/i));
    expect(await screen.findByRole("button", { name: /disconnect/i })).toBeInTheDocument();
    expect(screen.getByText(/0x0000…00aa/i)).toBeInTheDocument();
  });
});

describe("disclaimers & deployment gating", () => {
  it("footer carries the utility / non-custodial / testnet disclaimer", () => {
    render(<Footer />);
    expect(screen.getByText(DISCLAIMER)).toBeInTheDocument();
    expect(DISCLAIMER).toMatch(/not an investment/);
    expect(DISCLAIMER).toMatch(/non-custodial/);
  });

  it("shows a notice instead of a form when contracts are not deployed", () => {
    render(
      <RequireDeployed chainId={84532} need={["dex"]}>
        <p>form</p>
      </RequireDeployed>,
    );
    expect(screen.queryByText("form")).not.toBeInTheDocument();
    expect(screen.getByText(/not deployed on Base Sepolia yet/)).toBeInTheDocument();
  });
});
