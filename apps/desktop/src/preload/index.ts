import { contextBridge, ipcRenderer } from "electron";
import type { DesktopCommand, DesktopCommandMap } from "../../../../packages/database/src/desktop-ipc";

function invoke<K extends DesktopCommand>(
  channel: K,
  ...args: DesktopCommandMap[K]["input"] extends undefined ? [] : [input: DesktopCommandMap[K]["input"]]
): Promise<DesktopCommandMap[K]["output"]> {
  return ipcRenderer.invoke(channel, ...args);
}

contextBridge.exposeInMainWorld("bizni", {
  getVersion: () => invoke("app:get-version"),
  getDatabaseStatus: () => invoke("database:get-status"),
  getSetupStatus: () => invoke("setup:get-status"),
  getDashboardSummary: () => invoke("dashboard:get-summary"),
  createBusiness: (input: DesktopCommandMap["setup:create"]["input"]) => invoke("setup:create", input),
  login: (input: DesktopCommandMap["auth:login"]["input"]) => invoke("auth:login", input),
  logout: () => invoke("auth:logout"),
  getSession: () => invoke("auth:get-session"),
});
