import { darkTheme } from "@rainbow-me/rainbowkit";

/** RainbowKit modal themed to match the Ascend glass/space look (presentation only). */
const base = darkTheme({ accentColor: "#34dadb", accentColorForeground: "#050b14", borderRadius: "large", overlayBlur: "small", fontStack: "system" });

export const ascendRainbowTheme: typeof base = {
  ...base,
  colors: {
    ...base.colors,
    modalBackground: "rgba(9, 20, 31, 0.92)",
    modalBackdrop: "rgba(2, 5, 12, 0.72)",
    modalBorder: "rgba(160, 235, 245, 0.2)",
    profileForeground: "rgba(12, 26, 38, 0.95)",
    menuItemBackground: "rgba(52, 218, 219, 0.1)",
    generalBorder: "rgba(160, 235, 245, 0.14)",
    actionButtonSecondaryBackground: "rgba(255, 255, 255, 0.06)",
    connectButtonBackground: "rgba(12, 26, 38, 0.9)",
    connectButtonInnerBackground: "rgba(255, 255, 255, 0.06)",
    modalText: "#e9f6f3",
    modalTextSecondary: "#9fb3b0",
    selectedOptionBorder: "rgba(52, 218, 219, 0.6)",
  },
  shadows: {
    ...base.shadows,
    dialog: "0 30px 90px rgba(0, 0, 0, 0.7), 0 0 60px -10px rgba(52, 218, 219, 0.25)",
  },
};
