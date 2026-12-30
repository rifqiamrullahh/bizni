import type { LocalProductInput, LocalProductListRow, LocalProductOptions } from "./products";
import type { LocalPosCatalogRow, LocalPosPaymentMethod, LocalPosCheckoutInput, LocalPosCheckoutResult } from "./pos";
import type { LocalSuspendedCart, LocalSuspendedCartLine } from "./suspended-carts";
import type { LocalCashSessionSummary, CashSessionResult } from "./cash";
import type { LocalInventoryRow, LocalInventoryMovement } from "./inventory";
import type { LocalSupplierRow, LocalPurchaseRow, LocalPurchaseDetail } from "./purchasing";
import type { LocalCustomerInput, LocalCustomerRow, LocalPosCustomer, LocalCustomerSaleHistoryRow } from "./customers";
import type { LocalMembership, LocalLoyaltyRules, LocalLoyaltyTransaction } from "./loyalty";
import type { LocalSaleHistoryRow, LocalSaleDetail, LocalSaleReturnRequest, LocalSaleReturnResult } from "./sales";
import type { ProductImportMapping, ProductImportPreview, ProductImportRecord } from "./product-import";
import type { LocalStocktake, LocalStocktakeSummary } from "./stocktake";
import type { LocalWarehouse, LocalWarehouseInventoryRow, LocalStockTransfer, LocalStockTransferSummary } from "./stock-transfer";
import type { LocalTeamRole, LocalTeamStaff, LocalTeamBranch } from "./team";
import type { LocalReportData } from "./reports";
import type { LocalReceivableRow, LocalReceivableDetail, LocalReceivablePaymentMethod } from "./receivables";
import type { Permission } from "../../domain/src/permissions";
import type { LocalManagedPaymentMethod, LocalPaymentMethodInput } from "./payment-settings";

/**
 * Narrow, typed command boundary for the Windows Electron main process.
 * The renderer never receives SQLite handles or arbitrary SQL access.
 */
