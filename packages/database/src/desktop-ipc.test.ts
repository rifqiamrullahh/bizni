import { describe, expect, it, vi } from "vitest";
import {
  registerDesktopIpc,
  type DesktopCommand,
  type DesktopIpcInvokeEvent,
  type DesktopIpcMainPort,
} from "./desktop-ipc";

function createIpcHarness() {
  const listeners = new Map<
    DesktopCommand,
    (event: DesktopIpcInvokeEvent, input?: unknown) => Promise<unknown>
  >();
  const ipc: DesktopIpcMainPort = {
    handle: vi.fn((channel, listener) => { listeners.set(channel, listener); }),
    removeHandler: vi.fn((channel) => { listeners.delete(channel); }),
  };
  return { ipc, listeners };
}

describe("registerDesktopIpc", () => {
  it("passes cash history filters and movement IDs to the trusted handlers", async () => {
    const {ipc,listeners} = createIpcHarness();
    const handler = vi.fn(async () => []);
    registerDesktopIpc(ipc, {"cash:list-history":handler,"cash:list-movements":handler} as never, () => true);
    const event = {sender:"app"};
    await listeners.get("cash:list-history")!(event,{startDate:"2026-12-17"});
    await listeners.get("cash:list-movements")!(event,{cashSessionId:"shift"});
    expect(handler.mock.calls).toEqual([[{startDate:"2026-12-17"},event],[{cashSessionId:"shift"},event]]);
  });

  it("registers only allowlisted commands and returns handler results", async () => {
    const { ipc, listeners } = createIpcHarness();
    const dispose = registerDesktopIpc(ipc, {
      "app:get-version": () => ({ version: "0.1.0", platform: "win32" }),
      "database:get-status": () => ({ ready: true, schemaVersion: 8 }),
    } as never, (sender) => sender === "bizni-window");

    expect([...listeners.keys()]).toEqual(["app:get-version", "database:get-status"]);
    await expect(listeners.get("database:get-status")!(
      { sender: "bizni-window" },
    )).resolves.toEqual({ ready: true, schemaVersion: 8 });

    dispose();
    expect(ipc.removeHandler).toHaveBeenCalledTimes(2);
    expect(listeners.size).toBe(0);
  });

  it("rejects calls from an untrusted renderer", async () => {
    const { ipc, listeners } = createIpcHarness();
    const handler = vi.fn(() => ({ ready: true, schemaVersion: 8 }));
    registerDesktopIpc(ipc, {
      "app:get-version": () => ({ version: "0.1.0", platform: "win32" }),
      "database:get-status": handler,
    } as never, (sender) => sender === "bizni-window");

    await expect(listeners.get("database:get-status")!(
      { sender: "external-window" },
    )).rejects.toThrow(/sumber tidak tepercaya/);
    expect(handler).not.toHaveBeenCalled();
  });

  it("rejects unexpected payloads instead of forwarding arbitrary data", async () => {
    const { ipc, listeners } = createIpcHarness();
    const handler = vi.fn(() => ({ version: "0.1.0", platform: "win32" as const }));
    registerDesktopIpc(ipc, {
      "app:get-version": handler,
      "database:get-status": () => ({ ready: true, schemaVersion: 8 }),
    } as never, () => true);

    await expect(listeners.get("app:get-version")!(
      { sender: "bizni-window" },
      { sql: "DROP TABLE sales" },
    )).rejects.toThrow(/payload tidak diizinkan/);
    expect(handler).not.toHaveBeenCalled();
  });
});

  it("rejects unexpected payloads on no-argument POS and cash commands", async () => {
    const { listeners } = createIpcHarness();
    const handler = vi.fn(() => null);
    registerDesktopIpc({handle: (channel, listener) => { listeners.set(channel, listener); }, removeHandler: () => {}}, {
      "cash:get-session": handler,
      "suppliers:list": handler,
      "purchases:list": handler,
      "pos:get-payment-methods": handler,
      "pos:suspended-list": handler,
      "pos:get-tax-config": handler,
      "inventory:stocktake-list": handler,
      "inventory:warehouses-list": handler,
      "inventory:transfers-list": handler,
    } as never, () => true);
    for (const channel of ["cash:get-session", "suppliers:list", "purchases:list", "pos:get-payment-methods", "pos:suspended-list", "pos:get-tax-config", "inventory:stocktake-list", "inventory:warehouses-list", "inventory:transfers-list"] as const) {
      await expect(listeners.get(channel)!({sender:"bizni-window"}, {sql:"SELECT 1"}))
        .rejects.toThrow(/payload tidak diizinkan/);
    }
    expect(handler).not.toHaveBeenCalled();
  });
