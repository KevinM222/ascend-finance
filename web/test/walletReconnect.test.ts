import { describe, expect, it } from "vitest";
import { shouldReconnectOnReturn } from "../lib/walletReconnect";

describe("shouldReconnectOnReturn (iOS app-switch: wallet says connected, site does not)", () => {
  it("reconnects only when the tab is visible and no session is active yet", () => {
    expect(shouldReconnectOnReturn({ visible: true, isConnected: false, isConnecting: false, isReconnecting: false })).toBe(true);
    expect(shouldReconnectOnReturn({ visible: false, isConnected: false, isConnecting: false, isReconnecting: false })).toBe(false);
    expect(shouldReconnectOnReturn({ visible: true, isConnected: true, isConnecting: false, isReconnecting: false })).toBe(false);
    expect(shouldReconnectOnReturn({ visible: true, isConnected: false, isConnecting: true, isReconnecting: false })).toBe(false);
    expect(shouldReconnectOnReturn({ visible: true, isConnected: false, isConnecting: false, isReconnecting: true })).toBe(false);
  });
});
