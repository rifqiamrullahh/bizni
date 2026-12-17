import { contextBridge, ipcRenderer } from "electron";
import type { DesktopCommand, DesktopCommandMap } from "../../../../packages/database/src/desktop-ipc";

function invoke<K extends DesktopCommand>(
  channel: K,
): Promise<DesktopCommandMap[K]["output"]> {
  return ipcRenderer.invoke(channel);
}

contextBridge.exposeInMainWorld("bizni", {
  getVersion: () => invoke("app:get-version"),
  getDatabaseStatus: () => invoke("database:get-status"),
});
