import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Ascend Finance",
    short_name: "Ascend",
    description: "Non-custodial multichain DeFi tools on seven testnets, built on Chainlink.",
    start_url: "/",
    display: "standalone",
    background_color: "#050b14",
    theme_color: "#050b14",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