export interface ActiveCart {
  lines: Array<{variantId:string;quantityMilli:number}>;
  sourceCartId?:string;
  discounts:Record<string,string>;
  discount:string;
  shippingFee:number;
  customerId:string|null;
  note:string;
  points:string;
  due:string;
  dueDate:string;
  secondMethod:string;
  secondAmount:string;
}
export interface DesktopCommandMap {
  "pos:active-cart": {input:{action:"read"}|{action:"save";sessionId:string;cart:ActiveCart|null};output:ActiveCart|null};
  "app:export-diagnostics": { input: undefined; output: boolean };
  "app:get-version": { input: undefined; output: { version: string; platform: string } };
  "database:get-status": { input: undefined; output: { ready: boolean; schemaVersion: number } };
  "shop:lan": {input:import("./shop-lan").LanAction;output:import("./shop-lan").LanResult};
  "shop:license": {input:"status"|"import";output:import("./offline-license").LicenseStatus};
  "database:daily": { input: import("./daily-backup").BackupAction; output: import("./daily-backup").BackupStatus };
  "database:backup": { input: undefined; output: { saved: boolean; schemaVersion: number } };
  "database:restore": { input: undefined; output: { restored: boolean; schemaVersion: number } };
  "setup:get-status": { input: undefined; output: { initialized: boolean } };
  "settings:business-get": { input: undefined; output: import("./business-settings").LocalBusinessSettings };
  "settings:business-save": { input: { settings: import("./business-settings").LocalBusinessSettingsInput }; output: import("./business-settings").LocalBusinessSettings };
  "settings:payments-list": { input: undefined; output: LocalManagedPaymentMethod[] };
  "settings:payments-save": { input: { method: LocalPaymentMethodInput }; output: LocalManagedPaymentMethod };
  "dashboard:get-summary": {
    input: undefined;
    output: {
      week:Awaited<ReturnType<typeof import("./store-tools").dashboardWeek>>;
      todaySales: number; todayTransactions: number; activeProducts: number;
      lowStockVariants: number;
      recentSales: Array<{ invoiceNumber: string; grandTotal: number; createdAt: string; status: string }>;
    };
  };
  "cash:get-session": { input: undefined; output: LocalCashSessionSummary | null };
  "cash:list-history": { input: { startDate?: string; endDate?: string } | undefined; output: import("./cash").LocalCashSessionHistoryRow[] };
  "cash:list-movements": { input: { cashSessionId: string }; output: import("./cash").LocalCashMovementRow[] };
  "cash:review-reconciliation": { input: { cashSessionId: string; note: string }; output: import("./cash").CashReconciliationReviewResult };
  "cash:open-session": { input: { openingCash: number; note?: string | null }; output: CashSessionResult };
  "cash:close-session": { input: { cashSessionId: string; countedCash: number; note?: string | null }; output: CashSessionResult };
  "cash:record-movement": { input: { cashSessionId: string; type: "cash_in" | "cash_out" | "expense"; amount: number; reason: string }; output: CashSessionResult };
  "pos:get-catalog": { input: { search?: string }; output: LocalPosCatalogRow[] };
  "pos:suspended-list": { input: undefined; output: LocalSuspendedCart[] };
  "pos:suspended-save": { input: {activeSessionId?:string} & import("./suspended-carts").CartCharges & { label: string; lines: LocalSuspendedCartLine[]; customerId?: string | null; note?: string | null }; output: LocalSuspendedCart };
  "pos:suspended-delete": { input: { cartId: string }; output: { deleted: true } };
  "pos:get-payment-methods": { input: undefined; output: LocalPosPaymentMethod[] };
  "pos:get-tax-config": { input: undefined; output: { storeName?:string;receiptHeader?:string;receiptFooter?:string;enabled: boolean; rateBp: number; inclusive: boolean; loyalty: { isActive:boolean; pointValue:number; minRedeemPoints:number; maxRedeemBp:number } } };
  "pos:list-printers": { input: undefined; output: Array<{ name: string; displayName: string; isDefault: boolean }> };
  "pos:print-receipt": { input: { paperWidth: 58 | 80; printerName?: string | null }; output: { success: true } };
  "pos:checkout-intent-save": { input: { clientTxId: string; payload: Omit<LocalPosCheckoutInput, "userId" | "tenantId" | "branchId"> }; output: { saved: true } };
  "pos:checkout-intent-get": { input: undefined; output: { receipt?:{id:string;invoice:string;total:number;change:number;due:number}; clientTxId: string; payload: Omit<LocalPosCheckoutInput, "userId" | "tenantId" | "branchId"> } | null };
  "pos:checkout-intent-clear": { input: { clientTxId: string }; output: { cleared: true } };
  "pos:checkout-intent-cancel": { input: { clientTxId: string }; output: { cancelled: true } };
  "pos:checkout": { input: { sourceCartId?:string; discounts?:Record<string,string>;discount?:string;shippingFee?:number;dueAmount?:number; dueDate?:string|null; lines: Array<{ variantId: string; quantityMilli: number }>; paymentMethodId?: string; payments?: Array<{ paymentMethodId: string; amount: number; tendered: number; reference?: string | null }>; cashSessionId: string; tendered: number; note?: string | null; customerId?: string | null; redeemPoints?: number; clientTxId?: string }; output: LocalPosCheckoutResult };
  "pos:list-customers": { input: { search?: string }; output: LocalPosCustomer[] };
  "sales:list": { input: { search?: string }; output: LocalSaleHistoryRow[] };
  "sales:get": { input: { saleId:string }; output: LocalSaleDetail | null };
  "sales:print": { input:{saleId:string;paperWidth:58|80;printerName?:string|null}; output:{success:true} };
  "sales:void": { input:{saleId:string;reason:string}; output:{saleId:string;duplicate:boolean} };
  "sales:return": { input:Omit<LocalSaleReturnRequest,"tenantId"|"userId">; output:LocalSaleReturnResult };
  "customers:list": { input: { search?: string }; output: LocalCustomerRow[] };
  "customers:save": { input: { customer: LocalCustomerInput }; output: { id: string; created: boolean } };
  "customers:sales-history": { input: { customerId: string }; output: LocalCustomerSaleHistoryRow[] };
  "loyalty:memberships-list": { input: undefined; output: LocalMembership[] };
  "loyalty:membership-save": { input: { membership: { id?: string | null; name: string; minTotalSpent: number; discountBp: number; pointMultiplierBp: number; sortOrder?: number } }; output: { id: string; created: boolean } };
  "loyalty:rules-get": { input: undefined; output: LocalLoyaltyRules };
  "loyalty:rules-save": { input: { rules: LocalLoyaltyRules }; output: LocalLoyaltyRules };
  "loyalty:customer-history": { input: { customerId: string }; output: LocalLoyaltyTransaction[] };
  "loyalty:customer-redeem": { input: { id: string; customerId: string; points: number; note: string }; output: { id: string; duplicate: boolean; valueAmount: number; balanceAfter: number } };
  "products:list": { input: { search?: string; status?: "active" | "inactive" | "all" }; output: LocalProductListRow[] };
  "products:get": { input: { productId: string }; output: LocalProductListRow | null };
  "products:get-options": { input: undefined; output: LocalProductOptions };
  "products:master": {input:import("./store-tools").MasterInput;output:{id:string}};
  "profile:get": {input:undefined;output:{fullName:string;phone:string|null}};
  "profile:save": {input:import("./store-tools").ProfileInput;output:{fullName:string}};
  "products:save": { input: { product: LocalProductInput }; output: { id: string; created: boolean; variantsSaved: number } };
  "products:archive": { input: { productId: string }; output: { success: true } };
  "products:import-preview": { input: undefined; output: ProductImportPreview | null };
  "products:import-remap": { input: { mapping: ProductImportMapping }; output: ProductImportPreview };
  "products:export": { input: undefined; output: { saved: boolean } };
  "products:import": { input: { records: ProductImportRecord[] }; output: { imported: number; skipped: number; failed: Array<{ row: number; name: string; reason: string }> } };
  "inventory:list": { input: { search?: string }; output: LocalInventoryRow[] };
  "inventory:movements": { input: undefined; output: LocalInventoryMovement[] };
  "inventory:adjust": {
    input: { variantId: string; deltaMilli: number; unitCost: number; reason: string; clientTxId: string };
    output: { id: string; duplicate: boolean; quantityMilli: number };
  };
  "inventory:warehouses-list": { input: undefined; output: LocalWarehouse[] };
  "inventory:warehouse-create": { input: { code: string; name: string }; output: { id: string; created: true } };
  "inventory:warehouse-inventory": { input: { warehouseId: string; search?: string }; output: LocalWarehouseInventoryRow[] };
  "inventory:transfers-list": { input: undefined; output: LocalStockTransferSummary[] };
  "inventory:transfer-create": { input: { clientTxId: string; sourceWarehouseId: string; destinationWarehouseId: string; note?: string | null; items: Array<{ variantId: string; quantityMilli: number }> }; output: LocalStockTransfer };
  "inventory:transfer-get": { input: { transferId: string }; output: LocalStockTransfer | null };
  "inventory:transfer-dispatch": { input: { transferId: string }; output: { dispatched: true; movements: number; duplicate: boolean } };
  "inventory:transfer-receive": { input: { transferId: string; clientTxId: string; items: Array<{ transferItemId: string; quantityMilli: number }> }; output: { received: true; completed: boolean; movements: number; duplicate: boolean } };
  "inventory:transfer-cancel": { input: { transferId: string }; output: { cancelled: true; duplicate: boolean } };
  "inventory:stocktake-list": { input: undefined; output: LocalStocktakeSummary[] };
  "inventory:stocktake-cancel": { input: { stocktakeId: string }; output: { cancelled: true; duplicate: boolean } };
  "inventory:stocktake-create": { input: { note?: string | null }; output: LocalStocktake };
  "inventory:stocktake-get": { input: { stocktakeId: string }; output: LocalStocktake | null };
  "inventory:stocktake-save": { input: { stocktakeId: string; counts: Array<{ itemId: string; countedQuantityMilli: number }> }; output: { saved: number } };
  "inventory:stocktake-finalize": { input: { stocktakeId: string }; output: { completed: true; movements: number; duplicate: boolean } };
  "reports:get": { input: { startDate: string; endDate: string; branchId?: string }; output: LocalReportData };
  "receivables:list": { input: { search?: string; status?: "open" | "partial" | "paid" | "all" }; output: LocalReceivableRow[] };
  "receivables:get": { input: { receivableId: string }; output: LocalReceivableDetail | null };
  "receivables:payment-methods": { input: undefined; output: LocalReceivablePaymentMethod[] };
  "receivables:collect": { input: { receivableId: string; paymentMethodId: string; clientTxId: string; amount: number; reference?: string | null }; output: { id: string; duplicate: boolean } };

