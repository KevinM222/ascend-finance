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
import { LegacyNotice, LEGACY_ASC } from "@/components/LegacyNotice";
import { RainbowKitProvider } from "@rainbow-me/rainbowkit";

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
        <RainbowKitProvider>
          <ViewChainProvider>{children}</ViewChainProvider>
        </RainbowKitProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}

describe("wallet connect (RainbowKit)", () => {
  it("does not connect on load; opens the wallet modal only after a click", async () => {
    render(wrap(<ConnectButton />));
    const btn = await screen.findByRole("button", { name: /connect wallet/i });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByText(/0x0000/i)).not.toBeInTheDocument();
    fireEvent.click(btn);
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });
});

describe("wallet list", () => {
  it("works without a WalletConnect project id: injected + Coinbase Wallet only", async () => {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID", "");
    const { wagmiConfig } = await import("@/lib/wagmi");
    const ids = wagmiConfig.connectors.map((c) => c.id.toLowerCase()).join(",");
    expect(ids).toMatch(/injected/);
    expect(ids).toMatch(/coinbase/);
    expect(ids).not.toMatch(/walletconnect/);
    expect(wagmiConfig.chains.map((c) => c.id)).toEqual([84532, 80002, 8453, 137]);
    vi.unstubAllEnvs();
  });

  it("adds WalletConnect-based wallets when the project id is set", async () => {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID", "test-project-id");
    const { wagmiConfig } = await import("@/lib/wagmi");
    const ids = wagmiConfig.connectors.map((c) => c.id.toLowerCase()).join(",");
    expect(ids).toMatch(/walletconnect/);
    vi.unstubAllEnvs();
  });
});

describe("legacy token notice", () => {
  it("names the legacy Polygon mainnet ASC and says it is not this app's token", () => {
    render(<LegacyNotice />);
    expect(screen.getByRole("note")).toHaveTextContent(/legacy token notice/i);
    expect(screen.getByRole("note")).toHaveTextContent(/not.*the token used by this app/i);
    expect(screen.getByRole("link")).toHaveAttribute("href", `https://polygonscan.com/token/${LEGACY_ASC}`);
  });
});

describe("disclaimers & deployment gating", () => {
  it("footer carries the utility / non-custodial / testnet disclaimer", () => {
    render(<Footer />);
    expect(screen.getByText(DISCLAIMER)).toBeInTheDocument();
    expect(DISCLAIMER).toMatch(/not an investment/);
    expect(DISCLAIMER).toMatch(/non-custodial/);
  });

  it("shows a launching-soon state with a disabled action and one reason when contracts are not deployed", () => {
    render(
      <RequireDeployed chainId={84532} need={["dex"]} feature="Swap" summary="Swap tokens." action="Swap" preview={<p>preview</p>}>
        <p>form</p>
      </RequireDeployed>,
    );
    expect(screen.queryByText("form")).not.toBeInTheDocument();
    expect(screen.getByText("preview")).toBeInTheDocument();
    expect(screen.getByText("Launching on testnet soon")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Swap" })).toBeDisabled();
    expect(screen.getByTestId("launch-reason").textContent).toMatch(/Base Sepolia/);
    expect(document.body.textContent).not.toMatch(/deployments\/|NEXT_PUBLIC|not deployed/);
  });
});
