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
  getCashSession: () => invoke("cash:get-session"),
  openCashSession: (input: DesktopCommandMap["cash:open-session"]["input"]) => invoke("cash:open-session", input),
  closeCashSession: (input: DesktopCommandMap["cash:close-session"]["input"]) => invoke("cash:close-session", input),
  recordCashMovement: (input: DesktopCommandMap["cash:record-movement"]["input"]) => invoke("cash:record-movement", input),
  getPosCatalog: (input: DesktopCommandMap["pos:get-catalog"]["input"]) => invoke("pos:get-catalog", input),
  getPosPaymentMethods: () => invoke("pos:get-payment-methods"),
  listPosCustomers: (input: DesktopCommandMap["pos:list-customers"]["input"]) => invoke("pos:list-customers", input),
  listSales: (input: DesktopCommandMap["sales:list"]["input"]) => invoke("sales:list", input),
  getSale: (input: DesktopCommandMap["sales:get"]["input"]) => invoke("sales:get", input),
  returnSale: (input: DesktopCommandMap["sales:return"]["input"]) => invoke("sales:return", input),
  printSale: (input: DesktopCommandMap["sales:print"]["input"]) => invoke("sales:print", input),
  getPosTaxConfig: () => invoke("pos:get-tax-config"),
  checkoutPos: (input: DesktopCommandMap["pos:checkout"]["input"]) => invoke("pos:checkout", input),
  listPrinters: () => invoke("pos:list-printers"),
  printReceipt: (input: DesktopCommandMap["pos:print-receipt"]["input"]) => invoke("pos:print-receipt", input),
  listCustomers: (input: DesktopCommandMap["customers:list"]["input"]) => invoke("customers:list", input),
  saveCustomer: (input: DesktopCommandMap["customers:save"]["input"]) => invoke("customers:save", input),
  listProducts: (input: DesktopCommandMap["products:list"]["input"]) => invoke("products:list", input),
  getProduct: (input: DesktopCommandMap["products:get"]["input"]) => invoke("products:get", input),
  getProductOptions: () => invoke("products:get-options"),
  saveProduct: (input: DesktopCommandMap["products:save"]["input"]) => invoke("products:save", input),
  archiveProduct: (input: DesktopCommandMap["products:archive"]["input"]) => invoke("products:archive", input),
  previewProductImport: () => invoke("products:import-preview"),
  remapProductImport: (input: DesktopCommandMap["products:import-remap"]["input"]) => invoke("products:import-remap", input),
  exportProducts: () => invoke("products:export"),
  importProducts: (input: DesktopCommandMap["products:import"]["input"]) => invoke("products:import", input),
  listInventory: (input: DesktopCommandMap["inventory:list"]["input"]) => invoke("inventory:list", input),
  getInventoryMovements: () => invoke("inventory:movements"),
  adjustInventory: (input: DesktopCommandMap["inventory:adjust"]["input"]) => invoke("inventory:adjust", input),
  listSuppliers: () => invoke("suppliers:list"),
  saveSupplier: (input: DesktopCommandMap["suppliers:save"]["input"]) => invoke("suppliers:save", input),
  archiveSupplier: (input: DesktopCommandMap["suppliers:archive"]["input"]) => invoke("suppliers:archive", input),
  listPurchases: () => invoke("purchases:list"),
  getPurchase: (input: DesktopCommandMap["purchases:get"]["input"]) => invoke("purchases:get", input),
  createPurchase: (input: DesktopCommandMap["purchases:create"]["input"]) => invoke("purchases:create", input),
  receivePurchase: (input: DesktopCommandMap["purchases:receive"]["input"]) => invoke("purchases:receive", input),
  payPurchase: (input: DesktopCommandMap["purchases:pay"]["input"]) => invoke("purchases:pay", input),
  returnPurchase: (input: DesktopCommandMap["purchases:return"]["input"]) => invoke("purchases:return", input),
  createBusiness: (input: DesktopCommandMap["setup:create"]["input"]) => invoke("setup:create", input),
  login: (input: DesktopCommandMap["auth:login"]["input"]) => invoke("auth:login", input),
  recoverAccount: (input: DesktopCommandMap["auth:recover"]["input"]) => invoke("auth:recover", input),
  logout: () => invoke("auth:logout"),
  getSession: () => invoke("auth:get-session"),
});