  "team:roles-list": { input: undefined; output: LocalTeamRole[] };
  "team:staff-list": { input: undefined; output: LocalTeamStaff[] };
  "branches:details":{input:undefined;output:import("./store-tools").BranchDetails};
  "branches:update":{input:import("./store-tools").BranchDetails;output:{name:string}};
  "branches:list": { input:undefined;output:Array<{id:string;code:string;name:string}> };
  "branches:create": { input:{name:string;code:string;address?:string;phone?:string};output:{id:string} };
  "branches:switch": { input:{id:string};output:DesktopCommandMap["auth:get-session"]["output"] };
  "team:branches-list": { input: undefined; output: LocalTeamBranch[] };
  "team:role-save": { input: { id?: string | null; name: string; description?: string | null; permissions: Permission[] }; output: { id: string; created: boolean } };
  "team:staff-save": { input: { id?: string | null; username: string; fullName: string; phone?: string | null; password?: string | null; roleId: string; branchIds: string[]; allBranches?: boolean; status?: "active" | "disabled" }; output: { id: string; created: boolean } };
  "suppliers:list": { input: undefined; output: LocalSupplierRow[] };
  "suppliers:save": { input: { id?: string | null; name: string; contactName?: string | null; phone?: string | null; email?: string | null; address?: string | null; paymentTermDays: number; note?: string | null }; output: { id: string; created: boolean } };
  "suppliers:archive": { input: { supplierId: string }; output: { success: true } };
  "purchases:list": { input: undefined; output: LocalPurchaseRow[] };
  "purchases:get": { input: { purchaseId: string }; output: LocalPurchaseDetail | null };
  "purchases:create": { input: { clientTxId:string; supplierId: string; receiveImmediately?:boolean; dueDate?: string | null; discountAmount: number; additionalCost: number; taxAmount: number; note?: string | null; items: Array<{ variantId: string; quantityMilli: number; unitCost: number }> }; output: { id: string; duplicate: boolean } };
  "purchases:receive": { input: { clientTxId:string; purchaseId: string; note?: string | null; items: Array<{ purchaseItemId: string; quantityMilli: number; unitCost: number }> }; output: { id: string; duplicate: boolean } };
  "purchases:pay": { input: { clientTxId:string; purchaseId: string; paymentMethodId: string; amount: number; paidAt?: string; reference?: string | null; cashSessionId?: string | null }; output: { id: string; duplicate: boolean } };
  "purchases:return": { input: { clientTxId:string; purchaseId: string; reason: string; items: Array<{ purchaseItemId: string; quantityMilli: number }> }; output: { id: string; duplicate: boolean } };
  "setup:create": {
    input: { businessName: string; ownerName: string; username: string; password: string; pin: string; branchName: string };
    output: { success: true };
  };
  "auth:recover": { input: { username: string; pin: string; newPassword: string; newPin: string }; output: { success: true } };
  "auth:login": {
    input: { username: string; password: string };
    output: { success: true; user: { id: string; username: string; fullName: string }; businessName: string; branchName: string; branchId: string };
  };
  "auth:logout": { input: undefined; output: { success: true } };
  "auth:get-session": {
    input: undefined;
    output: { authenticated: false } | { authenticated: true; user: { id: string; username: string; fullName: string }; businessName: string; branchName: string; branchId: string };
  };
}
export type DesktopCommand = keyof DesktopCommandMap;

