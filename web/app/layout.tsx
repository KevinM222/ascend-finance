import type { Metadata } from "next";
import { Inter, Poppins } from "next/font/google";
import "./globals.css";
import { Providers } from "./providers";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { SpaceBackground } from "@/components/SpaceBackground";
import { LegacyNotice } from "@/components/LegacyNotice";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const poppins = Poppins({ variable: "--font-poppins", subsets: ["latin"], weight: ["500", "600", "700"] });

export const metadata: Metadata = {
  title: "Ascend Finance — testnet",
  description:
    "Non-custodial multichain DeFi utilities on Base and Polygon testnets: swap, liquidity, ASC staking for fee discounts, and Chainlink CCIP bridging.",
  icons: { icon: "/logo-mark.webp" },
};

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
