import type { Metadata, Viewport } from "next";
import { Inter, Poppins } from "next/font/google";
import "./globals.css";
import { Providers } from "./providers";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { SpaceBackground } from "@/components/SpaceBackground";
import { LegacyNotice } from "@/components/LegacyNotice";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const poppins = Poppins({ variable: "--font-poppins", subsets: ["latin"], weight: ["500", "600", "700"] });

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://ascendfinance.technology";
const TITLE = "Ascend Finance — non-custodial multichain DeFi tools";
const DESCRIPTION =
  "Swap with Chainlink price protection, bridge ASC across nine testnets over CCIP, and stake ASC for lower swap fees. Non-custodial, live on Base, Polygon Amoy, Ethereum, Arbitrum, OP, Linea, Robinhood Chain, Unichain and Ink testnets.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: TITLE,
  description: DESCRIPTION,
  applicationName: "Ascend Finance",
  openGraph: {
    type: "website",
    siteName: "Ascend Finance",
    title: TITLE,
    description: DESCRIPTION,
    url: "/",
    images: [{ url: "/og.jpg", width: 1200, height: 630, alt: "Ascend Finance — multichain DeFi tools, fully in your hands" }],
  },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: ["/og.jpg"] },
  manifest: "/manifest.webmanifest",
};

export const viewport: Viewport = { themeColor: "#050b14", colorScheme: "dark" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} ${poppins.variable} antialiased`}>
      <body className="flex min-h-dvh flex-col font-sans">
        <SpaceBackground />
        <Providers>
          <LegacyNotice />
          <Header />
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:py-10">{children}</main>
          <Footer />
        </Providers>
      </body>
    </html>
  );
}