export interface DesktopIpcInvokeEvent { sender: unknown }
export interface DesktopIpcMainPort {
  handle(channel: DesktopCommand, listener: (event: DesktopIpcInvokeEvent, input?: unknown) => Promise<unknown>): void;
  removeHandler(channel: DesktopCommand): void;
}
export type DesktopCommandHandlers = {
  [K in DesktopCommand]: (
    input: DesktopCommandMap[K]["input"],
    event: DesktopIpcInvokeEvent,
  ) => Promise<DesktopCommandMap[K]["output"]> | DesktopCommandMap[K]["output"];
};

/** Register allowlisted commands and reject untrusted senders or payloads. */
export function registerDesktopIpc(
  ipc: DesktopIpcMainPort,
  handlers: DesktopCommandHandlers,
  isTrustedSender: (sender: unknown) => boolean,
): () => void {
  const channels = Object.keys(handlers) as DesktopCommand[];
  for (const channel of channels) {
    ipc.handle(channel, async (event, input) => {
      if (!isTrustedSender(event.sender)) throw new Error("Permintaan IPC ditolak: sumber tidak tepercaya.");
      if ((channel === "app:export-diagnostics" || channel === "profile:get" || channel === "app:get-version" || channel === "database:get-status" || channel === "database:backup" || channel === "database:restore" ||
           channel === "setup:get-status" || channel === "dashboard:get-summary" || channel === "settings:business-get" || channel === "settings:payments-list" ||
           channel === "products:get-options" || channel === "products:import-preview" || channel === "products:export" || channel === "cash:get-session" ||
           channel === "inventory:movements" || channel === "inventory:stocktake-list" || channel === "inventory:warehouses-list" || channel === "inventory:transfers-list" || channel === "team:roles-list" || channel === "team:staff-list" || channel === "branches:details" || channel === "branches:list" || channel === "team:branches-list" || channel === "suppliers:list" ||
           channel === "purchases:list" || channel === "loyalty:memberships-list" || channel === "loyalty:rules-get" || channel === "pos:get-payment-methods" || channel === "pos:suspended-list" ||
           channel === "pos:get-tax-config" || channel === "pos:list-printers" || channel === "receivables:payment-methods" || channel === "auth:logout" ||
           channel === "auth:get-session") && input !== undefined) {
        throw new Error("Permintaan IPC ditolak: payload tidak diizinkan.");
      }
      return handlers[channel](input as never, event);
    });
  }
  return () => { for (const channel of channels) ipc.removeHandler(channel); };
}
