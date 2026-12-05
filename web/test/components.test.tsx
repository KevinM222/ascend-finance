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
import { LegacyNotice, LegacyNoticeLink, LEGACY_ASC } from "@/components/LegacyNotice";
import { Header, NAV } from "@/components/Header";
import { Landing } from "@/components/Landing";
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

describe("legacy notice dismissal", () => {
  it("dismisses for the session, and the footer link brings it back", () => {
    window.sessionStorage.clear();
    render(
      <>
        <LegacyNotice />
        <LegacyNoticeLink />
      </>,
    );
    fireEvent.click(screen.getByRole("button", { name: /dismiss legacy token notice/i }));
    expect(screen.queryByRole("note")).toBeNull();
    expect(window.sessionStorage.getItem("ascend:legacy-notice-dismissed")).toBe("1");
    fireEvent.click(screen.getByRole("button", { name: /show the legacy asc token notice again/i }));
    expect(screen.getByRole("note")).toHaveTextContent(/never send tokens to anyone claiming to/i);
    window.sessionStorage.clear();
  });
});

describe("header navigation", () => {
  it("mobile menu lists every tab and Home", () => {
    render(wrap(<Header />));
    fireEvent.click(screen.getByRole("button", { name: "Open menu" }));
    const nav = screen.getByRole("navigation", { name: "Mobile" });
    for (const n of NAV) expect(nav).toHaveTextContent(n.label);
    expect(nav).toHaveTextContent("Home");
    expect(nav).toHaveTextContent("Vault");
    expect(nav).toHaveTextContent("About");
  });
});

describe("landing", () => {
  it("has a primary CTA, four feature tiles and utility-only copy", () => {
    render(wrap(<Landing />));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/multichain defi tools/i);
    expect(screen.getByTestId("cta-primary")).toHaveAttribute("href", "/dashboard");
    expect(screen.getByTestId("landing-tiles").querySelectorAll("a")).toHaveLength(4);
    expect(screen.getByText(/ASC is a utility token, not an investment/i)).toBeInTheDocument();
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

  it("lights up address-only features (liquidity, vault) once deployed on Amoy", () => {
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
