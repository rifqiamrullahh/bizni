/**
 * Narrow, typed command boundary for the Windows Electron main process.
 *
 * This module deliberately knows nothing about Electron. The shell adapts
 * ipcMain to DesktopIpcMainPort and exposes only the matching allowlisted
 * methods from its preload. Renderer code never receives SQLite or SQL access.
 */

export interface DesktopCommandMap {
  "app:get-version": {
    input: undefined;
    output: { version: string; platform: "win32" };
  };
  "database:get-status": {
    input: undefined;
    output: { ready: boolean; schemaVersion: number };
  };
}

export type DesktopCommand = keyof DesktopCommandMap;

export interface DesktopIpcInvokeEvent {
  sender: unknown;
}

export interface DesktopIpcMainPort {
  handle(
    channel: DesktopCommand,
    listener: (event: DesktopIpcInvokeEvent, input?: unknown) => Promise<unknown>,
  ): void;
  removeHandler(channel: DesktopCommand): void;
}

export type DesktopCommandHandlers = {
  [K in DesktopCommand]: (
    input: DesktopCommandMap[K]["input"],
    event: DesktopIpcInvokeEvent,
  ) => Promise<DesktopCommandMap[K]["output"]> | DesktopCommandMap[K]["output"];
};

/**
 * Registers the only commands that the renderer is allowed to invoke.
 * A caller must provide a sender check tied to the application's own window.
 */
export function registerDesktopIpc(
  ipc: DesktopIpcMainPort,
  handlers: DesktopCommandHandlers,
  isTrustedSender: (sender: unknown) => boolean,
): () => void {
  const channels = Object.keys(handlers) as DesktopCommand[];

  for (const channel of channels) {
    ipc.handle(channel, async (event, input) => {
      if (!isTrustedSender(event.sender)) {
        throw new Error("Permintaan IPC ditolak: sumber tidak tepercaya.");
      }
      if (input !== undefined) {
        throw new Error("Permintaan IPC ditolak: payload tidak diizinkan.");
      }
      return handlers[channel](undefined, event);
    });
  }

  return () => {
    for (const channel of channels) ipc.removeHandler(channel);
  };
}
