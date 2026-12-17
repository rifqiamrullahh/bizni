import { contextBridge, ipcRenderer } from "electron";

export interface BizniAppStatus {
  version: string;
  database: "starting" | "ready" | "error";
  mode: "standalone-local";
}

contextBridge.exposeInMainWorld("bizni", {
  getStatus: (): Promise<BizniAppStatus> => ipcRenderer.invoke("bizni:app-status"),
});