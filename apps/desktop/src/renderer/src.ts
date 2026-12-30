import type {ActiveCart,DesktopCommandMap} from "../../../../packages/database/src/desktop-ipc";
type RecoveredReceipt={id:string;invoice:string;total:number;change:number;due:number};
import {parseDiscount,refundShare} from "../../../../packages/domain/src/offline-pricing";
import JsBarcode from "jsbarcode";
import { generateInternalEan13 } from "../../../../src/features/barcode/barcode";
import type {MasterInput,ProfileInput} from "../../../../packages/database/src/store-tools";
import { computeDiscount, computeCart, resolveUnitPrice, type PricedVariant } from "../../../../packages/domain/src/pricing";
import type { Permission } from "../../../../packages/domain/src/permissions";
export {};
declare const __BIZNI_BUILD__: string;

interface BizniAppVersion { version: string; platform: string }
interface BizniDatabaseStatus { ready: boolean; schemaVersion: number }
interface BusinessSettings { allowNegativeStock?:boolean;receiptHeader?:string;receiptFooter?:string;barcodePrefix?:string;barcodeFormat?:string; businessName:string; storeName:string; address:string|null; whatsapp:string|null; email:string|null; taxEnabled:boolean; taxRateBp:number; taxInclusive:boolean; taxLabel:string; invoicePrefix:string; invoiceReset:"daily"|"monthly"|"yearly"|"never"; allowCreditSales:boolean; maxCashierDiscountBp:number }
interface ManagedPaymentMethod {id:string;name:string;type:"cash"|"transfer"|"qris"|"ewallet"|"card";accountInfo:string|null;isActive:boolean;sortOrder:number}
interface BizniDashboardSummary {
  week:Awaited<ReturnType<typeof import("../../../../packages/database/src/store-tools").dashboardWeek>>;
  todaySales: number; todayTransactions: number; activeProducts: number; lowStockVariants: number;
  recentSales: Array<{ invoiceNumber: string; grandTotal: number; createdAt: string; status: string }>;
}
interface BizniUser { id: string; username: string; fullName: string }
type BizniSession =
  | { authenticated: false }
  | { authenticated: true; user: BizniUser; businessName: string; branchName: string; branchId: string };
interface PosSuspendedCart {discount?:string;shippingFee?:number;discounts?:Record<string,string>; id:string; label:string; lines:Array<{variantId:string;quantityMilli:number}>; customerId:string|null; note:string|null; createdAt:string; updatedAt:string }
interface PosCatalogRow {
  variantId: string; productName: string; variantName: string; sku: string; barcode: string | null;
  sellPrice: number; branchPrice: number | null; costPrice: number; wholesalePrice: number | null;
  wholesaleMinQtyMilli: number | null; memberPrice: number | null; quantityMilli: number;
  minStockMilli: number; trackStock: boolean; allowDecimal: boolean; available: boolean;
}
interface PosTaxConfig { allowNegativeStock:boolean; storeName?:string;receiptHeader?:string;receiptFooter?:string; enabled: boolean; rateBp: number; inclusive: boolean; loyalty: {isActive:boolean;pointValue:number;minRedeemPoints:number;maxRedeemBp:number} }
interface PosCashSession { id: string; openingCash: number; openedAt: string }
interface CashMovementHistoryRow { id:string; type:"cash_in"|"cash_out"|"expense"; amount:number; reason:string; createdBy:string; createdByName:string; createdAt:string }
interface CashSessionHistoryRow { id:string; branchId:string; branchName:string; cashierId:string; cashierName:string; openedAt:string; closedAt:string|null; openingCash:number; cashSales:number; cashIn:number; cashOut:number; expenses:number; expectedCash:number|null; countedCash:number|null; difference:number|null; note:string|null; reviewId:string|null; reviewedAt:string|null; reviewedBy:string|null; reviewerName:string|null; reviewNote:string|null }
interface PosPaymentMethod { id: string; name: string; type: "cash" | "transfer" | "qris" | "ewallet" | "card" }
interface PosCustomer { id: string; name: string; whatsapp: string | null; isMember: boolean }
interface PosCheckoutResult { saleId: string; invoiceNumber: string; grandTotal: number; paidAmount: number; changeAmount: number; duplicate: boolean; pointsRedeemed:number; loyaltyDiscount:number }
interface SaleDetail extends SaleHistoryRow { branchName:string; note:string|null; subtotal:number; itemDiscountTotal:number; transactionDiscount:number; taxAmount:number; shippingFee:number; payments:Array<{id:string;methodName:string;type:string;amount:number;reference:string|null;createdAt:string}>; items:Array<{id:string;productName:string;variantName:string;sku:string;quantityMilli:number;unitPrice:number;discountAmount:number;lineTotal:number;returnedQuantityMilli:number}> }
interface SaleHistoryRow { id:string; invoiceNumber:string; createdAt:string; customerName:string|null; cashierName:string; status:"completed"|"voided"|"partially_returned"|"returned"; paymentStatus:"paid"|"partial"|"unpaid"; grandTotal:number; paidAmount:number; dueAmount:number; itemCount:number }
interface InventoryRow {
  variantId: string; productId: string; productName: string; variantName: string; sku: string;
  barcode: string | null; unitName: string | null; costPrice: number; sellPrice: number;
  quantityMilli: number; minStockMilli: number; trackStock: boolean;
}
interface InventoryMovement {
  id: string; variantId: string; productName: string; sku: string; movementType: string;
  quantityMilli: number; balanceAfterMilli: number | null; note: string | null; createdAt: string;
}
interface WarehouseRow { id:string; code:string; name:string; isDefault:boolean; status:"active"|"inactive" }
interface WarehouseInventoryRow { variantId:string; productName:string; variantName:string; sku:string; unitName:string|null; quantityMilli:number; trackStock:boolean }
interface StockTransferItem { id:string; variantId:string; productName:string; variantName:string; sku:string; unitName:string|null; quantityMilli:number; receivedQuantityMilli:number }
interface StockTransfer {
  id:string; status:"draft"|"in_transit"|"completed"|"cancelled"; sourceWarehouseId:string; sourceWarehouseName:string;
  destinationWarehouseId:string; destinationWarehouseName:string; note:string|null; createdAt:string;
  dispatchedAt:string|null; completedAt:string|null; items:StockTransferItem[];
}
interface StockTransferSummary {
  id:string; status:"draft"|"in_transit"|"completed"|"cancelled"; sourceWarehouseName:string;
  destinationWarehouseName:string; createdAt:string; itemCount:number; receivedItems:number;
}
interface ReceivableRow {id:string;invoiceNumber:string;customerName:string;branchName:string;originalAmount:number;paidAmount:number;balance:number;status:"open"|"partial"|"paid";dueDate:string|null;createdAt:string;paymentCount:number}
interface ReceivablePaymentMethod {id:string;name:string;type:string}
interface ReceivableDetail extends ReceivableRow {customerWhatsapp:string|null;payments:Array<{id:string;amount:number;reference:string|null;paidAt:string;methodName:string;createdByName:string}>}
type ReportData = import("../../../../packages/database/src/reports").LocalReportData;
interface TeamRole {id:string;code:string;name:string;description:string|null;isSystem:boolean;permissions:Permission[];memberCount:number}
interface TeamStaff {id:string;username:string;fullName:string;phone:string|null;status:"active"|"disabled";roleId:string;roleName:string;allBranches:boolean;branchIds:string[];createdAt:string;lastLoginAt:string|null}
interface TeamBranch {id:string;code:string;name:string;status:"active"|"inactive"}
interface SupplierRow {
  id: string; name: string; contactName: string | null; phone: string | null;
  email: string | null; address: string | null; paymentTermDays: number; note: string | null;
}
interface PurchaseRow {
  id: string; poNumber: string; supplierId: string; supplierName: string; status: string;
  orderDate: string; dueDate: string | null; grandTotal: number; paidAmount: number;
  returnedAmount: number; paymentStatus: string; itemCount: number; orderedQuantityMilli: number; receivedQuantityMilli: number;
}
interface PurchaseDetail extends PurchaseRow {
  branchId: string; warehouseId: string; note: string | null;
  items: Array<{ id: string; variantId: string; productName: string; variantName: string;
    sku: string; unitName: string | null; quantityMilli: number; receivedQuantityMilli: number; returnedQuantityMilli: number;
    unitCost: number; discountAmount: number; lineTotal: number }>;
}
interface CustomerRow { id:string; name:string; whatsapp:string|null; email:string|null; address:string|null; memberNumber:string|null; membershipId:string|null; membershipName:string|null; isMember:boolean; pointsBalance:number; totalSpent:number; creditLimit:number|null; note:string|null; }
interface MembershipRow { id:string; name:string; minTotalSpent:number; discountBp:number; pointMultiplierBp:number; sortOrder:number; customerCount:number; }
interface LoyaltyRules { isActive:boolean; spendPerPoint:number; pointValue:number; minRedeemPoints:number; maxRedeemBp:number; expiryDays:number|null; }
interface LoyaltyTransaction { id:string; type:"earn"|"redeem"|"expire"|"adjust"|"reverse"; points:number; balanceAfter:number; saleId:string|null; note:string|null; createdByName:string|null; createdAt:string; }
interface CustomerSaleHistoryRow { id:string; invoiceNumber:string; branchName:string; createdAt:string; status:"completed"|"voided"|"partially_returned"|"returned"; paymentStatus:"paid"|"partial"|"unpaid"; grandTotal:number; paidAmount:number; dueAmount:number; }
interface ProductVariant {
  id?: string | null; sku: string; name: string; costPrice: number; sellPrice: number;
  wholesalePrice: number | null; wholesaleMinQtyMilli: number | null; memberPrice: number | null;
  minStockMilli: number; barcode: string | null; alternateBarcodes?:string[]; barcodeFormat: string | null;
  stockMilli: number; status: "active" | "inactive";
}
interface ProductRow {
  id: string; name: string; description: string | null; categoryId: string | null; categoryName: string | null;
  brandId: string | null; unitId: string | null; trackStock: boolean; status: "active" | "inactive";
  variants: ProductVariant[];
}
interface ProductOptions {barcodePrefix?:string;barcodeFormat?:string;
  categories: Array<{ id: string; name: string }>;
  brands: Array<{ id: string; name: string }>;
  units: Array<{ id: string; name: string; allowDecimal: boolean }>;
}
interface ProductSaveInput {
  id?: string | null; name: string; description: string | null; categoryId: string | null;
  brandId: string | null; unitId: string | null; trackStock: boolean; status: "active" | "inactive";
  variants: Array<{
    id?: string | null; sku: string; name: string; costPrice: number; sellPrice: number;
    wholesalePrice: number | null; wholesaleMinQtyMilli: number | null; memberPrice: number | null;
    minStockMilli: number; barcode: string | null; alternateBarcodes?:string[]; barcodeFormat: string;
    initialStockMilli: number | null; status: "active" | "inactive";
  }>;
}
interface ProductImportRecord {
  sourceRow: number; sku: string; barcode: string | null; alternateBarcode: string | null;
  name: string; costPrice: number; sellPrice: number; stockMilli: number | null;
  unit: string | null; category: string | null; variantName: string; warnings: string[]; errors: string[];
}
interface ProductImportPreview {
  source: "sid-retail" | "generic"; headers: string[]; mapping: Record<string, string>; records: ProductImportRecord[];
  totalRows: number; validRows: number; invalidRows: number; duplicateBarcodes: string[]; duplicateSkus: string[];
}
declare global {
  interface Window {
    bizni: {
      exportDiagnostics(): Promise<boolean>;
      getVersion(): Promise<BizniAppVersion>;
      getDatabaseStatus(): Promise<BizniDatabaseStatus>;
      shopLan(input:import("../../../../packages/database/src/shop-lan").LanAction):Promise<import("../../../../packages/database/src/shop-lan").LanResult>;
      shopLicense(input:"status"|"import"):Promise<import("../../../../packages/database/src/offline-license").LicenseStatus>;
      dailyBackup(action: import("../../../../packages/database/src/daily-backup").BackupAction): Promise<import("../../../../packages/database/src/daily-backup").BackupStatus>;
      backupDatabase(): Promise<{ saved: boolean; schemaVersion: number }>;
      restoreDatabase(): Promise<{ restored: boolean; schemaVersion: number }>;
      getSetupStatus(): Promise<{ initialized: boolean }>;
      getBusinessSettings(): Promise<BusinessSettings>;
      saveBusinessSettings(input:{settings:BusinessSettings}):Promise<BusinessSettings>;
      listManagedPaymentMethods():Promise<ManagedPaymentMethod[]>;
      saveManagedPaymentMethod(input:{method:{id?:string|null;name:string;type:ManagedPaymentMethod["type"];accountInfo?:string|null;isActive:boolean}}):Promise<ManagedPaymentMethod>;
      getDashboardSummary(): Promise<BizniDashboardSummary>;
      getCashSession(): Promise<PosCashSession | null>;
      listCashSessionHistory(input?: { startDate?: string; endDate?: string }): Promise<CashSessionHistoryRow[]>;
      listCashSessionMovements(input: { cashSessionId: string }): Promise<CashMovementHistoryRow[]>;
      reviewCashReconciliation(input: { cashSessionId: string; note: string }): Promise<{ id: string; duplicate: boolean }>;
      openCashSession(input: { openingCash: number; note?: string | null }): Promise<{ id: string; duplicate: boolean }>;
      closeCashSession(input: { cashSessionId: string; countedCash: number; note?: string | null }): Promise<{ id: string; expectedCash?: number; duplicate: boolean }>;
      recordCashMovement(input: { cashSessionId: string; type: "cash_in" | "cash_out" | "expense"; amount: number; reason: string }): Promise<{ id: string; duplicate: boolean }>;
      getPosCatalog(input: { search?: string }): Promise<PosCatalogRow[]>;
      listSuspendedCarts(): Promise<PosSuspendedCart[]>;
      activeCart(input:DesktopCommandMap["pos:active-cart"]["input"]):Promise<ActiveCart|null>;
      saveSuspendedCart(input:{activeSessionId?:string;discount?:string;shippingFee?:number;discounts?:Record<string,string>;label:string;lines:Array<{variantId:string;quantityMilli:number}>;customerId?:string|null;note?:string|null}):Promise<PosSuspendedCart>;
      deleteSuspendedCart(input:{cartId:string}):Promise<{deleted:true}>;
      getPosPaymentMethods(): Promise<PosPaymentMethod[]>;
      listPosCustomers(input: { search?: string }): Promise<PosCustomer[]>;
      listSales(input: { search?: string }): Promise<SaleHistoryRow[]>;
      getSale(input:{saleId:string}):Promise<SaleDetail|null>;
      voidSale(input:{saleId:string;reason:string}):Promise<{saleId:string;duplicate:boolean}>;
      returnSale(input:{id:string;saleId:string;refundMethodId?:string|null;reason:string;restock:boolean;createdAt:string;items:Array<{saleItemId:string;quantityMilli:number}>}):Promise<{id:string;returnNumber:string;refundAmount:number;duplicate:boolean}>;
      printSale(input:{saleId:string;paperWidth:58|80;printerName?:string|null}):Promise<{success:true}>;
      getPosTaxConfig(): Promise<PosTaxConfig>;
      listPrinters(): Promise<Array<{ name: string; displayName: string; isDefault: boolean }>>;
      printReceipt(input: { paperWidth: 58 | 80; printerName?: string | null }): Promise<{ success: true }>;
      savePendingCheckout(input:{clientTxId:string;payload:Parameters<typeof window.bizni.checkoutPos>[0]}):Promise<{saved:true}>;
      getPendingCheckout():Promise<{receipt?:RecoveredReceipt;clientTxId:string;payload:Parameters<typeof window.bizni.checkoutPos>[0]}|null>;
      clearPendingCheckout(input:{clientTxId:string}):Promise<{cleared:true}>;
      cancelPendingCheckout(input:{clientTxId:string}):Promise<{cancelled:true}>;
      checkoutPos(input: { sourceCartId?:string; discounts?:Record<string,string>;discount?:string;shippingFee?:number;dueAmount?:number; dueDate?:string|null; lines: Array<{ variantId: string; quantityMilli: number }>; paymentMethodId?: string; cashSessionId: string; tendered?: number; payments?: Array<{paymentMethodId:string;amount:number;tendered:number}>; note?: string | null; customerId?: string | null; redeemPoints?:number; clientTxId?:string }): Promise<PosCheckoutResult>;
      listCustomers(input: { search?: string }): Promise<CustomerRow[]>;
      saveCustomer(input: { customer: { id?: string|null; name:string; whatsapp?:string|null; email?:string|null; address?:string|null; memberNumber?:string|null; membershipId?:string|null; isMember?:boolean; creditLimit?:number|null; note?:string|null } }): Promise<{id:string;created:boolean}>;
      getCustomerSalesHistory(input:{customerId:string}):Promise<CustomerSaleHistoryRow[]>;
      listMemberships():Promise<MembershipRow[]>;
      saveMembership(input:{membership:{id?:string|null;name:string;minTotalSpent:number;discountBp:number;pointMultiplierBp:number;sortOrder?:number}}):Promise<{id:string;created:boolean}>;
      getLoyaltyRules():Promise<LoyaltyRules>;
      saveLoyaltyRules(input:{rules:LoyaltyRules}):Promise<LoyaltyRules>;
      getCustomerLoyaltyHistory(input:{customerId:string}):Promise<LoyaltyTransaction[]>;
      redeemCustomerPoints(input:{id:string;customerId:string;points:number;note:string}):Promise<{id:string;duplicate:boolean;valueAmount:number;balanceAfter:number}>;
      listProducts(input: { search?: string; status?: "active" | "inactive" | "all" }): Promise<ProductRow[]>;
      getProduct(input: { productId: string }): Promise<ProductRow | null>;
      getProductOptions(): Promise<ProductOptions>;
      saveMaster(input:MasterInput):Promise<{id:string}>;
      getProfile():Promise<{fullName:string;phone:string|null}>;
      saveProfile(input:ProfileInput):Promise<{fullName:string}>;
      saveProduct(input: { product: ProductSaveInput }): Promise<{ id: string; created: boolean; variantsSaved: number }>;
      archiveProduct(input: { productId: string }): Promise<{ success: true }>;
      previewProductImport(): Promise<ProductImportPreview | null>;
      remapProductImport(input: { mapping: Record<string, string | null> }): Promise<ProductImportPreview>;
      exportProducts(): Promise<{ saved: boolean }>;
      importProducts(input: { records: ProductImportRecord[] }): Promise<{ imported: number; skipped: number; failed: Array<{ row: number; name: string; reason: string }> }>;
      listInventory(input: { search?: string }): Promise<InventoryRow[]>;
      getInventoryMovements(): Promise<InventoryMovement[]>;
      listWarehouses(): Promise<WarehouseRow[]>;
      createWarehouse(input:{code:string;name:string}):Promise<{id:string;created:true}>;
      getWarehouseInventory(input:{warehouseId:string;search?:string}):Promise<WarehouseInventoryRow[]>;
      listStockTransfers():Promise<StockTransferSummary[]>;
      createStockTransfer(input:{clientTxId:string;sourceWarehouseId:string;destinationWarehouseId:string;note?:string|null;items:Array<{variantId:string;quantityMilli:number}>}):Promise<StockTransfer>;
      getStockTransfer(input:{transferId:string}):Promise<StockTransfer|null>;
      dispatchStockTransfer(input:{transferId:string}):Promise<{dispatched:true;movements:number;duplicate:boolean}>;
      receiveStockTransfer(input:{transferId:string;clientTxId:string;items:Array<{transferItemId:string;quantityMilli:number}>}):Promise<{received:true;completed:boolean;movements:number;duplicate:boolean}>;
      cancelStockTransfer(input:{transferId:string}):Promise<{cancelled:true;duplicate:boolean}>;
      listStocktakes(): Promise<Array<{ id: string; status: "draft" | "completed" | "cancelled"; createdAt: string; itemCount: number; countedItems: number }>>;
      cancelStocktake(input: { stocktakeId: string }): Promise<{ cancelled: true; duplicate: boolean }>;
      createStocktake(input: { note?: string | null }): Promise<{ id: string; status: "draft" | "completed" | "cancelled"; warehouseId: string; createdAt: string; items: Array<{ id: string; variantId: string; productName: string; variantName: string; sku: string; unitName: string | null; expectedQuantityMilli: number; countedQuantityMilli: number | null }> }>;
      getStocktake(input: { stocktakeId: string }): Promise<{ id: string; status: "draft" | "completed" | "cancelled"; warehouseId: string; createdAt: string; items: Array<{ id: string; variantId: string; productName: string; variantName: string; sku: string; unitName: string | null; expectedQuantityMilli: number; countedQuantityMilli: number | null }> } | null>;
      saveStocktake(input: { stocktakeId: string; counts: Array<{ itemId: string; countedQuantityMilli: number }> }): Promise<{ saved: number }>;
      finalizeStocktake(input: { stocktakeId: string }): Promise<{ completed: true; movements: number; duplicate: boolean }>;
      adjustInventory(input: { variantId: string; deltaMilli: number; unitCost: number; reason: string; clientTxId: string }): Promise<{ id: string; duplicate: boolean; quantityMilli: number }>;
      getReports(input:{startDate:string;endDate:string;branchId?:string}):Promise<ReportData>;
      listReceivables(input:{search?:string;status?:"open"|"partial"|"paid"|"all"}):Promise<ReceivableRow[]>;
      getReceivable(input:{receivableId:string}):Promise<ReceivableDetail|null>;
      listReceivablePaymentMethods():Promise<ReceivablePaymentMethod[]>;
      collectReceivable(input:{receivableId:string;paymentMethodId:string;clientTxId:string;amount:number;reference?:string|null}):Promise<{id:string;duplicate:boolean}>;

      listTeamRoles():Promise<TeamRole[]>;
      listTeamStaff():Promise<TeamStaff[]>;
      branchDetails():Promise<import("../../../../packages/database/src/store-tools").BranchDetails>;
      updateBranch(input:import("../../../../packages/database/src/store-tools").BranchDetails):Promise<{name:string}>;
      listBranches():Promise<Array<{id:string;code:string;name:string}>>;
      createBranch(input:{code:string;name:string;address?:string;phone?:string}):Promise<{id:string}>;
      switchBranch(input:{id:string}):Promise<BizniSession>;
      listTeamBranches():Promise<TeamBranch[]>;
      saveTeamRole(input:{id?:string|null;name:string;description?:string|null;permissions:Permission[]}):Promise<{id:string;created:boolean}>;
      saveTeamStaff(input:{id?:string|null;username:string;fullName:string;phone?:string|null;password?:string|null;roleId:string;branchIds:string[];allBranches?:boolean;status?:"active"|"disabled"}):Promise<{id:string;created:boolean}>;
      listSuppliers(): Promise<SupplierRow[]>;
      saveSupplier(input: { id?: string | null; name: string; contactName?: string | null; phone?: string | null; email?: string | null; address?: string | null; paymentTermDays: number; note?: string | null }): Promise<{ id: string; created: boolean }>;
      archiveSupplier(input: { supplierId: string }): Promise<{ success: true }>;
      listPurchases(): Promise<PurchaseRow[]>;
      getPurchase(input: { purchaseId: string }): Promise<PurchaseDetail | null>;
      createPurchase(input: { clientTxId:string; supplierId: string; receiveImmediately?:boolean; dueDate?: string | null; discountAmount: number; additionalCost: number; taxAmount: number; note?: string | null; items: Array<{ variantId: string; quantityMilli: number; unitCost: number }> }): Promise<{ id: string; duplicate: boolean }>;
      receivePurchase(input: { clientTxId:string; purchaseId: string; note?: string | null; items: Array<{ purchaseItemId: string; quantityMilli: number; unitCost: number }> }): Promise<{ id: string; duplicate: boolean }>;
      payPurchase(input: { clientTxId:string; purchaseId: string; paymentMethodId: string; amount: number; paidAt?: string; reference?: string | null; cashSessionId?:string|null }): Promise<{ id: string; duplicate: boolean }>;
      returnPurchase(input: { clientTxId:string; purchaseId: string; reason: string; items: Array<{ purchaseItemId: string; quantityMilli: number }> }): Promise<{ id: string; duplicate: boolean }>;
      createBusiness(input: { businessName: string; ownerName: string; username: string; password: string; pin: string; branchName: string }): Promise<{ success: true }>;
      login(input: { username: string; password: string }): Promise<{ success: true; user: BizniUser; businessName: string; branchName: string; branchId: string }>;
      recoverAccount(input: { username: string; pin: string; newPassword: string; newPin: string }): Promise<{ success: true }>;
      logout(): Promise<{ success: true }>;
      getSession(): Promise<BizniSession>;
    };
  }
}
const appRoot = document.querySelector<HTMLElement>("#app");
const version = document.querySelector<HTMLElement>("#version");

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character] ?? character);
}
function showMessage(message: string, kind: "error" | "success" = "error"): void {
  const element = document.querySelector<HTMLElement>("#form-message");
  if (element) { element.textContent = message; element.className = `message ${kind}`; }
}
interface BizniBranding { primary: string; accent: string; logo: string | null }
interface BizniPrintSettings { paperWidth: 58 | 80; printerName: string }
const BRANDING_KEY = "bizni.branding.v1";
const PRINT_KEY = "bizni.print.v1";
function readPrintSettings(): BizniPrintSettings {
  try { const v = JSON.parse(localStorage.getItem(PRINT_KEY) ?? "null") as Partial<BizniPrintSettings> | null; return { paperWidth: v?.paperWidth === 58 ? 58 : 80, printerName: typeof v?.printerName === "string" ? v.printerName : "" }; }
  catch { return { paperWidth: 80, printerName: "" }; }
}
function readBranding(): BizniBranding {
  try {
    const value = JSON.parse(localStorage.getItem(BRANDING_KEY) ?? "null") as Partial<BizniBranding> | null;
    return {
      primary: /^#[0-9a-f]{6}$/i.test(value?.primary ?? "") ? value!.primary! : "#b91f27",
      accent: /^#[0-9a-f]{6}$/i.test(value?.accent ?? "") ? value!.accent! : "#f4c84a",
      logo: typeof value?.logo === "string" && value.logo.startsWith("data:image/") ? value.logo : null,
    };
  } catch { return { primary: "#b91f27", accent: "#f4c84a", logo: null }; }
}
function applyBranding(): void {
  const branding = readBranding();
  document.documentElement.style.setProperty("--brand-primary", branding.primary);
  document.documentElement.style.setProperty("--brand-accent", branding.accent);
  const mark = document.querySelector<HTMLElement>(".brand-mark");
  if (mark) mark.innerHTML = branding.logo
    ? `<img src="${branding.logo}" alt="Logo usaha" />`
    : "B";
}
const rupiahFormatter = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });
const stockFormatter = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 3 });
function moneyFormat(value: number): string {
  return rupiahFormatter.format(value);
}
function quantityFormat(valueMilli: number): string {
  return stockFormatter.format(valueMilli / 1000);
}
function parseMoney(value: string, label: string): number {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 0) throw new Error(label + " harus berupa angka rupiah bulat.");
  return parsed;
}
function parseQuantity(value: string, label: string): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1_000_000) throw new Error(label + " tidak valid.");
  return Math.round(parsed * 1000);
}
function parsePurchaseQuantity(value:string,allowZero=false):number {
  const parsed=Number(value);
  const milli=Math.round(parsed*1000);
  if(!value.trim() || !Number.isFinite(parsed) || parsed<0 || (!allowZero && parsed===0) || parsed>1_000_000 || !Number.isSafeInteger(milli) || Math.abs(parsed*1000-milli)>1e-6)
    throw new Error("Jumlah barang harus valid, maksimal 3 angka desimal.");
  return milli;
}
function renderSetup(): void {
  hideWorkspaceNavigation();
  if (!appRoot) return;
  appRoot.innerHTML = `
    <div class="auth-screen"><div class="auth-content">
    <p class="eyebrow">PERSIAPAN AWAL</p><h1>Mulai kelola usaha dengan Bizni.</h1>
    <p class="description">Buat profil usaha dan akun pemilik. Data disimpan di perangkat ini, tanpa perlu internet.</p>
    <form id="setup-form" class="panel">
      <label>Nama usaha<input name="businessName" required minlength="2" maxlength="120" autocomplete="organization" placeholder="Contoh: Toko Berkah" /></label>
      <label>Nama pemilik<input name="ownerName" required minlength="2" maxlength="120" autocomplete="name" /></label>
      <label>Username<input name="username" required minlength="3" maxlength="60" autocomplete="username" /></label>
      <label>Kata sandi<input name="password" type="password" required minlength="8" maxlength="256" autocomplete="new-password" /></label>
      <label>PIN pemulihan (6 digit)<input name="pin" type="password" required inputmode="numeric" pattern="[0-9]{6}" minlength="6" maxlength="6" autocomplete="off" /></label>
      <p class="description">Bizni akan membuat file pemulihan darurat. Simpan file tersebut di tempat aman, terpisah dari komputer ini.</p>
      <label>Nama cabang utama<input name="branchName" required minlength="2" maxlength="120" value="Toko Utama" /></label>
      <p id="form-message" class="message" role="alert"></p><button type="submit">Buat usaha</button>
    </form><button id="join-lan" class="secondary" type="button">Kirim pesanan lewat LAN</button></div></div>`;
  document.querySelector<HTMLButtonElement>("#join-lan")!.onclick=()=>void openCompanion();
  document.querySelector<HTMLFormElement>("#setup-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement; const data = new FormData(form);
    const button = form.querySelector<HTMLButtonElement>("button");
    if (button) { button.disabled = true; button.textContent = "Menyiapkan…"; }
    try {
      await window.bizni.createBusiness({
        businessName: String(data.get("businessName") ?? ""), ownerName: String(data.get("ownerName") ?? ""),
        username: String(data.get("username") ?? ""), password: String(data.get("password") ?? ""),
        pin: String(data.get("pin") ?? ""), branchName: String(data.get("branchName") ?? ""),
      });
      renderLogin("Usaha berhasil dibuat. Silakan masuk menggunakan akun pemilik.");
    } catch (error) {
      showMessage(error instanceof Error ? error.message : "Setup usaha gagal.");
      if (button) { button.disabled = false; button.textContent = "Buat usaha"; }
    }
  });
}
function renderLogin(info = ""): void {
  hideWorkspaceNavigation();
  if (!appRoot) return;
  appRoot.innerHTML = `
    <div class="auth-screen"><div class="auth-content">
    <p class="eyebrow">MASUK KE BIZNI</p><h1>Selamat datang kembali.</h1>
    <p class="description">Masuk menggunakan akun lokal yang terdaftar di perangkat ini.</p>
    <form id="login-form" class="panel">
      <label>Username<input name="username" required minlength="3" maxlength="60" autocomplete="username" /></label>
      <label>Kata sandi<input name="password" type="password" required maxlength="256" autocomplete="current-password" /></label>
      <p id="form-message" class="message ${info ? "success" : ""}" role="status">${escapeHtml(info)}</p><button type="submit">Masuk</button>
      <button id="recover-account" type="button" class="secondary">Lupa kata sandi?</button>
    </form><button id="join-lan" class="secondary" type="button">Kirim pesanan lewat LAN</button></div></div>`;
  document.querySelector<HTMLButtonElement>("#join-lan")!.onclick=()=>void openCompanion();
  document.querySelector<HTMLButtonElement>("#recover-account")?.addEventListener("click", () => renderRecovery());
  document.querySelector<HTMLFormElement>("#login-form")?.addEventListener("submit", async (event) => {
    event.preventDefault(); const form = event.currentTarget as HTMLFormElement; const data = new FormData(form);
    const button = form.querySelector<HTMLButtonElement>("button");
    if (button) { button.disabled = true; button.textContent = "Memeriksa…"; }
    try {
      const result = await window.bizni.login({ username: String(data.get("username") ?? ""), password: String(data.get("password") ?? "") });
      await enterWorkspace({ authenticated: true, user: result.user, businessName: result.businessName, branchName: result.branchName, branchId: result.branchId });
    } catch (error) {
      showMessage(error instanceof Error ? error.message : "Login gagal.");
      if (button) { button.disabled = false; button.textContent = "Masuk"; }
    }
  });
}

function renderRecovery(): void {
  hideWorkspaceNavigation();
  if (!appRoot) return;
  appRoot.innerHTML = `
    <div class="auth-screen"><div class="auth-content">
    <p class="eyebrow">PEMULIHAN AKUN OFFLINE</p><h1>Atur ulang akses Bizni.</h1>
    <p class="description">Siapkan file pemulihan darurat yang dibuat saat setup, PIN pemulihan 6 digit, kata sandi baru, dan PIN baru. File pemulihan akan dipilih melalui jendela file Windows.</p>
    <form id="recovery-form" class="panel">
      <label>Username<input name="username" required minlength="3" maxlength="60" autocomplete="username" /></label>
      <label>PIN pemulihan saat ini<input name="pin" type="password" required inputmode="numeric" pattern="[0-9]{6}" minlength="6" maxlength="6" autocomplete="off" /></label>
      <label>Kata sandi baru<input name="newPassword" type="password" required minlength="8" maxlength="256" autocomplete="new-password" /></label>
      <label>PIN baru (6 digit)<input name="newPin" type="password" required inputmode="numeric" pattern="[0-9]{6}" minlength="6" maxlength="6" autocomplete="off" /></label>
      <p id="form-message" class="message" role="alert"></p>
      <button type="submit">Verifikasi dan pulihkan akun</button>
      <button id="back-login" type="button" class="secondary">Kembali ke login</button>
    </form></div></div>`;
  document.querySelector<HTMLButtonElement>("#back-login")?.addEventListener("click", () => renderLogin());
  document.querySelector<HTMLFormElement>("#recovery-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const data = new FormData(form);
    const button = form.querySelector<HTMLButtonElement>('button[type="submit"]');
    if (button) { button.disabled = true; button.textContent = "Memverifikasi…"; }
    try {
      await window.bizni.recoverAccount({
        username: String(data.get("username") ?? ""),
        pin: String(data.get("pin") ?? ""),
        newPassword: String(data.get("newPassword") ?? ""),
        newPin: String(data.get("newPin") ?? ""),
      });
      renderLogin("Pemulihan berhasil. File pemulihan baru sudah disimpan; gunakan kata sandi baru untuk masuk.");
    } catch (error) {
      showMessage(error instanceof Error ? error.message : "Pemulihan akun gagal.");
      if (button) { button.disabled = false; button.textContent = "Verifikasi dan pulihkan akun"; }
    }
  });
}
function toolDialog(title:string, html:string){
 const d=document.createElement("dialog");
 d.className="store-dialog";
 d.innerHTML=`<div class="section-heading"><h2>${escapeHtml(title)}</h2><button class="secondary" data-close>Tutup</button></div>${html}<p role="alert" class="message error"></p>`;
 document.body.append(d);
 d.querySelector<HTMLButtonElement>("[data-close]")!.onclick=()=>d.close();
 d.onclose=()=>d.remove();
 d.addEventListener("keydown",e=>e.stopPropagation());
 d.showModal();
 return d;
}
const toolError=(d:HTMLDialogElement,e:unknown)=>{d.querySelector('[role=alert]')!.textContent=e instanceof Error?e.message:String(e)};
async function openNetwork(){
 const d=toolDialog("Jaringan & lisensi",`<section class="lan-panel">
 <h3>Komputer pusat</h3><p class="muted">Perangkat dengan file koneksi dapat melihat stok dan harga cabang ini serta mengirim keranjang. Pembayaran tetap di kasir pusat.</p>
 <label>Alamat jaringan lokal<select id="lan-ip"></select></label>
 <p id="lan-status" role="status"></p>
 <div class="row-actions"><button id="lan-toggle" disabled>Mulai pusat LAN</button><button id="lan-export" class="secondary" disabled>Simpan file koneksi</button></div>
 <p class="muted">Bagikan file hanya ke perangkat tepercaya. Akses berakhir setelah 12 jam, saat pusat dihentikan, pengguna keluar, atau cabang berubah. Ambil pesanan melalui Kasir → Ambil tersimpan.</p>
 <button class="secondary" id="lan-join">Hubungkan ke pusat lain</button>
 <h3>Lisensi desktop</h3><p id="license-info"></p></section>`);
 const ip=d.querySelector<HTMLSelectElement>("#lan-ip")!,toggle=d.querySelector<HTMLButtonElement>("#lan-toggle")!,save=d.querySelector<HTMLButtonElement>("#lan-export")!;
 const status=d.querySelector<HTMLElement>("#lan-status")!;
 let running=false;
 async function update(input:import("../../../../packages/database/src/shop-lan").LanAction){
  toggle.disabled=save.disabled=true;toolError(d,"");
  try{
   const result=await window.bizni.shopLan(input);
   running=!!result.host;
   ip.replaceChildren(...(result.addresses??[]).map(address=>new Option(address,address)));
   if(result.host)ip.value=result.host;
   ip.disabled=running;
   toggle.textContent=running?"Hentikan pusat LAN":"Mulai pusat LAN";
   status.textContent=running?"Aktif di "+result.host+" hingga "+new Date(result.expires!).toLocaleString("id-ID")+(input.action==="export"?" · File tersimpan":""):
    (ip.value?"Pusat LAN nonaktif":"Sambungkan komputer ke Wi-Fi atau Ethernet lokal.");
  }catch(e){toolError(d,e);}
  finally{toggle.disabled=!running&&!ip.value;save.disabled=!running;}
 }
 toggle.onclick=()=>void update(running?{action:"stop"}:{action:"start",host:ip.value});
 save.onclick=()=>void update({action:"export"});
 d.querySelector<HTMLButtonElement>("#lan-join")!.onclick=()=>{d.close();void openCompanion();};
 const license=await window.bizni.shopLicense("status");
 d.querySelector("#license-info")!.textContent=(license.commercial?"Permanen · "+license.holder:"Edisi pengujian tanpa kunci penerbit")+" · ID "+license.installation;
 await update({action:"status"});
}
async function openCompanion(){
 const d=toolDialog("Pesanan LAN",`<section class="lan-panel">
 <p id="lan-branch" role="status">Pilih file koneksi dari komputer pusat.</p>
 <button id="pair" class="secondary">Pilih file koneksi</button>
 <form id="remote-search" hidden><label>Nama, SKU atau barcode<input maxlength="100" autocomplete="off"></label><button>Cari</button></form>
 <div id="remote-list"></div><div id="remote-items"></div>
 <form id="remote-send" hidden><label>Nama pesanan<input maxlength="50" placeholder="Contoh: Meja 3" required></label><button>Kirim ke kasir</button></form>
 <button type="button" class="secondary" id="remote-track" hidden>Cek status pesanan terakhir</button>
 <p role="status" id="remote-notice"></p></section>`);
 const search=d.querySelector<HTMLFormElement>("#remote-search")!,send=d.querySelector<HTMLFormElement>("#remote-send")!;
 const list=d.querySelector<HTMLElement>("#remote-list")!,items=d.querySelector<HTMLElement>("#remote-items")!,notice=d.querySelector<HTMLElement>("#remote-notice")!;
 const pair=d.querySelector<HTMLButtonElement>("#pair")!;
 const track=d.querySelector<HTMLButtonElement>("#remote-track")!;
 const lastKey="bizni-last-lan-order";
 track.onclick=()=>void run("track");
 const cart=new Map<string,{name:string;qty:number}>();
 let id=crypto.randomUUID(),busy=false;
 function draw(){
  items.replaceChildren();
  for(const [key,row] of cart){
   const b=document.createElement("button");b.type="button";b.className="secondary";b.textContent=row.name+" × "+row.qty+" · Kurangi";
   b.onclick=()=>{if(busy)return;if(--row.qty===0)cart.delete(key);id=crypto.randomUUID();draw();};items.append(b);
  }
  send.hidden=!cart.size;
 }
 async function run(action:"search"|"import"|"send"|"track"){
  if(busy)return;
  busy=true;toolError(d,"");notice.textContent="Menghubungi pusat…";
  const label=send.querySelector("input")!;
  label.disabled=pair.disabled=true;
  try{
   if(action==="send"){localStorage.setItem(lastKey,id);track.hidden=false;}
   const response=await window.bizni.shopLan(action==="track"?{action,id:localStorage.getItem(lastKey)??""}:action==="send"?{action,order:{id,label:label.value.trim(),lines:Array.from(cart,([variantId,row])=>({variantId,quantityMilli:row.qty*1000}))}}:
    action==="import"?{action}:{action,search:search.querySelector("input")!.value});
   if(action==="track"){notice.textContent=[response.saved,response.state].filter(Boolean).join(" · ");return;}
   if(response.saved){
    notice.textContent=response.saved+" · "+response.state;cart.clear();id=crypto.randomUUID();label.value="";draw();return;
   }
   if(!response.products||!response.branch)throw Error("Data pusat tidak valid.");
   track.hidden=!localStorage.getItem(lastKey);pair.hidden=true;search.hidden=false;d.querySelector("#lan-branch")!.textContent="Cabang "+response.branch+" · Harga akhir ditentukan kasir.";
   list.replaceChildren();notice.textContent=response.products.length?"":"Barang tidak ditemukan.";
   for(const row of response.products){
    const b=document.createElement("button");b.type="button";b.className="secondary";
    b.textContent="+ "+row.name+" · "+row.sku+" · "+moneyFormat(row.price)+(row.stock===null?"":" · Stok "+row.stock);
    b.onclick=()=>{if(busy)return;notice.textContent="";cart.set(row.id,{name:row.name,qty:(cart.get(row.id)?.qty??0)+1});id=crypto.randomUUID();draw();};list.append(b);
   }
  }catch(e){notice.textContent="";toolError(d,e);}
  finally{busy=false;label.disabled=pair.disabled=false;}
 }
 pair.onclick=()=>void run("import");
 search.onsubmit=e=>{e.preventDefault();void run("search");};
 send.oninput=()=>{id=crypto.randomUUID();};
 send.onsubmit=e=>{e.preventDefault();void run("send");};
 d.addEventListener("close",()=>void window.bizni.shopLan({action:"forget"}));
}

async function openProfile(){
 const profile=await window.bizni.getProfile();
 const d=toolDialog("Profil saya",`<form><label>Nama lengkap<input name="fullName" required minlength="2" maxlength="120" value="${escapeHtml(profile.fullName)}"></label>
 <label>Telepon<input name="phone" value="${escapeHtml(profile.phone??"")}" maxlength="20"></label>
 <label>Kata sandi saat ini<input type="password" name="password" required autocomplete="current-password"></label>
 <label>Kata sandi baru (opsional)<input type="password" name="newPassword" minlength="8" autocomplete="new-password"></label>
 <label>PIN pemulihan baru (opsional)<input type="password" name="newPin" pattern="[0-9]{6}" placeholder="6 angka"></label>
 <button>Simpan profil</button></form>`);
 const form=d.querySelector("form")!;
 form.onsubmit=async e=>{
  e.preventDefault();
  const data=new FormData(form);
  const read=(k:string)=>String(data.get(k)||"");
  try{
   await window.bizni.saveProfile({fullName:read("fullName"),phone:read("phone"),password:read("password"),newPassword:read("newPassword"),newPin:read("newPin")});
   d.close();const s=await window.bizni.getSession();if(s.authenticated)await renderHome(s);
  }catch(err){toolError(d,err)}
 };
}
async function openMaster(kind:MasterInput["kind"]="categories"){
 const options=await window.bizni.getProductOptions();
 const d=toolDialog("Data produk",`<form><select name="kind"><option value="categories">Kategori</option><option value="brands">Merek</option><option value="units">Satuan</option></select>
 <select name="id"><option value="">Tambah baru</option>${options[kind].map(v=>`<option value="${escapeHtml(v.id)}">${escapeHtml(v.name)}</option>`).join("")}</select>
 <label>Nama<input required name="name" maxlength="${kind==="units"?30:80}"></label>
 ${kind==="units"?'<label><input type="checkbox" name="decimal"> Izinkan kuantitas desimal</label>':""}
 <div class="row"><button>Simpan</button><button class="danger" value="remove" hidden>Hapus</button></div></form>`);
 const form=d.querySelector("form")!;
 const select=form.querySelector("select")!;
 select.value=kind;
 select.onchange=()=>{d.close();void openMaster(select.value as MasterInput["kind"]).catch(e=>alert(e.message))};
 const id=form.querySelector<HTMLSelectElement>("[name=id]")!;
 const name=form.querySelector<HTMLInputElement>("[name=name]")!;
 const decimal=form.querySelector<HTMLInputElement>("[name=decimal]");
 id.onchange=()=>{
  name.value=options[kind].find(v=>v.id===id.value)?.name??"";
  form.querySelector<HTMLButtonElement>("[value=remove]")!.hidden=!id.value;
  if(decimal){decimal.disabled=!!id.value;decimal.checked=!!options.units.find(u=>u.id===id.value)?.allowDecimal}
 };
 form.onsubmit=async e=>{
  e.preventDefault();
  const remove=(e as SubmitEvent).submitter?.getAttribute("value")==="remove";
  if(remove&&!confirm("Hapus data terpilih?"))return;
  try{await window.bizni.saveMaster({kind,name:name.value,id:id.value||undefined,allowDecimal:decimal?.checked,remove});
   d.close();await openMaster(kind);
  }catch(err){toolError(d,err)}
 };
}
function labelDialog(product:ProductRow){
 const d=toolDialog("Cetak label",`<form><select>${product.variants.map((v,i)=>`<option value="${i}">${escapeHtml(v.sku+" · "+v.name)}</option>`).join("")}</select>
 <label>Ukuran label<select name="size"><option>50 × 30 mm</option><option>40 × 25 mm</option><option>60 × 40 mm</option></select></label>
 <label>Jumlah label<input name="count" type="number" value="1" min="1" max="500" required></label>
 <label><input name="price" type="checkbox" checked> Tampilkan harga jual dasar</label>
 <section class="labels"></section><button>Cetak label</button></form>`);
 const form=d.querySelector("form")!,host=form.querySelector("section")!;
 const style=document.createElement("style");d.append(style);
 function draw(){
  host.replaceChildren();
  const v=product.variants[form.querySelector("select")!.selectedIndex]!;
  const [w,h]=[[50,30],[40,25],[60,40]][form.querySelector<HTMLSelectElement>("[name=size]")!.selectedIndex]!;
  style.textContent=`@media print{@page{size:${w}mm ${h}mm;margin:0}}`;
  const label=document.createElement("div");
  label.style.cssText=`width:${w}mm;height:${h}mm;padding:2mm;box-sizing:border-box;text-align:center;overflow:hidden;break-after:page;font:9pt Arial;color:#000;background:white`;
  label.innerHTML=`<div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(product.name+" "+v.name)}</div><svg style="width:100%;height:${h!-13}mm;display:block"></svg>${form.querySelector<HTMLInputElement>("[name=price]")!.checked?escapeHtml(moneyFormat(v.sellPrice)):""}`;
  try{
   JsBarcode(label.querySelector("svg")!,v.barcode||v.sku,{format:v.barcode?v.barcodeFormat||"CODE128":"CODE128",margin:4,height:52,fontSize:17});
   d.querySelector("[role=alert]")!.textContent="";
   host.append(label);
  }catch{toolError(d,"Barcode tidak valid untuk format ini. Edit produk terlebih dahulu.")}
 }
 form.onchange=draw;draw();
 form.onsubmit=e=>{
  e.preventDefault();draw();if(!host.firstChild)return;
  const copies=Number(new FormData(form).get("count"));
  const sheet=document.createElement("div");sheet.id="label-sheet";
  for(let i=0;i<copies;i++)sheet.append(host.firstChild.cloneNode(true));
  document.body.append(sheet);
  window.addEventListener("afterprint",()=>sheet.remove(),{once:true});
  window.print();
 };
}

type ActiveSession = Extract<BizniSession,{authenticated:true}>;
const navIcons = {
  home:'<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
  operations:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  finance:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18m-13 4h2m4 0h3"/>',
  settings:'<path d="M12 2v3m0 14v3M2 12h3m14 0h3M4.9 4.9l2.2 2.2m9.8 9.8 2.2 2.2m0-14.2-2.2 2.2m-9.8 9.8-2.2 2.2"/><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5"/>',
  box:'<path d="m3 7 9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4m-9 4v10"/>',
  warehouse:'<path d="m3 9 9-6 9 6v12H3zM7 21V11h10v10M7 15h10m-10 3h10"/>',
  truck:'<path d="M3 5h12v12H3zM15 9h4l2 3v5h-6"/><circle cx="7" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>',
  receipt:'<path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6m-6 4h6m-6 4h3"/>',
  users:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2m2-15a3 3 0 0 1 0 6m4 9v-2a6 6 0 0 0-4-5"/>',
  star:'<path d="m12 3 2.8 5.8 6.4.9-4.6 4.5 1.1 6.4L12 17.5l-5.7 3.1 1.1-6.4-4.6-4.5 6.4-.9z"/>',
  wallet:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M21 10h-5a2 2 0 0 0 0 4h5m-6-2h.1"/>',
  chart:'<path d="M3 3v18h18M7 17v-5m5 5V7m5 10v-8"/>',
  history:'<path d="M3 12a9 9 0 1 1 2 5.6M3 12V6m0 6h6m3-5v5l3 2"/>',
  store:'<path d="M4 10v11h16V10M3 10l2-7h14l2 7M3 10a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0M9 21v-7h6v7"/>',
  user:'<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',
  monitor:'<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M12 17v4m-4 0h8"/>',
  logout:'<path d="M10 3H4v18h6m-1-9h12m-4-4 4 4-4 4"/>',
  cash:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18m-13 5h2m4 0h2"/>',
  chevron:'<path d="m6 9 6 6 6-6"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
} as const;
type NavIcon = keyof typeof navIcons;
function svgIcon(name:NavIcon) {
  return `<svg class="nav-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${navIcons[name]}</svg>`;
}
let workspaceNavEvents:AbortController|undefined;
function hideWorkspaceNavigation(){
  workspaceNavEvents?.abort();
  document.querySelector("#workspace-nav")?.remove();
}
function installWorkspaceNavigation(session:ActiveSession,activePage="dashboard-button") {
  hideWorkspaceNavigation();
  const host=document.querySelector(".brand");
  if(!host)return;
  const nav=document.createElement("nav");nav.id="workspace-nav";nav.className="workspace-nav";nav.setAttribute("aria-label","Navigasi utama");
  const item=(id:string,label:string,icon:NavIcon)=>`<button type="button" id="${id}" class="nav-item">${svgIcon(icon)}<span>${label}</span></button>`;
  const group=(id:string,label:string,icon:NavIcon,children:string)=>`<details class="nav-dropdown" id="${id}"><summary>${svgIcon(icon)}<span>${label}</span>${svgIcon("chevron")}</summary><div class="nav-menu">${children}</div></details>`;
  nav.innerHTML=`<div class="nav-links">${item("dashboard-button","Dashboard","home")}
    ${group("nav-operations","Operasional","operations",item("products-button","Produk","box")+item("inventory-button","Persediaan","warehouse")+item("purchases-button","Pembelian & supplier","truck")+item("sales-button","Riwayat penjualan","receipt")+item("customers-button","Pelanggan","users")+item("loyalty-button","Member & poin","star"))}
    ${group("nav-finance","Keuangan","finance",item("receivables-button","Piutang","wallet")+item("reports-button","Laporan","chart")+item("cash-history-button","Riwayat kas","history"))}
    ${group("nav-settings","Pengaturan","settings",item("branch-button","Kelola cabang","store")+item("team-button","Staf & hak akses","users")+item("settings-button","Tampilan, printer & backup","monitor")+item("network-btn","Jaringan & lisensi","monitor")+item("profile-btn","Profil saya","user")+item("logout-button","Keluar","logout"))}
    </div><div class="nav-context"><span class="nav-branch" title="Cabang aktif">${svgIcon("store")}<span>${escapeHtml(session.branchName)}</span></span><button id="pos-button" class="nav-pos" type="button">${svgIcon("cash")}<span>Buka kasir</span></button></div>`;
  host.append(nav);
  const markActive=(id:string)=>{nav.querySelectorAll("[aria-current]").forEach(el=>el.removeAttribute("aria-current"));nav.querySelector("#"+id)?.setAttribute("aria-current","page");};
  markActive(activePage);
  const closeMenus=()=>nav.querySelectorAll<HTMLDetailsElement>("details[open]").forEach(d=>d.open=false);
  workspaceNavEvents=new AbortController();const options={signal:workspaceNavEvents.signal};
  nav.querySelectorAll<HTMLDetailsElement>("details").forEach(d=>d.addEventListener("toggle",()=>{
    if(d.open) nav.querySelectorAll<HTMLDetailsElement>("details[open]").forEach(other=>{if(other!==d)other.open=false;});
  },options));
  document.addEventListener("click",event=>{if(!nav.contains(event.target as Node))closeMenus();},options);
  document.addEventListener("keydown",event=>{
    if(event.key==="Escape"&&nav.querySelector("details[open]")){const open=nav.querySelector("details[open] summary") as HTMLElement|null;closeMenus();open?.focus();event.preventDefault();}
  },options);
  const routes:Record<string,()=>void|Promise<void>>={
    "dashboard-button":()=>renderHome(session), "products-button":()=>renderProducts(session), "inventory-button":()=>renderInventory(session),
    "purchases-button":()=>renderPurchasing(session), "sales-button":()=>renderSales(session), "customers-button":()=>renderCustomers(session), "loyalty-button":()=>renderLoyalty(session),
    "receivables-button":()=>renderReceivables(session), "reports-button":()=>renderReports(session), "cash-history-button":()=>renderCashHistory(session),
    "branch-button":()=>renderBranches(session), "team-button":()=>renderTeam(session), "settings-button":()=>renderSettings(session),
    "network-btn":()=>openNetwork(), "profile-btn":()=>openProfile(), "logout-button":async()=>{await window.bizni.logout();renderLogin();}, "pos-button":()=>renderPos(session),
  };
  let navigating=false;
  for(const [id,route] of Object.entries(routes)){
    nav.querySelector<HTMLButtonElement>("#"+id)?.addEventListener("click",async()=>{
      if(navigating || appRoot?.querySelector('[aria-busy="true"]'))return;
      closeMenus();navigating=true;
      try{await route();if(nav.isConnected&&!["profile-btn","logout-button"].includes(id))markActive(id);}
      catch(error){alert(error instanceof Error?error.message:"Menu gagal dibuka.");}
      finally{navigating=false;}
    },options);
  }
}

async function renderBranches(session:ActiveSession,notice=""):Promise<void>{
  if(!appRoot)return;
  let branches:Awaited<ReturnType<typeof window.bizni.listBranches>>;
  let current:Awaited<ReturnType<typeof window.bizni.branchDetails>>|null=null;
  try{branches=await window.bizni.listBranches();}
  catch(error){appRoot.innerHTML=`<section class="panel"><h1>Kelola cabang</h1><p class="message error">${escapeHtml(error instanceof Error?error.message:"Cabang gagal dimuat.")}</p></section>`;return;}
  try{current=await window.bizni.branchDetails();}catch{/* Staff with scoped access may switch branches, but only managers can create/edit. */}
  appRoot.innerHTML=`
    <div class="page-heading"><div><h1>Kelola cabang</h1><p class="description">Buat cabang baru, kelola informasi cabang aktif, dan pindah lokasi operasional.</p></div>
    <div class="heading-actions">${current?`<button id="add-branch" type="button">${svgIcon("plus")} Tambah cabang</button>`:""}<button id="branch-back" class="secondary" type="button">Dashboard</button></div></div>
    <p id="branch-notice" class="message success" role="status">${escapeHtml(notice)}</p>
    <section class="panel branch-management"><div class="section-heading"><h2>Daftar cabang</h2><span class="muted">${branches.length} cabang tersedia</span></div>
    <div class="branch-list">${branches.map(branch=>`<article class="branch-card"><div class="branch-icon">${svgIcon("store")}</div><div class="branch-card-info"><strong>${escapeHtml(branch.name)}</strong><span class="muted">Kode ${escapeHtml(branch.code)}</span>${branch.id===session.branchId?'<span class="branch-active">Cabang aktif</span>':""}</div>
    <div class="branch-card-actions">${branch.id===session.branchId?(current?'<button id="edit-branch" class="secondary" type="button">Edit</button>':""):`<button class="secondary" data-switch-branch="${escapeHtml(branch.id)}" type="button">Pilih cabang</button>`}</div></article>`).join("")}</div>
    <p id="branch-switch-message" class="message error" role="alert"></p></section>
    ${current?`<form id="branch-form" class="panel branch-form" hidden><h2 id="branch-form-title">Tambah cabang</h2><div class="form-grid">
    <label>Kode cabang<input name="code" required pattern="(?:[A-Za-z0-9]|-){1,12}" maxlength="12" placeholder="Contoh: PKT2" /></label>
    <label>Nama cabang<input name="name" required minlength="2" maxlength="120" placeholder="Contoh: Purwokerto 2" /></label>
    <label>Telepon<input name="phone" maxlength="30" type="tel" /></label>
    <label>Alamat<textarea name="address" maxlength="300" rows="2"></textarea></label></div>
    <p id="branch-form-hint" class="muted">Gudang utama akan dibuat otomatis untuk cabang baru.</p><p id="branch-form-message" class="message error" role="alert"></p>
    <div class="form-actions"><button id="save-branch" type="submit">Simpan cabang</button><button id="cancel-branch" class="secondary" type="button">Batal</button></div></form>`:""}`;
  document.querySelector("#branch-back")?.addEventListener("click",()=>void renderHome(session));
  document.querySelectorAll<HTMLButtonElement>("[data-switch-branch]").forEach(button=>button.addEventListener("click",async()=>{
    button.disabled=true;
    try{
      const next=await window.bizni.switchBranch({id:button.dataset.switchBranch!});
      if(next.authenticated){installWorkspaceNavigation(next,"branch-button");await renderBranches(next,"Cabang aktif: "+next.branchName);}
    }catch(error){const message=document.getElementById("branch-switch-message");if(message)message.textContent=error instanceof Error?error.message:"Gagal pindah cabang.";}
    finally{button.disabled=false;}
  }));
  const form=document.querySelector<HTMLFormElement>("#branch-form");if(!form||!current)return;
  let editing=false;
  function openForm(edit:boolean){
    editing=edit;form!.reset();form!.hidden=false;
    for(const key of ["code","name","address","phone"] as const){const field=form!.elements.namedItem(key) as HTMLInputElement|HTMLTextAreaElement;field.value=edit?current![key]:"";}
    document.getElementById("branch-form-title")!.textContent=edit?"Edit cabang aktif":"Tambah cabang";
    document.getElementById("branch-form-hint")!.textContent=edit?"Perubahan berlaku untuk cabang yang sedang aktif.":"Gudang utama akan dibuat otomatis untuk cabang baru.";
    document.getElementById("branch-form-message")!.textContent="";
    form!.scrollIntoView({block:"nearest"});(form!.elements.namedItem("code") as HTMLInputElement).focus();
  }
  document.querySelector("#add-branch")?.addEventListener("click",()=>openForm(false));
  document.querySelector("#edit-branch")?.addEventListener("click",()=>openForm(true));
  document.querySelector("#cancel-branch")?.addEventListener("click",()=>{form.hidden=true;});
  form.addEventListener("submit",async event=>{
    event.preventDefault();if(form.getAttribute("aria-busy")==="true")return;
    const data=new FormData(form),button=document.querySelector<HTMLButtonElement>("#save-branch")!;
    const values={code:String(data.get("code")??"").trim().toUpperCase(),name:String(data.get("name")??"").trim(),address:String(data.get("address")??"").trim(),phone:String(data.get("phone")??"").trim()};
    form.setAttribute("aria-busy","true");button.disabled=true;
    try{
      if(editing){await window.bizni.updateBranch(values);const next=await window.bizni.getSession();if(next.authenticated){installWorkspaceNavigation(next,"branch-button");await renderBranches(next,"Perubahan cabang berhasil disimpan.");}}
      else{await window.bizni.createBranch(values);await renderBranches(session,values.name+" berhasil ditambahkan sebagai cabang.");}
    }catch(error){const message=document.getElementById("branch-form-message");if(message)message.textContent=error instanceof Error?error.message:"Cabang gagal disimpan.";}
    finally{button.disabled=false;form.removeAttribute("aria-busy");}
  });
}

async function renderHome(session: Extract<BizniSession, { authenticated: true }>): Promise<void> {
  if (!appRoot) return;
  installWorkspaceNavigation(session);
  appRoot.innerHTML = `
    <div class="page-heading"><div><h1>Halo, ${escapeHtml(session.user.fullName)}.</h1>
    <p class="description">${escapeHtml(session.businessName)} · ${escapeHtml(session.branchName)}</p></div></div>
    <div class="dashboard-content">
    <section class="stats-grid" aria-label="Ringkasan usaha">
      <article class="stat-card"><span>Penjualan hari ini</span><strong id="today-sales">Memuat…</strong></article>
      <article class="stat-card"><span>Transaksi hari ini</span><strong id="today-transactions">—</strong></article>
      <article class="stat-card"><span>Produk aktif</span><strong id="active-products">—</strong></article>
      <article class="stat-card"><span>Varian stok menipis</span><strong id="low-stock">—</strong></article>
    </section>
    <section id="week-panel" class="panel recent-panel" hidden></section>
    <section class="panel recent-panel"><div class="section-heading"><div><p class="eyebrow">AKTIVITAS</p><h2>Transaksi terbaru</h2></div></div><div id="recent-sales"><p class="muted">Memuat transaksi…</p></div></section>
    <div class="dashboard-footer"><span>Data tersimpan di perangkat ini.</span></div></div>`;
  document.onkeydown = null;
  try {
    const summary = await window.bizni.getDashboardSummary(); const number = new Intl.NumberFormat("id-ID");
    const setText = (id: string, value: string) => { const el = document.getElementById(id); if (el) el.textContent = value; };
    setText("today-sales", moneyFormat(summary.todaySales)); setText("today-transactions", number.format(summary.todayTransactions));
    setText("active-products", number.format(summary.activeProducts)); setText("low-stock", number.format(summary.lowStockVariants));
    const panel=document.getElementById("week-panel");
    if(panel&&summary.week){
      const {days,best,grossProfit}=summary.week;
      const max=Math.max(1,...days.map(d=>d.revenue));
      const revenue=days.reduce((n,d)=>n+d.revenue,0);
      const orders=days.reduce((n,d)=>n+d.orders,0);
      const refunds=days.reduce((n,d)=>n+d.refunds,0);
      const profit=grossProfit===null||grossProfit===undefined?"Lengkapi harga modal":moneyFormat(grossProfit);
      panel.hidden=false;
      panel.innerHTML=`<p class="eyebrow">7 HARI TERAKHIR · WIB</p><h2>Penjualan bersih ${moneyFormat(revenue-refunds)}</h2>
        <p>Rata-rata transaksi ${orders?moneyFormat(Math.round(revenue/orders)):"—"} · Retur ${moneyFormat(refunds)} · Estimasi laba kotor barang ${profit}</p>
        <div class="form-grid"><div><h3>Penjualan sebelum retur</h3>${days.map(d=>`<div style="display:grid;grid-template-columns:50px 1fr auto;gap:12px;align-items:center;margin:9px 0"><span>${d.day.slice(5).split("-").reverse().join("/")}</span><div style="border-radius:5px;background:var(--primary,#845630);height:10px;width:${100*d.revenue/max}%"></div><span>${moneyFormat(d.revenue)}</span></div>`).join("")}</div>
        <div><h3>Produk terlaris</h3>${best.map(b=>`<div class="row"><span>${escapeHtml(b.name)} · ${escapeHtml(b.sku)}</span><strong>${quantityFormat(b.quantity)}</strong></div>`).join("")||"Belum ada penjualan."}</div></div>`;
    }
    const recent = document.getElementById("recent-sales");
    if (recent) recent.innerHTML = summary.recentSales.length
      ? `<div class="sales-list">${summary.recentSales.map(sale => `<div class="sale-row"><div><strong>${escapeHtml(sale.invoiceNumber)}</strong><span>${escapeHtml(new Date(sale.createdAt).toLocaleString("id-ID"))}</span></div><strong>${moneyFormat(sale.grandTotal)}</strong></div>`).join("")}</div>`
      : '<p class="muted">Belum ada transaksi. Penjualan yang tercatat akan muncul di sini.</p>';
  } catch (error) {
    const recent = document.getElementById("recent-sales");
    if (recent) recent.textContent = error instanceof Error ? error.message : "Ringkasan belum dapat dimuat.";
  }
}
async function renderCashHistory(session: Extract<BizniSession, { authenticated: true }>, startDate?: string, endDate?: string): Promise<void> {
  if (!appRoot) return;
  appRoot.innerHTML = `
    <div class="page-heading"><div><p class="eyebrow">KEUANGAN</p><h1>Riwayat kas</h1>
      <p class="description">Rekap sesi kas pada cabang aktif, termasuk uang yang seharusnya tersedia dan hasil hitung fisik.</p></div>
      <div class="heading-actions"><button id="cash-history-export" class="secondary" type="button">Ekspor rekap CSV</button><button id="cash-movements-export" class="secondary" type="button">Ekspor rincian CSV</button><button id="cash-history-back" class="secondary" type="button">Dashboard</button></div></div>
    <section class="panel recent-panel">
      <form id="cash-history-filter" class="search-bar">
        <label>Dari <input type="date" name="startDate" value="${startDate ?? ""}" /></label>
        <label>Sampai <input type="date" name="endDate" value="${endDate ?? ""}" /></label>
        <button type="submit">Terapkan</button>
        <button id="cash-history-reset" class="secondary" type="button">Semua tanggal</button>
      </form>
      <div id="cash-history-content"><p class="muted">Memuat riwayat kas…</p></div>
    </section>`;
  document.querySelector<HTMLButtonElement>("#cash-history-back")?.addEventListener("click", () => void renderHome(session));
  document.querySelector<HTMLFormElement>("#cash-history-filter")?.addEventListener("submit", event => {
    event.preventDefault();
    const data = new FormData(event.currentTarget as HTMLFormElement);
    const from = String(data.get("startDate") ?? "").trim() || undefined;
    const to = String(data.get("endDate") ?? "").trim() || undefined;
    if (from && to && from > to) { window.alert("Tanggal awal tidak boleh melewati tanggal akhir."); return; }
    void renderCashHistory(session, from, to);
  });
  document.querySelector<HTMLButtonElement>("#cash-history-reset")?.addEventListener("click", () => void renderCashHistory(session));
  const host = document.getElementById("cash-history-content");
  try {
    const rows = await window.bizni.listCashSessionHistory({ startDate, endDate });
    if (!host) return;
    const exportButton = document.getElementById("cash-history-export") as HTMLButtonElement | null;
    if (exportButton) {
      exportButton.disabled = rows.length === 0;
      exportButton.addEventListener("click", () => {
        const columns: Array<[string, (row: CashSessionHistoryRow) => string | number | null]> = [
          ["ID Sesi", row => row.id], ["Cabang", row => row.branchName],
          ["Kasir", row => row.cashierName], ["Dibuka", row => row.openedAt],
          ["Ditutup", row => row.closedAt], ["Modal Awal", row => row.openingCash],
          ["Penjualan Tunai", row => row.cashSales], ["Kas Masuk", row => row.cashIn],
          ["Kas Keluar", row => row.cashOut], ["Pengeluaran", row => row.expenses],
          ["Kas Seharusnya", row => row.expectedCash], ["Kas Fisik", row => row.countedCash],
          ["Selisih", row => row.difference], ["Catatan", row => row.note],
        ];
        const quote = (value: string | number | null) => {
          const raw = value == null ? "" : String(value);
          return '"' + raw.replaceAll('"', '""') + '"';
        };
        const csv = "\uFEFF" + [
          columns.map(([label]) => quote(label)).join(","),
          ...rows.map(row => columns.map(([, get]) => quote(get(row))).join(",")),
        ].join("\r\n");
        const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = "riwayat-kas-" + new Date().toISOString().slice(0, 10) + ".csv";
        document.body.append(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
      });
    }
    const movementExportButton = document.getElementById("cash-movements-export") as HTMLButtonElement | null;
    if (movementExportButton) {
      movementExportButton.disabled = rows.length === 0;
      movementExportButton.addEventListener("click", async () => {
        movementExportButton.disabled = true;
        const originalLabel = movementExportButton.textContent;
        movementExportButton.textContent = "Menyiapkan…";
        try {
          const exported: Array<{ session: CashSessionHistoryRow; movement: CashMovementHistoryRow }> = [];
          for (const cashSession of rows) {
            const movements = await window.bizni.listCashSessionMovements({ cashSessionId: cashSession.id });
            for (const movement of movements) exported.push({ session: cashSession, movement });
          }
          const columns: Array<[string, (item: typeof exported[number]) => string | number]> = [
            ["ID Sesi", item => item.session.id],
            ["Cabang", item => item.session.branchName],
            ["Kasir Sesi", item => item.session.cashierName],
            ["Waktu", item => item.movement.createdAt],
            ["Jenis", item => ({ cash_in: "Kas masuk", cash_out: "Kas keluar", expense: "Pengeluaran" })[item.movement.type]],
            ["Keterangan", item => item.movement.reason],
            ["Dicatat Oleh", item => item.movement.createdByName],
            ["Nominal", item => item.movement.amount],
          ];
          const quote = (value: string | number) => '"' + String(value).replaceAll('"', '""') + '"';
          const csv = "\uFEFF" + [
            columns.map(([label]) => quote(label)).join(","),
            ...exported.map(item => columns.map(([, get]) => quote(get(item))).join(",")),
          ].join("\r\n");
          const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
          const url = URL.createObjectURL(blob);
          const link = document.createElement("a");
          link.href = url;
          link.download = "rincian-pergerakan-kas-" + new Date().toISOString().slice(0, 10) + ".csv";
          document.body.append(link);
          link.click();
          link.remove();
          URL.revokeObjectURL(url);
        } catch (error) {
          window.alert(error instanceof Error ? error.message : "Ekspor rincian kas gagal.");
        } finally {
          movementExportButton.disabled = false;
          movementExportButton.textContent = originalLabel;
        }
      });
    }
    const closedRows = rows.filter(row => row.difference !== null);
    const mismatchRows = closedRows.filter(row => row.difference !== 0);
    const shortage = mismatchRows.filter(row => (row.difference ?? 0) < 0)
      .reduce((sum, row) => sum + Math.abs(row.difference ?? 0), 0);
    const overage = mismatchRows.filter(row => (row.difference ?? 0) > 0)
      .reduce((sum, row) => sum + (row.difference ?? 0), 0);
    const reconciliationSummary = rows.length ? `<div class="stats-grid">
      <article class="stat-card"><span>Sesi ditutup</span><strong>${closedRows.length}</strong></article>
      <article class="stat-card"><span>Sesi berselisih</span><strong>${mismatchRows.length}</strong></article>
      <article class="stat-card"><span>Total kekurangan</span><strong>${moneyFormat(shortage)}</strong></article>
      <article class="stat-card"><span>Total kelebihan</span><strong>${moneyFormat(overage)}</strong></article>
    </div><p class="muted">Ringkasan berdasarkan maksimal 200 sesi terbaru. Selisih ditampilkan untuk pemeriksaan; Bizni tidak mengubah saldo kas otomatis.</p>` : "";
    host.innerHTML = rows.length ? reconciliationSummary + `
      <div class="table-wrap"><table><thead><tr>
        <th>Kasir / waktu</th><th>Modal awal</th><th>Penjualan tunai</th><th>Kas masuk</th>
        <th>Kas keluar</th><th>Pengeluaran</th><th>Kas seharusnya</th><th>Kas fisik</th><th>Selisih</th><th>Status</th><th>Pemeriksaan</th><th>Rincian</th>
      </tr></thead><tbody>${rows.map(row => {
        const difference = row.difference;
        const differenceLabel = difference === null ? "Belum ditutup" : difference === 0 ? "Sesuai" : (difference > 0 ? "Lebih " : "Kurang ") + moneyFormat(Math.abs(difference));
        return `<tr>
          <td><strong>${escapeHtml(row.cashierName)}</strong><br><span class="muted">${escapeHtml(new Date(row.openedAt).toLocaleString("id-ID"))}</span><br><span class="muted">${row.closedAt ? "Ditutup " + escapeHtml(new Date(row.closedAt).toLocaleString("id-ID")) : "Masih terbuka"}</span></td>
          <td>${moneyFormat(row.openingCash)}</td><td>${moneyFormat(row.cashSales)}</td><td>${moneyFormat(row.cashIn)}</td>
          <td>${moneyFormat(row.cashOut)}</td><td>${moneyFormat(row.expenses)}</td>
          <td>${row.expectedCash === null ? "—" : moneyFormat(row.expectedCash)}</td><td>${row.countedCash === null ? "—" : moneyFormat(row.countedCash)}</td>
          <td>${escapeHtml(differenceLabel)}</td><td>${row.closedAt ? "Selesai" : "Berjalan"}</td>
          <td>${row.reviewId ? '<strong>Sudah diperiksa</strong><br><span class="muted">' + escapeHtml(row.reviewerName ?? "") + '</span><br><span class="muted">' + escapeHtml(row.reviewedAt ? new Date(row.reviewedAt).toLocaleString("id-ID") : "") + '</span><br><span class="muted">' + escapeHtml(row.reviewNote ?? "") + '</span>' : row.closedAt ? '<button type="button" class="secondary small" data-cash-review="' + escapeHtml(row.id) + '">Catat pemeriksaan</button>' : "—"}</td>
          <td><button type="button" class="secondary small" data-cash-detail="${escapeHtml(row.id)}">Lihat</button></td>
        </tr>`;
      }).join("")}</tbody></table></div>
      <p class="muted">Menampilkan maksimal 200 sesi kas terbaru sesuai filter tanggal. Pilih Lihat untuk memeriksa pergerakan kas setiap sesi (maksimal 500 catatan).</p>`
      : '<p class="muted">Belum ada riwayat sesi kas pada cabang ini.</p>';
  } catch (error) {
    if (host) host.textContent = error instanceof Error ? error.message : "Riwayat kas gagal dimuat.";
  }
  host?.querySelectorAll<HTMLButtonElement>("[data-cash-review]").forEach(button => {
    button.addEventListener("click", async () => {
      const cashSessionId = button.dataset.cashReview || "";
      const note = await askText("Catatan pemeriksaan rekonsiliasi (minimal 5 karakter):");
      if (note === null) return;
      if (note.trim().length < 5 || note.trim().length > 1000) { window.alert("Catatan pemeriksaan wajib 5–1.000 karakter."); return; }
      button.disabled = true;
      try {
        await window.bizni.reviewCashReconciliation({ cashSessionId, note: note.trim() });
        await renderCashHistory(session, startDate, endDate);
      } catch (error) {
        window.alert(error instanceof Error ? error.message : "Pemeriksaan kas gagal dicatat.");
        button.disabled = false;
      }
    });
  });
  host?.querySelectorAll<HTMLButtonElement>("[data-cash-detail]").forEach(button => {
    button.addEventListener("click", async () => {
      const sessionId = button.dataset.cashDetail || "";
      const existing = host.querySelector<HTMLElement>('[data-cash-detail-row="' + sessionId + '"]');
      if (existing) { existing.remove(); button.textContent = "Lihat"; return; }
      button.disabled = true;
      try {
        const movements = await window.bizni.listCashSessionMovements({ cashSessionId: sessionId });
        const labels: Record<CashMovementHistoryRow["type"], string> = {
          cash_in: "Kas masuk", cash_out: "Kas keluar", expense: "Pengeluaran",
        };
        const detail = movements.length ? `<div class="table-wrap"><table><thead><tr><th>Waktu</th><th>Jenis</th><th>Keterangan</th><th>Dicatat oleh</th><th>Nominal</th></tr></thead><tbody>${movements.map(item => `<tr><td>${escapeHtml(new Date(item.createdAt).toLocaleString("id-ID"))}</td><td>${labels[item.type]}</td><td>${escapeHtml(item.reason)}</td><td>${escapeHtml(item.createdByName)}</td><td>${moneyFormat(item.amount)}</td></tr>`).join("")}</tbody></table></div>`
          : '<p class="muted">Belum ada pergerakan kas pada sesi ini.</p>';
        const row = button.closest("tr");
        row?.insertAdjacentHTML("afterend", `<tr data-cash-detail-row="${escapeHtml(sessionId)}"><td colspan="12"><strong>Rincian pergerakan kas</strong>${detail}</td></tr>`);
        button.textContent = "Tutup";
      } catch (error) {
        window.alert(error instanceof Error ? error.message : "Rincian kas gagal dimuat.");
      } finally { button.disabled = false; }
    });
  });
}

async function renderSales(session: Extract<BizniSession, { authenticated: true }>, search = ""): Promise<void> {
  if (!appRoot) return;
  appRoot.innerHTML = `
    <div class="page-heading"><div><p class="eyebrow">PENJUALAN</p><h1>Riwayat penjualan</h1>
      <p class="description">Maksimal 200 transaksi terbaru pada cabang aktif. Data tersimpan lokal.</p></div>
      <div class="heading-actions"><button id="sales-back" class="secondary" type="button">Dashboard</button><button id="sales-pos" type="button">Buka kasir</button></div></div>
    <section class="panel recent-panel">
      <form id="sales-search" class="search-bar"><input name="search" value="${escapeHtml(search)}" maxlength="100" placeholder="Cari nomor nota atau nama pelanggan…" /><select name="status"><option value="all">Semua status</option><option value="completed">Selesai</option><option value="voided">Dibatalkan</option><option value="partially_returned">Retur sebagian</option><option value="returned">Diretur</option></select><label>Dari tanggal<input name="startDate" type="date" /></label><label>Sampai tanggal<input name="endDate" type="date" /></label><button type="submit">Terapkan</button></form>
      <p id="sales-filter-summary" class="muted"></p>
      <div id="sales-history"><p class="muted">Memuat riwayat…</p></div>
    </section>`;
  document.querySelector<HTMLButtonElement>("#sales-back")?.addEventListener("click", () => void renderHome(session));
  document.querySelector<HTMLButtonElement>("#sales-pos")?.addEventListener("click", () => void renderPos(session));
  const form = document.querySelector<HTMLFormElement>("#sales-search");
  const target = document.getElementById("sales-history");
  const summary = document.getElementById("sales-filter-summary");
  const status: Record<SaleHistoryRow["status"], string> = {
    completed:"Selesai", voided:"Dibatalkan", partially_returned:"Retur sebagian", returned:"Diretur",
  };
  let allRows: SaleHistoryRow[] = [];
  const renderRows = () => {
    if (!target || !form) return;
    const data = new FormData(form);
    const selectedStatus = String(data.get("status") ?? "all");
    const startDate = String(data.get("startDate") ?? "");
    const endDate = String(data.get("endDate") ?? "");
    const filtered = allRows.filter(sale => {
      const day = sale.createdAt.slice(0, 10);
      return (selectedStatus === "all" || sale.status === selectedStatus) &&
        (!startDate || day >= startDate) && (!endDate || day <= endDate);
    });
    if (summary) summary.textContent = "Menampilkan " + filtered.length + " dari " + allRows.length + " transaksi terbaru pada cabang aktif. Filter tanggal berlaku pada data maksimal 200 transaksi yang dimuat.";
    target.innerHTML = filtered.length ? `<div class="sales-list">${filtered.map(sale => `
      <article class="sale-row"><div><strong>${escapeHtml(sale.invoiceNumber)}</strong>
        <span>${escapeHtml(new Date(sale.createdAt).toLocaleString("id-ID"))} · ${escapeHtml(sale.customerName || "Pelanggan umum")}</span>
        <span>${escapeHtml(status[sale.status])} · ${sale.itemCount} item · Kasir: ${escapeHtml(sale.cashierName)}</span>
        ${sale.dueAmount > 0 ? `<span class="stock-negative">Sisa tagihan: ${moneyFormat(sale.dueAmount)}</span>` : ""}
      </div><div class="sale-actions"><strong>${moneyFormat(sale.grandTotal)}</strong><button type="button" class="secondary small" data-sale-detail="${escapeHtml(sale.id)}">Detail</button></div></article>`).join("")}</div>`
      : '<p class="muted">Tidak ada transaksi yang sesuai filter.</p>';
    target.querySelectorAll<HTMLButtonElement>("[data-sale-detail]").forEach(button=>button.addEventListener("click",()=>void renderSaleDetail(session,button.dataset.saleDetail||"",search)));
  };
  form?.addEventListener("submit", async event => {
    event.preventDefault();
    const data = new FormData(form);
    const nextSearch = String(data.get("search") ?? "").trim();
    if (nextSearch !== search) { void renderSales(session, nextSearch); return; }
    renderRows();
  });
  try {
    allRows = await window.bizni.listSales({search});
    renderRows();
  } catch (error) {
    if (target) target.textContent = error instanceof Error ? error.message : "Riwayat penjualan gagal dimuat.";
  }
}
function askText(message:string, initial=""):Promise<string|null> {
  const dialog = document.createElement("dialog");
  dialog.style.cssText = "width:min(420px,90vw);border:none;border-radius:14px;padding:24px;color:inherit";
  dialog.innerHTML = '<form method="dialog"><label><span style="display:block;white-space:pre-wrap;margin-bottom:12px"></span><input autofocus autocomplete="off" style="width:100%"></label><div class="form-actions"><button value="ok">Lanjutkan</button><button value="cancel" class="secondary">Batal</button></div></form>';
  dialog.querySelector("span")!.textContent = message;
  const input = dialog.querySelector("input")!;
  input.value = initial;
  document.body.append(dialog);
  return new Promise(resolve => {
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(dialog.returnValue === "ok" ? input.value : null);
    }, {once:true});
    dialog.addEventListener("keydown", event => event.stopPropagation());
    dialog.showModal();
    input.select();
  });
}

async function renderSaleDetail(session: Extract<BizniSession, { authenticated: true }>, saleId:string, search:string):Promise<void>{
  if(!appRoot)return;
  appRoot.innerHTML='<div class="page-heading"><div><p class="eyebrow">PENJUALAN</p><h1>Detail transaksi</h1></div><div class="heading-actions"><button id="detail-back" class="secondary">Kembali</button></div></div><section id="sale-detail" class="panel"><p class="muted">Memuat detail…</p></section>';
  document.querySelector<HTMLButtonElement>("#detail-back")?.addEventListener("click",()=>void renderSales(session,search));
  const host=document.getElementById("sale-detail");
  try{
    const sale=await window.bizni.getSale({saleId});if(!host)return;if(!sale){host.textContent="Transaksi tidak ditemukan.";return;}
    const status:Record<SaleHistoryRow["status"],string>={completed:"Selesai",voided:"Dibatalkan",partially_returned:"Retur sebagian",returned:"Diretur"};
    host.innerHTML=`<div class="section-heading"><div><h2>${escapeHtml(sale.invoiceNumber)}</h2><p class="muted">${escapeHtml(new Date(sale.createdAt).toLocaleString("id-ID"))} · ${escapeHtml(sale.branchName)}</p></div><strong>${escapeHtml(status[sale.status])}</strong></div>
    <div class="form-grid"><p>Pelanggan: <strong>${escapeHtml(sale.customerName||"Pelanggan umum")}</strong></p><p>Kasir: <strong>${escapeHtml(sale.cashierName)}</strong></p></div>
    <h3>Barang</h3><div class="sales-list">${sale.items.map(item=>`<div class="sale-row"><div><strong>${escapeHtml(item.productName)} ${escapeHtml(item.variantName)}</strong><span>SKU: ${escapeHtml(item.sku)}</span><span>${item.quantityMilli/1000} × ${moneyFormat(item.unitPrice)}${item.returnedQuantityMilli?` · Diretur: ${item.returnedQuantityMilli/1000}`:""}</span></div><strong>${moneyFormat(item.lineTotal)}</strong></div>`).join("")}</div>
    <div class="row"><span>Subtotal</span><strong>${moneyFormat(sale.subtotal)}</strong></div><div class="row"><span>Diskon</span><strong>${moneyFormat(sale.itemDiscountTotal+sale.transactionDiscount)}</strong></div><div class="row"><span>Pajak</span><strong>${moneyFormat(sale.taxAmount)}</strong></div><div class="row"><span>Biaya tambahan</span><strong>${moneyFormat(sale.shippingFee)}</strong></div><div class="row"><strong>Total</strong><strong>${moneyFormat(sale.grandTotal)}</strong></div><div class="row"><span>Dibayar</span><strong>${moneyFormat(sale.paidAmount)}</strong></div><div class="row"><span>Sisa tagihan</span><strong>${moneyFormat(sale.dueAmount)}</strong></div>
    <h3>Pembayaran</h3>${sale.payments.map(p=>`<div class="row"><span>${escapeHtml(p.methodName)} · ${escapeHtml(p.type)}</span><strong>${moneyFormat(p.amount)}</strong></div>`).join("")||'<p class="muted">Belum ada pembayaran.</p>'}${sale.note?`<p>Catatan: ${escapeHtml(sale.note)}</p>`:""}`;
    if(sale.status==="completed"||sale.status==="partially_returned"){
      host.innerHTML += '<div class="form-actions"><button id="return-sale" type="button" class="secondary">Proses retur barang</button></div>';
      document.querySelector<HTMLButtonElement>("#return-sale")?.addEventListener("click",async()=>{
        const selected:Array<{saleItemId:string;quantityMilli:number}>=[];
        let estimatedRefund=0;
        for(const item of sale.items){
          const remaining=item.quantityMilli-item.returnedQuantityMilli;
          if(remaining<=0)continue;
          const answer=await askText(item.productName+" · "+item.sku+"\\nTerjual: "+(item.quantityMilli/1000)+"\\nSudah diretur: "+(item.returnedQuantityMilli/1000)+"\\nSisa dapat diretur: "+(remaining/1000)+"\\nJumlah retur (0 untuk lewati):","0");
          if(answer===null)return;
          const quantity=Number(answer);
          if(!Number.isFinite(quantity)||quantity<0||Math.round(quantity*1000)!==quantity*1000||quantity*1000>remaining){window.alert("Jumlah retur tidak valid.");return;}
          const quantityMilli=Math.round(quantity*1000);
          if(quantityMilli>0){selected.push({saleItemId:item.id,quantityMilli});estimatedRefund+=refundShare(sale.items,sale.grandTotal-sale.shippingFee,item.id,quantityMilli);}
        }
        if(!selected.length){window.alert("Belum ada barang yang dipilih.");return;}
        const reason=await askText("Alasan retur:");if(reason===null)return;
        if(!reason.trim()){window.alert("Alasan retur wajib diisi.");return;}
        const restock=window.confirm("Kembalikan barang ke stok? Pilih Batal jika barang tidak layak dijual kembali.");
        let refundMethodId:string|null=null;
        if(estimatedRefund>0){
          const methods=await window.bizni.getPosPaymentMethods();
          if(!methods.length){window.alert("Belum ada metode pembayaran aktif untuk pengembalian dana.");return;}
          const options=methods.map((m,i)=>(i+1)+". "+m.name).join("\\n");
          const choice=await askText("Estimasi pengembalian dana: "+moneyFormat(estimatedRefund)+"\\nPilih metode pengembalian:\\n"+options,"1");
          if(choice===null)return;
          const index=Number(choice)-1;
          if(!Number.isInteger(index)||!methods[index]){window.alert("Metode pengembalian tidak valid.");return;}
          refundMethodId=methods[index].id;
        }
        if(!window.confirm("Konfirmasi retur "+selected.length+" jenis barang? Proses ini tidak dapat dibatalkan."))return;
        try{
          const result=await window.bizni.returnSale({id:crypto.randomUUID(),saleId:sale.id,refundMethodId,reason:reason.trim(),restock,createdAt:new Date().toISOString(),items:selected});
          window.alert("Retur berhasil dicatat. Nomor: "+result.returnNumber+" · Pengembalian: "+moneyFormat(result.refundAmount));
          await renderSaleDetail(session,saleId,search);
        }catch(error){window.alert(error instanceof Error?error.message:"Retur gagal diproses.");}
      });
    }
    if (sale.status === "completed") {
      host.insertAdjacentHTML("beforeend", '<div class="form-actions"><button id="void-sale" class="secondary">Batalkan penjualan</button></div>');
      const button = host.querySelector<HTMLButtonElement>("#void-sale")!;
      button.onclick = async () => {
        const reason = await askText("Alasan pembatalan " + sale.invoiceNumber + " (3–500 karakter)");
        if (reason === null || !confirm("Batalkan " + sale.invoiceNumber + " dan kembalikan stok? Pengembalian dana ke pelanggan dilakukan secara manual. Tindakan ini permanen.")) return;
        button.disabled = true;
        try {
          await window.bizni.voidSale({saleId,reason});
          await renderSaleDetail(session,saleId,search);
        } catch (error) {
          alert(error instanceof Error ? error.message : "Pembatalan gagal.");
          button.disabled = false;
        }
      };
    }
    host.insertAdjacentHTML("beforeend", '<div class="form-actions"><button id="reprint-sale" type="button">Cetak ulang nota</button></div>');
    document.querySelector<HTMLButtonElement>("#reprint-sale")?.addEventListener("click",async()=>{const settings=readPrintSettings();try{await window.bizni.printSale({saleId:sale.id,paperWidth:settings.paperWidth,printerName:settings.printerName||null});window.alert("Nota dikirim ke printer.");}catch(error){window.alert(error instanceof Error?error.message:"Gagal mencetak nota.");}});
  }catch(error){if(host)host.textContent=error instanceof Error?error.message:"Detail transaksi gagal dimuat.";}
}
async function renderReceivables(session:Extract<BizniSession,{authenticated:true}>,search="",status:"open"|"partial"|"paid"|"all"="open"):Promise<void>{
 if(!appRoot)return;
 appRoot.innerHTML=`
 <div class="page-heading"><div><p class="eyebrow">KEUANGAN</p><h1>Piutang pelanggan</h1><p class="description">Pantau tagihan penjualan kredit, jatuh tempo, pembayaran sebagian, dan pelunasan.</p></div><div class="heading-actions"><button id="receivables-back" class="secondary" type="button">Dashboard</button></div></div>
 <section class="panel recent-panel"><form id="receivables-filter" class="search-bar"><input name="search" value="${escapeHtml(search)}" placeholder="Cari nomor nota atau pelanggan…"/><select name="status"><option value="open" ${status==="open"?"selected":""}>Belum lunas</option><option value="partial" ${status==="partial"?"selected":""}>Dibayar sebagian</option><option value="paid" ${status==="paid"?"selected":""}>Lunas</option><option value="all" ${status==="all"?"selected":""}>Semua status</option></select><button type="submit">Cari</button></form><div id="receivables-list"><p class="muted">Memuat piutang…</p></div></section>`;
 document.querySelector("#receivables-back")?.addEventListener("click",()=>void renderHome(session));
 document.querySelector<HTMLFormElement>("#receivables-filter")?.addEventListener("submit",event=>{
  event.preventDefault();const data=new FormData(event.currentTarget as HTMLFormElement);
  const nextStatus=String(data.get("status")) as "open"|"partial"|"paid"|"all";
  void renderReceivables(session,String(data.get("search")??"").trim(),nextStatus);
 });
 const host=document.getElementById("receivables-list");
 try{
  const rows=await window.bizni.listReceivables({search,status});if(!host)return;
  const labels={open:"Belum lunas",partial:"Dibayar sebagian",paid:"Lunas"};
  host.innerHTML=rows.length?`<div class="sales-list">${rows.map(row=>`<article class="sale-row"><div><strong>${escapeHtml(row.invoiceNumber)} · ${escapeHtml(row.customerName)}</strong><span>Jatuh tempo: ${row.dueDate?escapeHtml(new Date(row.dueDate+"T00:00:00+07:00").toLocaleDateString("id-ID")):"Tidak ditentukan"} · ${labels[row.status]}</span><span>Tagihan ${moneyFormat(row.originalAmount)} · Terbayar ${moneyFormat(row.paidAmount)} · Sisa ${moneyFormat(row.balance)}</span><span>${row.paymentCount} pembayaran</span></div><button type="button" class="secondary small" data-receivable-id="${escapeHtml(row.id)}">Detail & bayar</button></article>`).join("")}</div>`:'<p class="muted">Tidak ada piutang pada filter ini.</p>';
  host.querySelectorAll<HTMLButtonElement>("[data-receivable-id]").forEach(button=>button.addEventListener("click",()=>void renderReceivableDetail(session,button.dataset.receivableId||"",search,status)));
 }catch(error){if(host)host.textContent=error instanceof Error?error.message:"Daftar piutang gagal dimuat.";}
}
async function renderReceivableDetail(session:Extract<BizniSession,{authenticated:true}>,receivableId:string,search:string,status:"open"|"partial"|"paid"|"all"):Promise<void>{
 if(!appRoot)return;
 appRoot.innerHTML='<div class="page-heading"><div><p class="eyebrow">KEUANGAN</p><h1>Detail piutang</h1></div><div class="heading-actions"><button id="receivable-back" class="secondary" type="button">Kembali</button></div></div><section id="receivable-detail" class="panel"><p class="muted">Memuat detail…</p></section>';
 document.querySelector("#receivable-back")?.addEventListener("click",()=>void renderReceivables(session,search,status));
 const host=document.getElementById("receivable-detail");if(!host)return;
 try{
  const detail=await window.bizni.getReceivable({receivableId});if(!detail){host.textContent="Piutang tidak ditemukan.";return;}
  let methods:ReceivablePaymentMethod[]=[];
  try{methods=await window.bizni.listReceivablePaymentMethods();}catch{/* View-only users can still inspect payment history. */}
  const statusLabel={open:"Belum lunas",partial:"Dibayar sebagian",paid:"Lunas"};
  host.innerHTML=`
   <div class="section-heading"><div><p class="eyebrow">${escapeHtml(detail.invoiceNumber)}</p><h2>${escapeHtml(detail.customerName)}</h2><p class="muted">${escapeHtml(detail.branchName)} · ${detail.customerWhatsapp?escapeHtml(detail.customerWhatsapp):"Tanpa nomor WhatsApp"}</p></div><strong>${statusLabel[detail.status]}</strong></div>
   <div class="stats-grid"><article class="stat-card"><span>Tagihan awal</span><strong>${moneyFormat(detail.originalAmount)}</strong></article><article class="stat-card"><span>Sudah dibayar</span><strong>${moneyFormat(detail.paidAmount)}</strong></article><article class="stat-card"><span>Sisa tagihan</span><strong>${moneyFormat(detail.balance)}</strong></article></div>
   <p class="muted">Jatuh tempo: ${detail.dueDate?escapeHtml(new Date(detail.dueDate+"T00:00:00+07:00").toLocaleDateString("id-ID")):"Tidak ditentukan"} · Dibuat ${escapeHtml(new Date(detail.createdAt).toLocaleString("id-ID"))}</p>
   <div class="section-heading"><div><p class="eyebrow">RIWAYAT</p><h2>Pembayaran</h2></div></div>
   ${detail.payments.length?`<div class="sales-list">${detail.payments.map(payment=>`<div class="sale-row"><div><strong>${moneyFormat(payment.amount)} · ${escapeHtml(payment.methodName)}</strong><span>${escapeHtml(new Date(payment.paidAt).toLocaleString("id-ID"))} · ${escapeHtml(payment.createdByName)}</span><span>Referensi: ${escapeHtml(payment.reference||"—")}</span></div></div>`).join("")}</div>`:'<p class="muted">Belum ada pembayaran.</p>'}
   ${detail.balance>0&&methods.length?`<form id="receivable-payment-form" class="form-grid"><input type="hidden" name="clientTxId" value="${crypto.randomUUID()}"/><h2>Catat pembayaran</h2><label>Metode pembayaran<select name="paymentMethodId" required>${methods.map(method=>`<option value="${escapeHtml(method.id)}">${escapeHtml(method.name)}</option>`).join("")}</select></label><label>Nominal pembayaran<input name="amount" type="number" min="1" max="${detail.balance}" step="1" value="${detail.balance}" required/></label><label>Referensi (opsional)<input name="reference" maxlength="120" placeholder="Nomor transfer atau catatan"/></label><p id="receivable-payment-message" class="message" role="status"></p><div class="form-actions"><button type="submit">Simpan pembayaran</button></div></form>`:detail.balance>0?'<p class="muted">Akun ini hanya memiliki izin melihat piutang. Minta pemilik atau petugas berwenang mencatat pembayaran.</p>':'<p class="message success">Piutang sudah lunas.</p>'}`;
  document.querySelector<HTMLFormElement>("#receivable-payment-form")?.addEventListener("submit",async event=>{
   event.preventDefault();const form=event.currentTarget as HTMLFormElement,data=new FormData(form);
   const button=form.querySelector<HTMLButtonElement>('button[type="submit"]')!,message=document.getElementById("receivable-payment-message")!;
   const amount=Number(data.get("amount"));
   if(!Number.isSafeInteger(amount)||amount<=0||amount>detail.balance){message.className="message error";message.textContent="Nominal harus bilangan Rupiah positif dan tidak melebihi sisa tagihan.";return;}
   button.disabled=true;
   try{await window.bizni.collectReceivable({receivableId,paymentMethodId:String(data.get("paymentMethodId")),clientTxId:String(data.get("clientTxId")),amount,reference:String(data.get("reference")||"")||null});
    await renderReceivableDetail(session,receivableId,search,status);
   }catch(error){message.className="message error";message.textContent=error instanceof Error?error.message:"Pembayaran piutang gagal dicatat.";button.disabled=false;}
  });
 }catch(error){host.textContent=error instanceof Error?error.message:"Detail piutang gagal dimuat.";}
}
function reportCards(cards:Array<[string,string]>):string {
 return `<section class="stats-grid report-stats">${cards.map(([label,value])=>`<article class="stat-card"><span>${label}</span><strong>${value}</strong></article>`).join("")}</section>`;
}
function renderPurchaseReport(report:ReportData):string {
 const p=report.purchasing,number=new Intl.NumberFormat("id-ID");
 return `<div class="report-view" data-report-view="purchasing" hidden>
 ${reportCards([["Jumlah pesanan (periode)",number.format(p.orders)],["Nilai pesanan (periode)",moneyFormat(p.orderedAmount)],["Dibayar (periode)",moneyFormat(p.paidInPeriod)],["Retur (periode)",moneyFormat(p.returnedInPeriod)],["Sisa tagihan saat ini",moneyFormat(p.balance)],["Lewat jatuh tempo saat ini",moneyFormat(p.overdueBalance)]])}
 <section class="panel"><div class="section-heading"><div><h2>Rincian supplier</h2><p class="muted">Sisa tagihan dari seluruh pesanan aktif dikurangi pembayaran dan retur; mencakup barang yang belum diterima. Jatuh tempo kosong tidak dihitung terlambat.</p></div></div>
 ${p.suppliers.length?`<div class="report-table-wrap" tabindex="0" role="region" aria-label="Rincian supplier"><table class="report-table"><thead><tr><th>Supplier</th><th>Pesanan</th><th>Nilai pesanan</th><th>Dibayar</th><th>Retur</th><th>Sisa saat ini</th><th>Terlambat saat ini</th></tr></thead><tbody>${p.suppliers.map(row=>`<tr><td>${escapeHtml(row.supplierName)}</td><td>${number.format(row.orders)}</td><td>${moneyFormat(row.orderedAmount)}</td><td>${moneyFormat(row.paidInPeriod)}</td><td>${moneyFormat(row.returnedInPeriod)}</td><td>${moneyFormat(row.balance)}</td><td>${moneyFormat(row.overdueBalance)}</td></tr>`).join("")}</tbody></table></div>`:'<p class="empty-state">Belum ada transaksi atau tagihan supplier.</p>'}</section>
 </div>`;
}
function renderStockReport(report:ReportData):string {
 const s=report.stock,number=new Intl.NumberFormat("id-ID");
 return `<div class="report-view" data-report-view="stock" hidden>
 ${reportCards([["Estimasi nilai stok bermodal",moneyFormat(s.knownValue)],["Gudang",number.format(s.warehouseCount)],["Stok tanpa harga modal",number.format(s.missingCostRows)],["Baris stok negatif",number.format(s.negativeRows)]])}
 <section class="panel"><div class="section-heading"><div><h2>Persediaan per gudang</h2><p class="muted">Snapshot saat laporan dimuat, bukan nilai historis. Kuantitas × harga modal master saat ini; stok tanpa harga modal tidak termasuk estimasi. Stok negatif tetap ditampilkan.</p></div></div>
 ${s.rows.length?`<label>Cari barang atau gudang<input type="search" id="stock-report-search" placeholder="Nama, SKU atau gudang" /></label><div class="report-table-wrap" tabindex="0" role="region" aria-label="Nilai persediaan"><table class="report-table"><thead><tr><th>Gudang</th><th>Produk</th><th>SKU</th><th>Kuantitas</th><th>Harga modal</th><th>Estimasi nilai</th></tr></thead><tbody id="stock-report-rows">${s.rows.map(row=>`<tr><td>${escapeHtml(row.warehouseName)}</td><td>${escapeHtml(row.productName)} · ${escapeHtml(row.variantName)}</td><td>${escapeHtml(row.sku)}</td><td>${quantityFormat(row.quantityMilli)}</td><td>${row.costPrice===0?"Belum diisi":moneyFormat(row.costPrice)}</td><td>${row.value===null?"—":moneyFormat(row.value)}</td></tr>`).join("")}</tbody></table></div><p id="stock-report-count" class="muted" role="status">${s.rows.length} baris stok</p>`:'<p class="empty-state">Belum ada saldo persediaan pada cabang ini.</p>'}</section>
 </div>`;
}
function statementRows(rows:Array<[string,number|null,boolean?]>):string{
 return rows.map(([label,value,total])=>`<tr class="${total?"finance-total-row":""}"><th scope="row">${escapeHtml(label)}</th><td>${value===null?"Belum dapat dihitung":moneyFormat(value)}</td></tr>`).join("");
}
function profitRows(report:ReportData):Array<[string,number|null,boolean?]>{
 const p=report.profit;
 return [["Penjualan barang tanpa pajak",p.merchandiseSales],["Retur barang tanpa pajak",-p.merchandiseReturns],
  ["Pembatalan barang tanpa pajak",-p.merchandiseVoids],["Pendapatan barang bersih",p.netMerchandise,true],
  ["Harga pokok penjualan",-p.salesCost],["Pemulihan modal retur masuk stok",p.restoredReturnCost],
  ["Pemulihan modal pembatalan",p.restoredVoidCost],["Laba kotor barang",p.grossProfit,true],
  ["Pendapatan ongkos kirim",p.shippingIncome],["Biaya operasional tercatat",-p.operatingExpenses],["Estimasi laba operasional",p.operatingProfit,true]];
}
function fundsRows(report:ReportData):Array<[string,number|null,boolean?]>{
 const f=report.funds;
 return [["Penerimaan penjualan",f.saleReceipts],["Penerimaan cicilan piutang",f.receivableReceipts],
  ["Kas masuk manual",f.manualCashIn],["Total dana masuk",f.totalIn,true],["Pengembalian retur",-f.refundOut],
  ["Pengembalian pembatalan",-f.voidRefundOut],["Pembayaran supplier",-f.supplierPayments],["Kas keluar manual",-f.manualCashOut],
  ["Biaya operasional",-f.expenses],["Total dana keluar",-f.totalOut,true],["Perubahan dana tercatat",f.netMovement,true]];
}
function renderProfitReport(report:ReportData):string{
 const p=report.profit,profit=(value:number|null)=>value===null?"Belum lengkap":moneyFormat(value);
 return `<div class="report-view" data-report-view="profit" hidden>
 ${reportCards([["Pendapatan barang bersih",moneyFormat(p.netMerchandise)],["HPP tercatat",moneyFormat(p.netCost)],["Laba kotor barang",profit(p.grossProfit)],["Estimasi laba operasional",profit(p.operatingProfit)]])}
 ${p.missingCostLines?`<div class="finance-warning" role="status"><strong>Harga modal belum lengkap</strong><p>${p.missingCostLines} baris transaksi terkait memiliki harga modal nol. Laba disembunyikan agar tidak menampilkan angka yang menyesatkan.</p></div>`:""}
 <section class="panel"><div class="section-heading"><div><h2>Laba rugi operasional</h2><p class="muted">Penjualan diakui saat transaksi, retur dan void pada tanggal terjadinya. HPP memakai harga modal saat penjualan; biaya hanya dari pengeluaran operasional yang tercatat.</p></div></div>
 <div class="report-table-wrap" role="region" aria-label="Rincian laba rugi" tabindex="0"><table class="report-table finance-statement"><thead><tr><th>Komponen</th><th>Nominal</th></tr></thead><tbody>${statementRows(profitRows(report))}</tbody></table></div>
 <div class="finance-note"><strong>Pajak penjualan bersih: ${moneyFormat(p.netTax)}</strong><p class="muted">Pajak tidak termasuk pendapatan; alokasi pajak retur berdasarkan proporsi refund. Ongkos kirim dipisahkan dari penjualan barang. Belum mencakup depresiasi, biaya di luar aplikasi, pajak penghasilan, dan penyesuaian akuntansi lainnya.</p></div></section></div>`;
}
function renderFundsReport(report:ReportData):string{
 const f=report.funds;
 return `<div class="report-view" data-report-view="funds" hidden>
 ${reportCards([["Dana masuk tercatat",moneyFormat(f.totalIn)],["Dana keluar tercatat",moneyFormat(f.totalOut)],["Perubahan dana",moneyFormat(f.netMovement)]])}
 <section class="panel"><div class="section-heading"><div><h2>Arus dana tercatat</h2><p class="muted">Mencakup transaksi tunai maupun non-tunai. Penerimaan piutang dan pengembalian dana yang tercatat di laci kas tidak dijumlahkan dua kali.</p></div></div>
 <div class="report-table-wrap" role="region" aria-label="Rincian arus dana" tabindex="0"><table class="report-table finance-statement"><thead><tr><th>Komponen</th><th>Nominal</th></tr></thead><tbody>${statementRows(fundsRows(report))}</tbody></table></div>
 <div class="finance-note"><strong>Bukan saldo rekening atau uang fisik</strong><p class="muted">Arus dana ini hanya berasal dari transaksi tercatat. Pembayaran transfer, QRIS dan refund eksternal memerlukan verifikasi mandiri. Modal awal, pindah uang antar-rekening, serta pengeluaran di luar aplikasi tidak otomatis direkonsiliasi.</p></div>
 </section></div>`;
}
async function renderReports(session:Extract<BizniSession,{authenticated:true}>,startDate?:string,endDate?:string,branchId=session.branchId,tab="sales"):Promise<void>{
 if(!appRoot)return;
 const today=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Jakarta",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
 const from=startDate??new Date(Date.parse(today+"T00:00:00Z")-6*86_400_000).toISOString().slice(0,10);
 const to=endDate??today;
 const branches=await window.bizni.listBranches().catch(()=>[{id:session.branchId,name:session.branchName,code:""}]);
 const selectedBranch=branches.some(branch=>branch.id===branchId)?branchId:session.branchId;
 appRoot.innerHTML=`
 <div class="page-heading"><div><h1>Laporan usaha</h1><p class="description">Laporan penjualan, laba rugi, arus dana, supplier, dan persediaan per cabang.</p></div><div class="heading-actions"><button id="reports-back" class="secondary" type="button">Dashboard</button></div></div>
 <section class="panel"><form id="reports-filter" class="report-filter"><label>Cabang<select name="branchId" id="report-branch">${branches.map(branch=>`<option value="${escapeHtml(branch.id)}" ${branch.id===selectedBranch?"selected":""}>${escapeHtml(branch.name)}</option>`).join("")}</select></label><label>Tanggal awal<input type="date" name="startDate" value="${escapeHtml(from)}" required/></label><label>Tanggal akhir<input type="date" name="endDate" value="${escapeHtml(to)}" required/></label><div class="form-actions"><button type="submit">Tampilkan laporan</button></div></form></section>
 <div id="report-content"><p class="muted">Memuat laporan…</p></div>`;
 document.querySelector("#reports-back")?.addEventListener("click",()=>void renderHome(session));
 document.querySelector<HTMLFormElement>("#reports-filter")?.addEventListener("submit",event=>{
  event.preventDefault();const form=event.currentTarget as HTMLFormElement;const button=form.querySelector<HTMLButtonElement>("button[type=submit]")!;if(button.disabled)return;button.disabled=true;form.setAttribute("aria-busy","true");const data=new FormData(form);
  void renderReports(session,String(data.get("startDate")),String(data.get("endDate")),String(data.get("branchId")),document.querySelector("[data-report-tab][aria-pressed=true]")?.getAttribute("data-report-tab")??"sales");
 });
 const host=document.getElementById("report-content");
 try{
  const report=await window.bizni.getReports({startDate:from,endDate:to,branchId:selectedBranch});if(!host)return;
  const summary=report.summary,number=new Intl.NumberFormat("id-ID");
  const cards=[
   ["Transaksi",number.format(summary.transactions)],["Penjualan kotor",moneyFormat(summary.grossSales)],
   ["Retur",moneyFormat(summary.refunds)],["Penjualan bersih",moneyFormat(summary.netSales)],
   ["Diskon",moneyFormat(summary.discounts)],["Pajak",moneyFormat(summary.tax)],
   ["Dibayar saat transaksi",moneyFormat(summary.paidAtSale)],["Sisa tagihan saat penjualan",moneyFormat(summary.outstandingAtSale)],["Sisa kini dari penjualan periode ini",moneyFormat(summary.currentOutstanding)],
   ["Piutang baru",moneyFormat(summary.receivablesCreated)],["Pembayaran piutang",moneyFormat(summary.receivablesCollected)],
   ["Kas masuk",moneyFormat(summary.cashIn)],["Kas keluar",moneyFormat(summary.cashOut)],
   ["Pengeluaran",moneyFormat(summary.expenses)]
  ];
  host.innerHTML=`
   <div class="report-toolbar"><div><strong id="report-branch-name">${escapeHtml(report.branch.name)}</strong><p class="muted">${escapeHtml(from)} – ${escapeHtml(to)} · WIB</p></div><button id="export-report-csv" class="secondary" type="button">Ekspor semua (CSV)</button></div>
   <div class="report-tabs" role="group" aria-label="Jenis laporan">
    <button type="button" class="secondary" data-report-tab="sales" aria-pressed="false">${svgIcon("chart")} Penjualan & kas</button>
    <button type="button" class="secondary" data-report-tab="profit" aria-pressed="false">${svgIcon("chart")} Laba rugi</button>
    <button type="button" class="secondary" data-report-tab="journal" aria-pressed="false">${svgIcon("receipt")} Jurnal</button>
    <button type="button" class="secondary" data-report-tab="funds" aria-pressed="false">${svgIcon("wallet")} Arus dana</button>
    <button type="button" class="secondary" data-report-tab="purchasing" aria-pressed="false">${svgIcon("truck")} Pembelian & supplier</button>
    <button type="button" class="secondary" data-report-tab="stock" aria-pressed="false">${svgIcon("warehouse")} Nilai persediaan</button>
   </div>
   <div class="report-view" data-report-view="sales" hidden>
   <section class="stats-grid report-stats">${cards.map(([label,value])=>`<article class="stat-card"><span>${label}</span><strong>${value}</strong></article>`).join("")}</section>
   <section class="panel recent-panel"><div class="section-heading"><div><p class="eyebrow">TREN HARIAN</p><h2>Penjualan per hari</h2></div></div>
    ${report.daily.length?`<div class="report-table-wrap"><table class="report-table"><thead><tr><th>Tanggal</th><th>Transaksi</th><th>Penjualan kotor</th><th>Retur</th><th>Penjualan bersih</th><th>Dibayar saat transaksi</th></tr></thead><tbody>${report.daily.map(row=>`<tr><td>${escapeHtml(new Date(row.date+"T00:00:00+07:00").toLocaleDateString("id-ID"))}</td><td>${number.format(row.transactions)}</td><td>${moneyFormat(row.grossSales)}</td><td>${moneyFormat(row.refunds)}</td><td>${moneyFormat(row.netSales)}</td><td>${moneyFormat(row.paid)}</td></tr>`).join("")}</tbody></table></div>`:'<p class="muted">Belum ada transaksi pada periode ini.</p>'}
   </section>
   <section class="panel recent-panel"><div class="section-heading"><div><p class="eyebrow">METODE PEMBAYARAN</p><h2>Penerimaan per metode</h2></div></div>
    ${report.payments.length?`<div class="report-table-wrap"><table class="report-table"><thead><tr><th>Metode</th><th>Jenis</th><th>Jumlah transaksi/tagihan</th><th>Total diterima</th></tr></thead><tbody>${report.payments.map(row=>`<tr><td>${escapeHtml(row.methodName)}</td><td>${escapeHtml(row.type)}</td><td>${number.format(row.transactionCount)}</td><td>${moneyFormat(row.amount)}</td></tr>`).join("")}</tbody></table></div>`:'<p class="muted">Belum ada penerimaan pembayaran.</p>'}
   </section>
   <section class="panel recent-panel"><div class="section-heading"><div><p class="eyebrow">PRODUK TERLARIS</p><h2>Penjualan per produk</h2></div></div>
    ${report.topProducts.length?`<div class="report-table-wrap"><table class="report-table"><thead><tr><th>Produk</th><th>SKU</th><th>Qty bersih</th><th>Penjualan bersih item</th></tr></thead><tbody>${report.topProducts.map(row=>`<tr><td>${escapeHtml(row.productName)} · ${escapeHtml(row.variantName)}</td><td>${escapeHtml(row.sku)}</td><td>${quantityFormat(row.quantityMilli)}</td><td>${moneyFormat(row.netSales)}</td></tr>`).join("")}</tbody></table></div>`:'<p class="muted">Belum ada penjualan produk pada periode ini.</p>'}
   </section></div>
   ${renderProfitReport(report)}
   <section class="report-view panel" data-report-view="journal" hidden>
    <h2>Jurnal ringkas periode</h2>
    <p class="muted">Mutasi dari transaksi tercatat, tanpa saldo awal. Pembayaran supplier dan kas manual perlu diklasifikasi lebih lanjut. Penerimaan memakai nilai baris pesanan sesuai jumlah diterima. Pajak dan biaya tingkat pesanan, diskon global, serta penyesuaian stok belum dijurnal.</p>
    ${report.profit.missingCostLines?'<p class="finance-warning">Harga modal belum lengkap. HPP dan persediaan hanya mencakup nilai tercatat.</p>':""}
    <div class="report-table-wrap" tabindex="0"><table class="report-table"><thead><tr><th>Transaksi</th><th>Akun</th><th>Debit</th><th>Kredit</th></tr></thead>
    <tbody>${report.journal.rows.map(row=>`<tr><td>${escapeHtml(row.event)}</td><td>${escapeHtml(row.account)}</td><td>${row.debit?moneyFormat(row.debit):"—"}</td><td>${row.credit?moneyFormat(row.credit):"—"}</td></tr>`).join("")}</tbody>
    <tfoot><tr><th colspan="2">Total</th><th>${moneyFormat(report.journal.debit)}</th><th>${moneyFormat(report.journal.credit)}</th></tr></tfoot></table></div></section>
   ${renderFundsReport(report)}
   ${renderPurchaseReport(report)}
   ${renderStockReport(report)}`;
  function chooseReportTab(value:string){
   host!.querySelectorAll<HTMLButtonElement>("[data-report-tab]").forEach(button=>button.setAttribute("aria-pressed",String(button.dataset.reportTab===value)));
   host!.querySelectorAll<HTMLElement>("[data-report-view]").forEach(view=>view.hidden=view.dataset.reportView!==value);
  }
  host.querySelectorAll<HTMLButtonElement>("[data-report-tab]").forEach(button=>button.addEventListener("click",()=>chooseReportTab(button.dataset.reportTab!)));
  chooseReportTab(["sales","profit","journal","funds","purchasing","stock"].includes(tab)?tab:"sales");
  host.querySelector<HTMLInputElement>("#stock-report-search")?.addEventListener("input",event=>{
   const query=(event.currentTarget as HTMLInputElement).value.trim().toLocaleLowerCase("id-ID");
   let visible=0;host.querySelectorAll<HTMLTableRowElement>("#stock-report-rows tr").forEach((row,index)=>{const data=report.stock.rows[index]!;row.hidden=![data.warehouseName,data.productName,data.variantName,data.sku].join(" ").toLocaleLowerCase("id-ID").includes(query);if(!row.hidden)visible++;});
   host.querySelector("#stock-report-count")!.textContent=visible+" dari "+report.stock.rows.length+" baris stok";
  });
  document.querySelector<HTMLButtonElement>("#export-report-csv")?.addEventListener("click",()=>{
   const cell=(v:string|number)=>{const raw=String(v);const safe=typeof v==="string"&&/^[\s]*[=+@-]/.test(raw)&&!/^[-+]?[0-9]+(?:\.[0-9]+)?$/.test(raw)?"'"+raw:raw;return '"'+safe.replace(/"/g,'""')+'"';};
   const rows:string[][]=[
    ["Bagian","Tanggal/Produk/Metode","Rincian","Jumlah","Nominal"],
    ["Periode",from,to,"",""],
    ["Cabang",report.branch.name,"","",""],
    ["Ringkasan","Transaksi","","",String(summary.transactions)],
    ["Ringkasan","Penjualan kotor","","",String(summary.grossSales)],
    ["Ringkasan","Retur","","",String(summary.refunds)],
    ["Ringkasan","Penjualan bersih","","",String(summary.netSales)],
    ["Ringkasan","Diskon","","",String(summary.discounts)],
    ["Ringkasan","Pajak","","",String(summary.tax)],
    ["Ringkasan","Dibayar saat transaksi","","",String(summary.paidAtSale)],
    ["Ringkasan","Sisa tagihan saat penjualan","","",String(summary.outstandingAtSale)],
    ["Ringkasan","Sisa kini dari penjualan periode ini","","",String(summary.currentOutstanding)],
    ["Ringkasan","Piutang baru","","",String(summary.receivablesCreated)],
    ["Ringkasan","Pembayaran piutang","","",String(summary.receivablesCollected)],
    ["Ringkasan","Kas masuk","","",String(summary.cashIn)],
    ["Ringkasan","Kas keluar","","",String(summary.cashOut)],
    ["Ringkasan","Pengeluaran","","",String(summary.expenses)],
    ...report.daily.map(row=>["Harian",row.date,String(row.transactions)+" transaksi",String(row.netSales),String(row.paid)]),
    ...report.payments.map(row=>["Pembayaran",row.methodName,row.type,String(row.transactionCount),String(row.amount)]),
    ...report.topProducts.map(row=>["Produk",row.productName,row.variantName+" · "+row.sku,String(row.quantityMilli/1000),String(row.netSales)]),
    [],["Laba rugi operasional","Komponen","Nominal"],
    ...profitRows(report).map(([label,value])=>["Laba rugi",label,value===null?"Belum dapat dihitung":String(value)]),
    ["Laba rugi","Pajak penjualan bersih",String(report.profit.netTax)],
    ["Laba rugi","Baris harga modal belum lengkap",String(report.profit.missingCostLines)],
    [],["Jurnal ringkas","Transaksi","Akun","Debit","Kredit"],
    ...report.journal.rows.map(row=>["Jurnal",row.event,row.account,String(row.debit),String(row.credit)]),
    ["Jurnal","Total","",String(report.journal.debit),String(report.journal.credit)],
    [],["Arus dana tercatat","Komponen","Nominal"],
    ...fundsRows(report).map(([label,value])=>["Arus dana",label,String(value)]),
    [],["Pembelian","Supplier","Pesanan periode","Nilai pesanan periode","Dibayar periode","Retur periode","Sisa saat ini","Lewat jatuh tempo saat ini"],
    ...report.purchasing.suppliers.map(row=>["Supplier",row.supplierName,String(row.orders),String(row.orderedAmount),String(row.paidInPeriod),String(row.returnedInPeriod),String(row.balance),String(row.overdueBalance)]),
    [],["Stok saat ini","Gudang","Produk","Varian","SKU","Kuantitas","Harga modal saat ini","Estimasi nilai"],
    ...report.stock.rows.map(row=>["Stok",row.warehouseName,row.productName,row.variantName,row.sku,String(row.quantityMilli/1000),row.costPrice===0?"Belum diisi":String(row.costPrice),row.value===null?"":String(row.value)])
   ];
   const content=String.fromCharCode(0xfeff)+rows.map(row=>row.map(cell).join(",")).join(String.fromCharCode(13,10));
   const blob=new Blob([content],{type:"text/csv;charset=utf-8"});
   const url=URL.createObjectURL(blob),link=document.createElement("a");
   link.href=url;link.download="bizni-laporan-"+report.branch.name.replace(/[^a-zA-Z0-9_-]/g,"-")+"-"+from+"-"+to+".csv";
   document.body.append(link);link.click();link.remove();URL.revokeObjectURL(url);
  });
 }catch(error){if(host)host.innerHTML=`<p class="message error">${escapeHtml(error instanceof Error?error.message:"Laporan gagal dimuat.")}</p>`;}
}
const PERMISSION_LABELS:Record<Permission,string>={
 "dashboard.view":"Melihat dashboard","pos.access":"Mengakses kasir","sales.create":"Membuat penjualan",
 "sales.view":"Melihat penjualan","sales.discount":"Memberikan diskon","sales.void":"Membatalkan penjualan",
 "sales.return":"Memproses retur","sales.credit":"Penjualan kredit","products.view":"Melihat produk",
 "products.manage":"Mengelola produk","inventory.view":"Melihat persediaan","inventory.manage":"Mengelola persediaan",
 "purchases.view":"Melihat pembelian","purchases.manage":"Mengelola pembelian","customers.view":"Melihat pelanggan",
 "customers.create":"Menambah pelanggan","customers.manage":"Mengelola pelanggan","loyalty.manage":"Mengelola loyalitas",
 "receivables.view":"Melihat piutang","receivables.manage":"Mengelola piutang","cash.manage":"Mengelola kas",
 "reports.view":"Melihat laporan","branches.manage":"Mengelola cabang","users.manage":"Mengelola staf",
 "roles.manage":"Mengelola peran","settings.manage":"Mengelola pengaturan","audit.view":"Melihat audit log"
};
async function renderTeam(session:Extract<BizniSession,{authenticated:true}>):Promise<void>{
 if(!appRoot)return;
 let roles:TeamRole[]=[],staff:TeamStaff[]=[],branches:TeamBranch[]=[];
 try{roles=await window.bizni.listTeamRoles(); [staff,branches]=await Promise.all([window.bizni.listTeamStaff(),window.bizni.listTeamBranches()]);}
 catch(error){appRoot.innerHTML=`<div class="page-heading"><div><p class="eyebrow">PENGELOLAAN TIM</p><h1>Staf & hak akses</h1><p class="description">${escapeHtml(error instanceof Error?error.message:"Data tim tidak dapat dimuat.")}</p></div><button id="team-back" class="secondary" type="button">Dashboard</button></div>`;document.querySelector("#team-back")?.addEventListener("click",()=>void renderHome(session));return;}
 const groups=[
  {name:"Dashboard & kasir",codes:["dashboard.view","pos.access"]},
  {name:"Penjualan",codes:["sales.create","sales.view","sales.discount","sales.void","sales.return","sales.credit"]},
  {name:"Produk & persediaan",codes:["products.view","products.manage","inventory.view","inventory.manage"]},
  {name:"Pembelian & pelanggan",codes:["purchases.view","purchases.manage","customers.view","customers.create","customers.manage","loyalty.manage"]},
  {name:"Keuangan & laporan",codes:["receivables.view","receivables.manage","cash.manage","reports.view"]},
  {name:"Administrasi",codes:["branches.manage","users.manage","roles.manage","settings.manage","audit.view"]}
 ] as const;
 appRoot.innerHTML=`
 <div class="page-heading"><div><p class="eyebrow">PENGELOLAAN TIM</p><h1>Staf & hak akses</h1><p class="description">Buat akun staf lokal, atur peran, dan batasi akses berdasarkan cabang. Akun disimpan di perangkat ini.</p></div><div class="heading-actions"><button id="team-back" class="secondary" type="button">Dashboard</button></div></div>
 <section class="panel recent-panel"><div class="section-heading"><div><p class="eyebrow">AKUN PENGGUNA</p><h2>Daftar staf</h2></div><button id="new-staff" type="button">+ Tambah staf</button></div>
 <div id="team-staff-list">${staff.length?staff.map(person=>`<div class="sale-row"><div><strong>${escapeHtml(person.fullName)}</strong><span>@${escapeHtml(person.username)} · ${escapeHtml(person.roleName)} · ${person.allBranches?"Semua cabang":person.branchIds.length+" cabang"}</span><span>${person.status==="active"?"Aktif":"Dinonaktifkan"}</span></div>${roles.find(role=>role.id===person.roleId)?.code==="owner"?"":`<button class="secondary team-edit-staff" data-id="${escapeHtml(person.id)}" type="button">Ubah</button>`}</div>`).join(""):'<p class="muted">Belum ada akun staf.</p>'}</div>
 <form id="team-staff-form" class="panel form-grid" hidden><input type="hidden" name="id"/>
 <h2 id="staff-form-title">Tambah staf</h2>
 <label>Nama lengkap<input name="fullName" required minlength="2" maxlength="120"/></label>
 <label>Username<input name="username" required minlength="3" maxlength="60" autocomplete="off"/></label>
 <label>Kata sandi <span class="muted">(wajib untuk staf baru, kosongkan saat tidak diubah)</span><input name="password" type="password" minlength="8" maxlength="256" autocomplete="new-password"/></label>
 <label>Nomor telepon<input name="phone" maxlength="20"/></label>
 <label>Peran<select name="roleId" required><option value="">Pilih peran</option>${roles.filter(role=>!role.isSystem && role.code!=="owner").map(role=>`<option value="${escapeHtml(role.id)}">${escapeHtml(role.name)}</option>`).join("")}</select></label>
 <label>Status<select name="status"><option value="active">Aktif</option><option value="disabled">Nonaktif</option></select></label>
 <fieldset class="team-branches"><legend>Akses cabang</legend><div class="checkbox-grid">${branches.filter(b=>b.status==="active").map(b=>`<label><input type="checkbox" name="branchIds" value="${escapeHtml(b.id)}"/> ${escapeHtml(b.name)}</label>`).join("")}</div><label><input type="checkbox" name="allBranches"/> Akses semua cabang (termasuk cabang baru)</label></fieldset>
 <p id="team-staff-message" class="message" role="status"></p><div class="form-actions"><button type="submit">Simpan staf</button><button id="cancel-staff" class="secondary" type="button">Batal</button></div></form>
 </section>
 <section class="panel recent-panel"><div class="section-heading"><div><p class="eyebrow">HAK AKSES</p><h2>Peran pengguna</h2></div><button id="new-role" type="button">+ Buat peran</button></div>
 <div id="team-role-list">${roles.map(role=>`<div class="sale-row"><div><strong>${escapeHtml(role.name)} ${role.isSystem?'<span class="muted">(Bawaan)</span>':""}</strong><span>${escapeHtml(role.description??"Tanpa deskripsi")} · ${role.memberCount} staf · ${role.permissions.length} izin</span></div>${role.isSystem?"":`<button class="secondary team-edit-role" data-id="${escapeHtml(role.id)}" type="button">Ubah izin</button>`}</div>`).join("")}</div>
 <form id="team-role-form" class="panel form-grid" hidden><input type="hidden" name="id"/><h2 id="role-form-title">Buat peran</h2>
 <label>Nama peran<input name="name" required minlength="2" maxlength="80"/></label><label>Deskripsi<input name="description" maxlength="240"/></label>
 <div class="team-permissions">${groups.map(group=>`<fieldset><legend>${group.name}</legend><div class="checkbox-grid">${group.codes.map(code=>`<label><input type="checkbox" name="permissions" value="${code}"/> ${PERMISSION_LABELS[code as Permission]}</label>`).join("")}</div></fieldset>`).join("")}</div>
 <p id="team-role-message" class="message" role="status"></p><div class="form-actions"><button type="submit">Simpan peran</button><button id="cancel-role" class="secondary" type="button">Batal</button></div></form>
 </section>`;
 document.querySelector<HTMLButtonElement>("#team-back")?.addEventListener("click",()=>void renderHome(session));
 const staffForm=document.querySelector<HTMLFormElement>("#team-staff-form")!;
 const roleForm=document.querySelector<HTMLFormElement>("#team-role-form")!;
 const resetStaff=()=>{staffForm.reset();staffForm.hidden=true;staffForm.querySelector<HTMLInputElement>('input[name="id"]')!.value="";};
 const resetRole=()=>{roleForm.reset();roleForm.hidden=true;roleForm.querySelector<HTMLInputElement>('input[name="id"]')!.value="";};
 document.querySelector("#new-staff")?.addEventListener("click",()=>{resetStaff();staffForm.hidden=false;document.getElementById("staff-form-title")!.textContent="Tambah staf";const branchInputs=[...staffForm.querySelectorAll<HTMLInputElement>('input[name="branchIds"]')];const branch=branchInputs.find(input=>input.value===session.branchId)??branchInputs[0];if(branch)branch.checked=true;const cashier=roles.find(role=>role.code==="cashier"&&!role.isSystem);if(cashier)(staffForm.elements.namedItem("roleId") as HTMLSelectElement).value=cashier.id;staffForm.scrollIntoView({behavior:"smooth",block:"center"});staffForm.querySelector<HTMLInputElement>('input[name="fullName"]')?.focus();});
 document.querySelector("#new-role")?.addEventListener("click",()=>{resetRole();roleForm.hidden=false;roleForm.scrollIntoView({behavior:"smooth",block:"center"});});
 document.querySelector("#cancel-staff")?.addEventListener("click",resetStaff);
 document.querySelector("#cancel-role")?.addEventListener("click",resetRole);
 document.querySelectorAll<HTMLButtonElement>(".team-edit-staff").forEach(button=>button.addEventListener("click",()=>{
  const person=staff.find(item=>item.id===button.dataset.id);if(!person)return;staffForm.reset();staffForm.hidden=false;
  staffForm.querySelector<HTMLInputElement>('input[name="id"]')!.value=person.id;
  (staffForm.elements.namedItem("fullName") as HTMLInputElement).value=person.fullName;
  (staffForm.elements.namedItem("username") as HTMLInputElement).value=person.username;
  (staffForm.elements.namedItem("phone") as HTMLInputElement).value=person.phone??"";
  (staffForm.elements.namedItem("roleId") as HTMLSelectElement).value=person.roleId;
  (staffForm.elements.namedItem("status") as HTMLSelectElement).value=person.status;
  staffForm.querySelectorAll<HTMLInputElement>('input[name="branchIds"]').forEach(input=>input.checked=person.branchIds.includes(input.value));
  (staffForm.elements.namedItem("allBranches") as HTMLInputElement).checked=person.allBranches;
  staffForm.querySelector<HTMLInputElement>('input[name="password"]')!.value="";
  document.getElementById("staff-form-title")!.textContent="Ubah staf";
  staffForm.scrollIntoView({behavior:"smooth",block:"center"});
 }));
 document.querySelectorAll<HTMLButtonElement>(".team-edit-role").forEach(button=>button.addEventListener("click",()=>{
  const role=roles.find(item=>item.id===button.dataset.id);if(!role)return;roleForm.reset();roleForm.hidden=false;
  roleForm.querySelector<HTMLInputElement>('input[name="id"]')!.value=role.id;
  (roleForm.elements.namedItem("name") as HTMLInputElement).value=role.name;
  (roleForm.elements.namedItem("description") as HTMLInputElement).value=role.description??"";
  roleForm.querySelectorAll<HTMLInputElement>('input[name="permissions"]').forEach(input=>input.checked=role.permissions.includes(input.value as Permission));
  document.getElementById("role-form-title")!.textContent="Ubah peran";
  roleForm.scrollIntoView({behavior:"smooth",block:"center"});
 }));
 staffForm.addEventListener("submit",async event=>{
  event.preventDefault();const data=new FormData(staffForm);const button=staffForm.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  button.disabled=true;const message=document.getElementById("team-staff-message")!;
  try{
   const branchIds=Array.from(staffForm.querySelectorAll<HTMLInputElement>('input[name="branchIds"]:checked')).map(input=>input.value);
   await window.bizni.saveTeamStaff({id:String(data.get("id")||"")||null,username:String(data.get("username")),fullName:String(data.get("fullName")),
    phone:String(data.get("phone")||"")||null,password:String(data.get("password")||"")||null,roleId:String(data.get("roleId")),
    branchIds,allBranches:staffForm.querySelector<HTMLInputElement>('input[name="allBranches"]')!.checked,status:String(data.get("status"))==="disabled"?"disabled":"active"});
   await renderTeam(session);
  }catch(error){message.className="message error";message.textContent=error instanceof Error?error.message:"Staf gagal disimpan.";button.disabled=false;}
 });
 roleForm.addEventListener("submit",async event=>{
  event.preventDefault();const data=new FormData(roleForm);const button=roleForm.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  button.disabled=true;const message=document.getElementById("team-role-message")!;
  try{
   const permissions=Array.from(roleForm.querySelectorAll<HTMLInputElement>('input[name="permissions"]:checked')).map(input=>input.value as Permission);
   await window.bizni.saveTeamRole({id:String(data.get("id")||"")||null,name:String(data.get("name")),description:String(data.get("description")||"")||null,permissions});
   await renderTeam(session);
  }catch(error){message.className="message error";message.textContent=error instanceof Error?error.message:"Peran gagal disimpan.";button.disabled=false;}
 });
}
async function renderSettings(session: Extract<BizniSession, { authenticated: true }>): Promise<void> {
  if (!appRoot) return;
  const business = await window.bizni.getBusinessSettings();
  const paymentMethods = await window.bizni.listManagedPaymentMethods();
  const branding = readBranding();
  const printSettings = readPrintSettings();
  let printers: Array<{ name: string; displayName: string; isDefault: boolean }> = [];
  try { printers = await window.bizni.listPrinters(); } catch { /* Keep settings accessible even if no printer is installed. */ }
  appRoot.innerHTML = `
    <div class="page-heading"><div><p class="eyebrow">PERSONALISASI</p><h1>Tampilan, printer & backup</h1>
      <p class="description">Kelola identitas toko, metode pembayaran, printer, dan backup lokal.</p></div>
      <div class="heading-actions"><button id="settings-back" class="secondary" type="button">Dashboard</button></div></div>
    <form id="business-settings-form" class="panel branding-panel">
      <h2 class="settings-section-title">Profil & operasional usaha</h2>
      <div class="form-grid">
        <label>Nama usaha<input name="businessName" maxlength="120" required value="${escapeHtml(business.businessName)}" /></label>
        <label>Nama toko/nota<input name="storeName" maxlength="120" required value="${escapeHtml(business.storeName)}" /></label>
        <label>WhatsApp<input name="whatsapp" maxlength="20" value="${escapeHtml(business.whatsapp ?? "")}" /></label>
        <label>Email<input name="email" type="email" maxlength="254" value="${escapeHtml(business.email ?? "")}" /></label>
      </div>
      <label>Alamat usaha<textarea name="address" maxlength="500" rows="2">${escapeHtml(business.address ?? "")}</textarea></label>
      <h2 class="settings-section-title">Nota & barcode</h2>
      <div class="form-grid">
        <label>Teks atas nota<textarea maxlength="300" name="receiptHeader">${escapeHtml(business.receiptHeader??"")}</textarea></label>
        <label>Teks bawah nota<textarea maxlength="300" name="receiptFooter">${escapeHtml(business.receiptFooter??"")}</textarea></label>
        <label>Prefix EAN-13<input name="barcodePrefix" maxlength="6" pattern="[0-9]{0,6}" value="${escapeHtml(business.barcodePrefix??"20")}"></label>
        <label>Format barcode<select name="barcodeFormat">${["CODE128","CODE39","EAN13","EAN8","UPC"].map(f=>`<option ${business.barcodeFormat===f?"selected":""}>${f}</option>`).join("")}</select></label>
      </div>
      <label><input type="checkbox" name="allowNegativeStock" ${business.allowNegativeStock?"checked":""}> Izinkan penjualan melebihi stok (saldo bisa negatif)</label>
      <h2 class="settings-section-title">Pajak & transaksi</h2>
      <div class="form-grid">
        <label>Label pajak<input name="taxLabel" maxlength="24" required value="${escapeHtml(business.taxLabel)}" /></label>
        <label>Tarif pajak (%)<input name="taxRate" type="number" min="0" max="100" step="0.01" value="${(business.taxRateBp/100).toFixed(2)}" /></label>
        <label>Awalan nomor nota<input name="invoicePrefix" maxlength="10" required value="${escapeHtml(business.invoicePrefix)}" /></label>
        <label>Reset nomor nota<select name="invoiceReset"><option value="daily" ${business.invoiceReset==="daily"?"selected":""}>Harian</option><option value="monthly" ${business.invoiceReset==="monthly"?"selected":""}>Bulanan</option><option value="yearly" ${business.invoiceReset==="yearly"?"selected":""}>Tahunan</option><option value="never" ${business.invoiceReset==="never"?"selected":""}>Tidak pernah</option></select></label>
        <label>Batas diskon kasir (%)<input name="maxDiscount" type="number" min="0" max="100" step="0.01" value="${(business.maxCashierDiscountBp/100).toFixed(2)}" /></label>
      </div>
      <div class="form-grid"><label><input name="taxEnabled" type="checkbox" ${business.taxEnabled?"checked":""} /> Aktifkan pajak</label><label><input name="taxInclusive" type="checkbox" ${business.taxInclusive?"checked":""} /> Harga sudah termasuk pajak</label><label><input name="allowCreditSales" type="checkbox" ${business.allowCreditSales?"checked":""} /> Izinkan penjualan kredit</label></div>
      <p id="business-settings-message" class="message" role="status"></p>
      <div class="form-actions"><button type="submit">Simpan profil & operasional</button></div>
    </form>
    <section class="panel branding-panel">
      <h2 class="settings-section-title">Metode pembayaran</h2>
      <p class="muted">Atur metode yang tersedia pada kasir offline. Metode nonaktif tidak muncul saat checkout.</p>
      <div class="table-wrap"><table><thead><tr><th>Metode</th><th>Jenis</th><th>Info rekening</th><th>Status</th><th></th></tr></thead><tbody>
        ${paymentMethods.map(method => `<tr><td>${escapeHtml(method.name)}</td><td>${escapeHtml(method.type.toUpperCase())}</td><td>${escapeHtml(method.accountInfo ?? "—")}</td><td>${method.isActive?"Aktif":"Nonaktif"}</td><td><button type="button" class="secondary payment-method-edit" data-method-id="${escapeHtml(method.id)}">Ubah</button></td></tr>`).join("") || `<tr><td colspan="5">Belum ada metode pembayaran.</td></tr>`}
      </tbody></table></div>
      <form id="payment-method-form">
        <input type="hidden" name="id" />
        <div class="form-grid">
          <label>Nama metode<input name="name" maxlength="80" required placeholder="Contoh: QRIS BRI" /></label>
          <label>Jenis<select name="type"><option value="cash">Tunai</option><option value="transfer">Transfer bank</option><option value="qris">QRIS</option><option value="ewallet">Dompet digital</option><option value="card">Kartu</option></select></label>
          <label>Informasi rekening/nomor<input name="accountInfo" maxlength="160" placeholder="Opsional" /></label>
          <label><input name="isActive" type="checkbox" checked /> Aktif di kasir</label>
        </div>
        <p id="payment-method-message" class="message" role="status"></p>
        <div class="form-actions"><button type="submit">Simpan metode pembayaran</button><button id="payment-method-reset" class="secondary" type="button">Metode baru</button></div>
      </form>
    </section>
    <form id="branding-form" class="panel branding-panel">
      <div class="branding-preview"><div class="branding-logo" id="branding-preview-logo">${branding.logo ? `<img src="${branding.logo}" alt="Logo usaha" />` : "B"}</div>
        <div><strong>Identitas usaha</strong><p class="muted">Logo akan tampil di header aplikasi.</p></div></div>
      <label>Logo usaha (PNG, JPG, atau WebP)<input id="brand-logo" type="file" accept="image/png,image/jpeg,image/webp" /></label>
      <div class="form-grid">
        <label>Warna utama<input name="primary" type="color" value="${branding.primary}" /></label>
        <label>Warna aksen<input name="accent" type="color" value="${branding.accent}" /></label>
      </div>
      <h2 class="settings-section-title">Printer nota</h2>
      <div class="form-grid">
        <label>Ukuran kertas<select name="paperWidth"><option value="58" ${printSettings.paperWidth === 58 ? "selected" : ""}>58 mm</option><option value="80" ${printSettings.paperWidth === 80 ? "selected" : ""}>80 mm</option></select></label>
        <label>Printer<select name="printerName"><option value="">Printer default Windows</option>${printers.map(printer => `<option value="${escapeHtml(printer.name)}" ${printSettings.printerName === printer.name ? "selected" : ""}>${escapeHtml(printer.displayName || printer.name)}${printer.isDefault ? " (Default)" : ""}</option>`).join("")}</select></label>
      </div>
      <div class="form-actions"><button type="button" class="secondary" id="printer-test">Tes cetak nota</button></div>
      <p role="status" id="printer-status" class="message">Tes memakai pilihan di atas tanpa menyimpan pengaturan atau transaksi.</p>
      <p class="muted printer-help">Pilih ukuran sesuai kertas thermal. Jika memilih printer default Windows, Bizni mengikuti printer default sistem.</p>
      <p id="form-message" class="message" role="status"></p>
      <div class="form-actions"><button type="submit">Simpan tampilan</button><button id="branding-reset" class="secondary" type="button">Kembalikan default</button></div>
    </form>
    <section class="panel branding-panel">
      <h2 class="settings-section-title">Tes scanner barcode</h2>
      <p class="muted">Klik kolom ini lalu pindai barang. Scanner bisa mengakhiri kode dengan Enter atau Tab. Jika kode tetap di kolom, klik Periksa. Stok tidak berubah.</p>
      <label>Kode barang<input id="scanner-test" maxlength="100" autocomplete="off" placeholder="Pindai di sini…"></label>
      <p id="scanner-status" class="message" role="status" style="overflow-wrap:anywhere">Siap memindai.</p>
      <div class="form-actions"><button type="button" id="scanner-reset" class="secondary">Reset hitungan</button><button type="button" id="scanner-read">Periksa</button></div>
      <h2 class="settings-section-title">Log diagnostik</h2>
      <p class="muted">Bizni mencatat gangguan dan aktivitas terakhir di komputer ini. Jika aplikasi macet, catat jam kejadian lalu simpan log setelah aplikasi kembali merespons atau dibuka ulang.</p>
      <div class="form-actions"><button type="button" class="secondary" id="export-diagnostics">Simpan log diagnostik (.txt)</button></div>
      <p id="diagnostic-status" role="status" class="message"></p>
    </section>
    <section class="panel branding-panel">
      <h2 class="settings-section-title">Backup & pemulihan data</h2>
      <div class="daily-backup">
        <h3>Backup harian</h3>
        <p class="muted">Saat aplikasi terbuka, Bizni menyimpan satu salinan per hari (WIB) di komputer ini. Tujuh salinan harian terakhir disimpan. Salinan sebelum pemulihan disimpan terpisah.</p>
        <p id="daily-status" role="status" aria-live="polite">Memeriksa jadwal…</p>
        <div class="form-actions"><button type="button" id="daily-toggle" disabled>Aktifkan backup harian</button>
        <button class="secondary" type="button" id="daily-open" disabled>Buka folder backup</button></div>
      </div>
      <p class="muted">Simpan salinan seluruh database usaha ke file di perangkat atau media eksternal. File backup berisi data usaha dan harus dijaga kerahasiaannya.</p>
      <div class="form-actions"><button id="database-backup" type="button">Buat backup database</button><button id="database-restore" class="secondary" type="button">Pulihkan dari backup</button></div>
      <p id="database-backup-message" class="message" role="status"></p>
    </section>`;
  document.querySelector<HTMLButtonElement>("#settings-back")?.addEventListener("click", () => void renderHome(session));
  const scanner=document.querySelector<HTMLInputElement>("#scanner-test")!;
  const scanStatus=document.getElementById("scanner-status")!;
  let scans=0, sequence=0;
  const scan=async()=>{
    const code=scanner.value.trim();
    if(!code){scanner.focus();return;}
    scanner.value="";
    scanner.focus();
    const token=++sequence;
    const label="Terbaca "+(++scans)+" kali · "+code+" · "+code.length+" karakter";
    scanStatus.textContent=label;
    try {
      const rows=await window.bizni.getPosCatalog({search:code});
      if(token!==sequence)return;
      const matches=rows.filter(row=>row.barcode===code||row.sku===code);
      scanStatus.textContent=label+" · "+(matches.length===1?matches[0]!.productName+" ("+matches[0]!.sku+")":
        matches.length?"Beberapa barang cocok":"Kode belum terdaftar di kasir");
    } catch {if(token===sequence)scanStatus.textContent=label+" · Katalog tidak dapat diperiksa.";}
  };
  scanner.onkeydown=event=>{
    if(event.key==="Enter" || (event.key==="Tab" && scanner.value && !event.shiftKey)){
      event.preventDefault();void scan();
    }
  };
  document.getElementById("scanner-read")!.onclick=()=>void scan();
  document.getElementById("scanner-reset")!.onclick=()=>{
    sequence++;scans=0;scanner.value="";scanStatus.textContent="Siap memindai.";scanner.focus();
  };
  const printTest=document.querySelector<HTMLButtonElement>("#printer-test")!;
  printTest.onclick=async()=>{
    if(printTest.disabled || !appRoot)return;
    const status=document.getElementById("printer-status")!;
    const values=new FormData(document.querySelector<HTMLFormElement>("#branding-form")!);
    const paperWidth=values.get("paperWidth")==="58"?58:80;
    const printerName=String(values.get("printerName")??"");
    const sample=document.createElement("section");
    sample.className="receipt-print";
    sample.style.setProperty("--receipt-width",paperWidth+"mm");
    sample.innerHTML=`<h2>BIZNI · TES PRINTER</h2><p>Kertas ${paperWidth} mm</p><p>${escapeHtml(new Date().toLocaleString("id-ID"))}</p>
      <hr><div class="receipt-line"><strong>KIRI</strong><strong>KANAN</strong></div>
      <p>ABCDEFGHIJKLMNOPQRSTUVWXYZ</p><p>0123456789</p>
      <div class="receipt-line"><span>2 × Rp5.000</span><strong>Rp10.000</strong></div>
      <hr><p>TES SAJA · BUKAN TRANSAKSI</p>`;
    printTest.disabled=true;
    status.textContent="Mengirim contoh nota…";
    appRoot.append(sample);
    try {
      const available=await window.bizni.listPrinters();
      if(!available.length)throw Error("Windows belum mendeteksi printer. Periksa kabel dan driver.");
      await window.bizni.printReceipt({paperWidth,printerName});
      status.textContent="Dikirim ke "+(printerName||"printer default Windows")+" · "+paperWidth+" mm. Periksa tulisan KIRI dan KANAN di kertas.";
    } catch(error){status.textContent=error instanceof Error?error.message:"Tes cetak gagal.";}
    finally {sample.remove();printTest.disabled=false;}
  };
  const exportLog=document.querySelector<HTMLButtonElement>("#export-diagnostics")!;
  exportLog.onclick=async()=>{
    const status=document.getElementById("diagnostic-status")!;
    exportLog.disabled=true;
    try {
      status.textContent=await window.bizni.exportDiagnostics()?"Log tersimpan.":"Penyimpanan dibatalkan.";
    } catch(error){status.textContent=error instanceof Error?error.message:"Log gagal disimpan. Pilih nama file baru.";}
    finally {exportLog.disabled=false;}
  };
  const paymentForm = document.querySelector<HTMLFormElement>("#payment-method-form");
  paymentForm?.addEventListener("submit", async event => {
    event.preventDefault(); const data = new FormData(paymentForm);
    const message = document.querySelector<HTMLElement>("#payment-method-message");
    const button = paymentForm.querySelector<HTMLButtonElement>('button[type="submit"]'); if(button)button.disabled=true;
    try {
      await window.bizni.saveManagedPaymentMethod({method:{
        id:String(data.get("id")||"")||null,name:String(data.get("name")),type:String(data.get("type")) as ManagedPaymentMethod["type"],
        accountInfo:String(data.get("accountInfo")||"")||null,isActive:data.get("isActive")==="on",
      }});
      void renderSettings(session);
    } catch(error) {if(message){message.className="message error";message.textContent=error instanceof Error?error.message:"Metode pembayaran gagal disimpan."}}
    finally {if(button)button.disabled=false;}
  });
  document.querySelector<HTMLButtonElement>("#payment-method-reset")?.addEventListener("click",()=>{
    paymentForm?.reset(); if(paymentForm){(paymentForm.elements.namedItem("id") as HTMLInputElement).value="";(paymentForm.elements.namedItem("isActive") as HTMLInputElement).checked=true;}
  });
  document.querySelectorAll<HTMLButtonElement>(".payment-method-edit").forEach(button=>button.addEventListener("click",()=>{
    const method=paymentMethods.find(item=>item.id===button.dataset.methodId);if(!method||!paymentForm)return;
    (paymentForm.elements.namedItem("id") as HTMLInputElement).value=method.id;
    (paymentForm.elements.namedItem("name") as HTMLInputElement).value=method.name;
    (paymentForm.elements.namedItem("type") as HTMLSelectElement).value=method.type;
    (paymentForm.elements.namedItem("accountInfo") as HTMLInputElement).value=method.accountInfo??"";
    (paymentForm.elements.namedItem("isActive") as HTMLInputElement).checked=method.isActive;
    paymentForm.scrollIntoView({behavior:"smooth",block:"center"});
  }));

  document.querySelector<HTMLFormElement>("#business-settings-form")?.addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement; const data = new FormData(form);
    const message = document.querySelector<HTMLElement>("#business-settings-message");
    const button = form.querySelector<HTMLButtonElement>('button[type="submit"]'); if (button) button.disabled = true;
    try {
      await window.bizni.saveBusinessSettings({settings:{
        businessName:String(data.get("businessName")),storeName:String(data.get("storeName")),
        address:String(data.get("address")??"")||null,whatsapp:String(data.get("whatsapp")??"")||null,email:String(data.get("email")??"")||null,
        taxEnabled:data.get("taxEnabled")==="on",taxRateBp:Math.round(Number(data.get("taxRate"))*100),taxInclusive:data.get("taxInclusive")==="on",
        taxLabel:String(data.get("taxLabel")),invoicePrefix:String(data.get("invoicePrefix")),invoiceReset:String(data.get("invoiceReset")) as BusinessSettings["invoiceReset"],
        allowNegativeStock:data.get("allowNegativeStock")==="on",receiptHeader:String(data.get("receiptHeader")??""),receiptFooter:String(data.get("receiptFooter")??""),
        barcodePrefix:String(data.get("barcodePrefix")??""),barcodeFormat:String(data.get("barcodeFormat")??"CODE128"),
        allowCreditSales:data.get("allowCreditSales")==="on",maxCashierDiscountBp:Math.round(Number(data.get("maxDiscount"))*100),
      }});
      if(message){message.className="message success";message.textContent="Profil dan pengaturan operasional berhasil disimpan ke database lokal."}
    } catch(error) { if(message){message.className="message error";message.textContent=error instanceof Error?error.message:"Pengaturan gagal disimpan."} }
    finally {if(button)button.disabled=false;}
  });

  const logoInput = document.querySelector<HTMLInputElement>("#brand-logo");
  logoInput?.addEventListener("change", () => {
    const file = logoInput.files?.[0]; if (!file) return;
    if (file.size > 2 * 1024 * 1024) { showMessage("Ukuran logo maksimal 2 MB."); logoInput.value = ""; return; }
    const reader = new FileReader();
    reader.onload = () => {
      const preview = document.getElementById("branding-preview-logo");
      if (preview && typeof reader.result === "string") preview.innerHTML = `<img src="${reader.result}" alt="Pratinjau logo" />`;
    };
    reader.readAsDataURL(file);
  });
  document.querySelector<HTMLFormElement>("#branding-form")?.addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const data = new FormData(form);
    const file = logoInput?.files?.[0];
    const save = (logo: string | null) => {
      localStorage.setItem(BRANDING_KEY, JSON.stringify({
        primary: String(data.get("primary")), accent: String(data.get("accent")), logo,
      }));
      localStorage.setItem(PRINT_KEY, JSON.stringify({ paperWidth: Number(data.get("paperWidth")) === 58 ? 58 : 80, printerName: String(data.get("printerName") ?? "") }));
      applyBranding();
      showMessage("Tampilan berhasil disimpan.", "success");
    };
    if (!file) { save(branding.logo); return; }
    const reader = new FileReader();
    reader.onload = () => { if (typeof reader.result === "string") save(reader.result); };
    reader.onerror = () => showMessage("Logo gagal dibaca.");
    reader.readAsDataURL(file);
  });
  const dailyStatus = document.querySelector<HTMLElement>("#daily-status")!;
  const toggle = document.querySelector<HTMLButtonElement>("#daily-toggle")!;
  const openFolder = document.querySelector<HTMLButtonElement>("#daily-open")!;
  let enabled = false;
  async function updateDaily(action: "enable" | "disable" | "status" | "open") {
    toggle.disabled = openFolder.disabled = true;
    dailyStatus.textContent = action === "enable" ? "Membuat dan memeriksa salinan…" : "Memeriksa backup…";
    try {
      const state = await window.bizni.dailyBackup(action);
      enabled = state.enabled;
      toggle.textContent = enabled ? "Nonaktifkan backup harian" : "Aktifkan backup harian";
      toggle.setAttribute("aria-pressed", String(enabled));
      dailyStatus.className = state.warning ? "message error" : "";
      dailyStatus.textContent = [enabled ? "Aktif" : "Nonaktif", state.latest ? "Terakhir " + state.latest + " WIB" : "Belum ada backup harian",
        state.count + " salinan harian", state.safetyCount + " salinan sebelum pemulihan", state.warning].filter(Boolean).join(" · ");
    } catch (error) {
      dailyStatus.className = "message error";
      dailyStatus.textContent = error instanceof Error ? error.message : "Gagal mengakses backup.";
      if (action === "status") return;
    }
    toggle.disabled = openFolder.disabled = false;
  }
  toggle.addEventListener("click", () => void updateDaily(enabled ? "disable" : "enable"));
  openFolder.addEventListener("click", () => void updateDaily("open"));
  void updateDaily("status");
  const backupMessage = document.querySelector<HTMLElement>("#database-backup-message");
  document.querySelector<HTMLButtonElement>("#database-backup")?.addEventListener("click", async event => {
    const button = event.currentTarget as HTMLButtonElement;
    button.disabled = true;
    if (backupMessage) { backupMessage.className = "message"; backupMessage.textContent = "Menyiapkan backup database…"; }
    try {
      const result = await window.bizni.backupDatabase();
      if (backupMessage) { backupMessage.className = "message success"; backupMessage.textContent = "Backup berhasil dibuat. Versi skema: " + result.schemaVersion + "."; }
    } catch (error) {
      if (backupMessage) { backupMessage.className = "message error"; backupMessage.textContent = error instanceof Error ? error.message : "Backup database gagal."; }
    } finally { button.disabled = false; }
  });
  document.querySelector<HTMLButtonElement>("#database-restore")?.addEventListener("click", async event => {
    if (!window.confirm("Pemulihan akan mengganti seluruh data lokal saat ini dengan isi file backup. Bizni akan menyimpan salinan pengaman di folder backup lokal terlebih dahulu. Lanjutkan?")) return;
    const button = event.currentTarget as HTMLButtonElement;
    button.disabled = true;
    if (backupMessage) { backupMessage.className = "message"; backupMessage.textContent = "Memeriksa dan memulihkan database…"; }
    try {
      const result = await window.bizni.restoreDatabase();
      if (backupMessage) { backupMessage.className = "message success"; backupMessage.textContent = "Database berhasil dipulihkan. Silakan login kembali. Versi skema: " + result.schemaVersion + "."; }
      await window.bizni.logout();
      window.location.reload();
    } catch (error) {
      if (backupMessage) { backupMessage.className = "message error"; backupMessage.textContent = error instanceof Error ? error.message : "Pemulihan database gagal."; }
    } finally { button.disabled = false; }
  });
  document.querySelector<HTMLButtonElement>("#branding-reset")?.addEventListener("click", () => {
    localStorage.removeItem(BRANDING_KEY); applyBranding(); void renderSettings(session);
  });
}
async function renderPurchasing(session: Extract<BizniSession, { authenticated: true }>, notice=""): Promise<void> {
  // Keep the same key for a retry of exactly the same operation on this screen.
  const attempts = new Map<string,string>();
  async function submitPurchase<T extends object>(operation:string, submit:(payload:T & {clientTxId:string})=>Promise<unknown>, payload:T) {
    const key = JSON.stringify([operation,payload]);
    const clientTxId = attempts.get(key) ?? crypto.randomUUID();
    attempts.set(key,clientTxId);
    await submit({...payload,clientTxId});
  }
  if (!appRoot) return;
  appRoot.innerHTML = `
    <div class="page-heading"><div><p class="eyebrow">PENGADAAN</p><h1>Pembelian & supplier</h1><p class="description">Catat barang yang datang dari supplier atau buat pesanan untuk diterima kemudian.</p></div>
      <div class="heading-actions"><button id="back-dashboard" class="secondary" type="button">Dashboard</button></div></div>
    <p id="purchase-notice" class="message success" role="status">${escapeHtml(notice)}</p>
    <section class="panel purchasing-panel">
      <div class="section-heading"><div><p class="eyebrow">DATA PEMASOK</p><h2>Supplier</h2></div><button id="toggle-supplier" class="secondary" type="button">+ Supplier baru</button></div>
      <form id="supplier-form" class="form-grid supplier-form" hidden>
        <input type="hidden" name="id" />
        <label>Nama supplier<input name="name" required maxlength="120" /></label>
        <label>Nama kontak<input name="contactName" maxlength="120" /></label>
        <label>Nomor telepon<input name="phone" maxlength="40" /></label>
        <label>Email<input name="email" type="email" maxlength="160" /></label>
        <label>Tempo pembayaran (hari)<input name="paymentTermDays" type="number" min="0" max="365" value="0" /></label>
        <label>Alamat<input name="address" maxlength="500" /></label>
        <label class="full-field">Catatan<input name="note" maxlength="500" /></label>
        <div class="form-actions"><button type="submit">Simpan supplier</button><button id="cancel-supplier" class="secondary" type="button">Batal</button></div>
      </form>
      <div id="supplier-list" class="supplier-list"><p class="muted">Memuat supplier…</p></div>
    </section>
    <section class="panel purchasing-panel">
      <div class="section-heading"><div><p class="eyebrow">PESANAN BARANG</p><h2>Buat pembelian</h2></div></div>
      <form id="purchase-form">
        <div class="form-grid">
          <label>Supplier<select name="supplierId" id="purchase-supplier" required><option value="">Pilih supplier</option></select></label>
          <label>Jatuh tempo<input name="dueDate" type="date" /></label>
          <label>Diskon total (Rp)<input name="discountAmount" type="number" min="0" step="1" value="0" /></label>
          <label>Biaya tambahan (Rp)<input name="additionalCost" type="number" min="0" step="1" value="0" /></label>
          <label>Pajak (Rp)<input name="taxAmount" type="number" min="0" step="1" value="0" /></label>
          <label>Catatan<input name="note" maxlength="500" /></label>
        </div>
        <div class="section-heading purchase-items-heading"><h3>Item pembelian</h3><button id="add-purchase-item" class="secondary small" type="button">+ Tambah item</button></div>
        <div id="purchase-items"></div>
        <div class="purchase-summary" aria-live="polite"><div><span class="muted">Total kuantitas</span><strong id="purchase-total-qty">0</strong></div><div><span class="muted">Total pembelian</span><strong id="purchase-total-price">Rp0</strong></div></div>
        <fieldset class="purchase-mode"><legend>Barang sudah diterima?</legend>
          <label class="purchase-choice"><input type="radio" name="receiptMode" value="receive" checked/><span><strong>Sudah diterima</strong><small>Simpan pembelian dan langsung tambah stok sesuai jumlah.</small></span></label>
          <label class="purchase-choice"><input type="radio" name="receiptMode" value="order"/><span><strong>Belum diterima</strong><small>Buat pesanan saja, terima barang saat datang.</small></span></label>
        </fieldset>
        <p id="purchase-form-message" class="message error" role="alert"></p>
        <div class="form-actions"><button id="purchase-save" type="submit">Simpan & tambah stok</button></div>
      </form>
    </section>
    <section class="panel purchasing-panel">
      <div class="section-heading"><div><p class="eyebrow">RIWAYAT</p><h2>Daftar pembelian</h2></div></div>
      <div id="purchase-list"><p class="muted">Memuat pembelian…</p></div>
    </section>`;
  document.querySelector<HTMLButtonElement>("#back-dashboard")?.addEventListener("click", () => void renderHome(session));
  const supplierForm = document.querySelector<HTMLFormElement>("#supplier-form")!;
  const setSupplierForm = (supplier?: SupplierRow) => {
    supplierForm.hidden = !supplier && !supplierForm.hidden;
    if (supplier) supplierForm.hidden = false;
    (supplierForm.querySelector('[name="id"]') as HTMLInputElement).value = supplier?.id ?? "";
    for (const key of ["name","contactName","phone","email","address","paymentTermDays","note"] as const) {
      const field = supplierForm.querySelector<HTMLInputElement>('[name="' + key + '"]');
      if (field) field.value = String(supplier?.[key] ?? (key === "paymentTermDays" ? 0 : ""));
    }
  };
  document.querySelector<HTMLButtonElement>("#toggle-supplier")?.addEventListener("click", () => setSupplierForm());
  document.querySelector<HTMLButtonElement>("#cancel-supplier")?.addEventListener("click", () => { supplierForm.hidden = true; supplierForm.reset(); });
  let suppliers: SupplierRow[] = [];
  let products: ProductRow[] = [];
  try {
    [suppliers, products] = await Promise.all([window.bizni.listSuppliers(), window.bizni.listProducts({ status: "active" })]);
  } catch (error) {
    showMessage(error instanceof Error ? error.message : "Data pembelian gagal dimuat."); return;
  }
  const supplierList = document.getElementById("supplier-list");
  if (supplierList) supplierList.innerHTML = suppliers.length
    ? suppliers.map(s => `<div class="supplier-row"><div><strong>${escapeHtml(s.name)}</strong><span>${escapeHtml([s.contactName,s.phone,s.email].filter(Boolean).join(" · ") || "Kontak belum diisi")}</span><small>Tempo ${s.paymentTermDays} hari</small></div><button class="secondary small" type="button" data-edit-supplier="${s.id}">Edit</button></div>`).join("")
    : '<p class="muted">Belum ada supplier. Tambahkan supplier sebelum membuat pembelian.</p>';
  supplierList?.querySelectorAll<HTMLButtonElement>("[data-edit-supplier]").forEach(button => button.addEventListener("click", () => {
    const supplier = suppliers.find(s => s.id === button.dataset.editSupplier); if (supplier) setSupplierForm(supplier);
  }));
  const supplierSelect = document.getElementById("purchase-supplier") as HTMLSelectElement | null;
  if (supplierSelect) supplierSelect.innerHTML = '<option value="">Pilih supplier</option>' + suppliers.map(s => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join("");
  const variantOptions = products.flatMap(p => p.variants.filter(v => v.status === "active").map(v =>
    ({ id: v.id, label: p.name + (v.name ? " · " + v.name : "") + " · " + v.sku, cost: v.costPrice })));
  const itemContainer = document.getElementById("purchase-items")!;
  const purchaseForm = document.querySelector<HTMLFormElement>("#purchase-form")!;
  const refreshPurchasePreview=()=>{
    let totalQty=0,subtotal=0,valid=true;
    for(const row of itemContainer.querySelectorAll<HTMLElement>(".purchase-item-row")){
      const output=row.querySelector<HTMLElement>(".purchase-line-total")!;
      try{
        const quantity=parsePurchaseQuantity(row.querySelector<HTMLInputElement>(".purchase-quantity")!.value);
        const cost=parseMoney(row.querySelector<HTMLInputElement>(".purchase-cost")!.value,"Harga modal");
        const amount=Number((BigInt(quantity)*BigInt(cost)+500n)/1000n);
        if(!Number.isSafeInteger(amount))throw Error("Total tidak valid.");
        output.textContent=moneyFormat(amount);totalQty+=quantity;subtotal+=amount;
      }catch{output.textContent="—";valid=false;}
    }
    const data=new FormData(purchaseForm);
    try {
      const total=subtotal-parseMoney(String(data.get("discountAmount")||"0"),"Diskon")+parseMoney(String(data.get("additionalCost")||"0"),"Biaya")+parseMoney(String(data.get("taxAmount")||"0"),"Pajak");
      document.getElementById("purchase-total-qty")!.textContent=valid?quantityFormat(totalQty):"—";
      document.getElementById("purchase-total-price")!.textContent=valid&&Number.isSafeInteger(total)&&total>=0?moneyFormat(total):"—";
    }catch{document.getElementById("purchase-total-price")!.textContent="—";}
    document.getElementById("purchase-save")!.textContent=data.get("receiptMode")==="receive"?"Simpan & tambah stok":"Simpan pesanan";
  };
  const addItemRow = () => {
    const row = document.createElement("div"); row.className = "purchase-item-row";
    row.innerHTML = `<label>Produk / varian<select class="purchase-variant" required><option value="">Pilih produk</option>${variantOptions.map(v => `<option value="${v.id}" data-cost="${v.cost}">${escapeHtml(v.label)}</option>`).join("")}</select></label>
      <label>Jumlah unit<input class="purchase-quantity" inputmode="decimal" type="number" min="0.001" max="1000000" step="0.001" value="1" required /></label>
      <label>Harga modal / satuan<input class="purchase-cost" type="number" min="0" step="1" value="0" required /></label>
      <div class="purchase-line-amount"><span>Subtotal</span><strong class="purchase-line-total">Rp0</strong></div>
      <button class="danger small remove-purchase-item" type="button" aria-label="Hapus item">Hapus</button>`;
    const select = row.querySelector<HTMLSelectElement>(".purchase-variant")!;
    select.addEventListener("change", () => {
      const option = select.selectedOptions[0];
      (row.querySelector<HTMLInputElement>(".purchase-cost")!).value = option?.dataset.cost ?? "0";
      refreshPurchasePreview();
    });
    row.querySelector<HTMLButtonElement>(".remove-purchase-item")!.addEventListener("click", () => {
      if (itemContainer.children.length > 1) {row.remove();refreshPurchasePreview();}
    });
    itemContainer.append(row);refreshPurchasePreview();
  };
  purchaseForm.addEventListener("input",refreshPurchasePreview);
  purchaseForm.addEventListener("change",refreshPurchasePreview);
  addItemRow();
  document.querySelector<HTMLButtonElement>("#add-purchase-item")?.addEventListener("click", addItemRow);
  supplierForm.addEventListener("submit", async event => {
    event.preventDefault(); const data = new FormData(supplierForm);
    try {
      await window.bizni.saveSupplier({
        id: String(data.get("id") || "") || null, name: String(data.get("name") || "").trim(),
        contactName: String(data.get("contactName") || "") || null,
        phone: String(data.get("phone") || "") || null, email: String(data.get("email") || "") || null,
        address: String(data.get("address") || "") || null,
        paymentTermDays: Number(data.get("paymentTermDays") || 0),
        note: String(data.get("note") || "") || null,
      });
      await renderPurchasing(session);
    } catch (error) { alert(error instanceof Error ? error.message : "Supplier gagal disimpan."); }
  });
  purchaseForm.addEventListener("submit", async event => {
    event.preventDefault(); const form = event.currentTarget as HTMLFormElement;
    if(form.getAttribute("aria-busy")==="true")return;
    const data = new FormData(form),button=document.querySelector<HTMLButtonElement>("#purchase-save")!;
    const message=document.getElementById("purchase-form-message")!;
    form.setAttribute("aria-busy","true");button.disabled=true;message.textContent="";
    try {
      const items = [...itemContainer.querySelectorAll<HTMLElement>(".purchase-item-row")].map(row => ({
        variantId: (row.querySelector<HTMLSelectElement>(".purchase-variant")!).value,
        quantityMilli: parsePurchaseQuantity((row.querySelector<HTMLInputElement>(".purchase-quantity")!).value),
        unitCost: parseMoney((row.querySelector<HTMLInputElement>(".purchase-cost")!).value, "Harga modal"),
      }));
      if (items.some(item => !item.variantId)) throw new Error("Pilih produk untuk setiap item pembelian.");
      await submitPurchase("create",window.bizni.createPurchase,{
        supplierId: String(data.get("supplierId") || ""), receiveImmediately:data.get("receiptMode")==="receive",
        dueDate: String(data.get("dueDate") || "") || null,
        discountAmount: parseMoney(String(data.get("discountAmount") || "0"), "Diskon"),
        additionalCost: parseMoney(String(data.get("additionalCost") || "0"), "Biaya tambahan"),
        taxAmount: parseMoney(String(data.get("taxAmount") || "0"), "Pajak"),
        note: String(data.get("note") || "") || null, items,
      });
      const quantity=quantityFormat(items.reduce((sum,item)=>sum+item.quantityMilli,0));
      await renderPurchasing(session,data.get("receiptMode")==="receive"?"Pembelian tersimpan. Kuantitas "+quantity+" telah diterima ke stok.":"Pesanan tersimpan. Kuantitas "+quantity+" menunggu penerimaan.");
    } catch (error) { message.textContent=error instanceof Error?error.message:"Pembelian gagal disimpan."; }
    finally{form.removeAttribute("aria-busy");button.disabled=false;}
  });
  const purchases = await window.bizni.listPurchases();
  const purchaseList = document.getElementById("purchase-list");
  if (purchaseList) purchaseList.innerHTML = purchases.length
    ? purchases.map(p => `<div class="purchase-row"><div><strong>${escapeHtml(p.poNumber)} · ${escapeHtml(p.supplierName)}</strong><span>${escapeHtml(p.orderDate)} · ${p.itemCount} jenis produk · Jumlah ${quantityFormat(p.orderedQuantityMilli)} · Diterima ${quantityFormat(p.receivedQuantityMilli)} / ${quantityFormat(p.orderedQuantityMilli)} · ${escapeHtml(({ordered:"Dipesan",partially_received:"Diterima sebagian",received:"Diterima",draft:"Draf",canceled:"Dibatalkan"} as Record<string,string>)[p.status]??p.status)}</span><small>${moneyFormat(p.grandTotal)} · Dibayar ${moneyFormat(p.paidAmount)} · ${escapeHtml(p.paymentStatus)}</small></div><div class="row-actions">${p.paymentStatus !== "paid" && !["draft","canceled"].includes(p.status) ? `<button class="secondary small" type="button" data-pay-purchase="${p.id}">Catat bayar</button>` : ""}${["partially_received","received"].includes(p.status) ? `<button class="secondary small" type="button" data-return-purchase="${p.id}">Retur barang</button>` : ""}<button class="secondary small" type="button" data-purchase-detail="${p.id}">Detail / terima</button></div></div>`).join("")
    : '<p class="muted">Belum ada pesanan pembelian.</p>';
  purchaseList?.querySelectorAll<HTMLButtonElement>("[data-pay-purchase]").forEach(button => button.addEventListener("click", async () => {
    const purchase = purchases.find(item => item.id === button.dataset.payPurchase);
    if (!purchase) return;
    try {
      const remaining = purchase.grandTotal - purchase.paidAmount - purchase.returnedAmount;
      if (remaining <= 0) throw new Error("Tagihan pembelian sudah lunas.");
      const [methods,cashSession]=await Promise.all([window.bizni.getPosPaymentMethods(),window.bizni.getCashSession().catch(()=>null)]);
      if(!methods.length)throw new Error("Belum ada metode pembayaran aktif.");
      const d=toolDialog("Catat pembayaran supplier",`<div class="purchase-detail-head"><strong>${escapeHtml(purchase.supplierName)} · ${escapeHtml(purchase.poNumber)}</strong><span>Sisa tagihan</span><strong class="supplier-payment-balance">${moneyFormat(remaining)}</strong></div>
       <form id="supplier-payment-form">
        <label>Nominal pembayaran (Rp)<input name="amount" id="supplier-payment-amount" type="number" min="1" max="${remaining}" step="1" value="${remaining}" required /></label>
        <label>Metode pembayaran<select name="paymentMethodId" required>${methods.map(m=>`<option value="${escapeHtml(m.id)}" data-type="${escapeHtml(m.type)}">${escapeHtml(m.name)}</option>`).join("")}</select></label>
        <label id="supplier-drawer-option" class="check-label" hidden><input type="checkbox" name="fromDrawer" /> Ambil uang dari laci kas aktif</label>
        <p id="supplier-drawer-hint" class="muted"></p>
        <label>Referensi (opsional)<input name="reference" maxlength="120" /></label>
        <button id="supplier-payment-save" type="submit">Simpan pembayaran</button>
       </form>`);
      const form=d.querySelector<HTMLFormElement>("#supplier-payment-form")!,select=form.elements.namedItem("paymentMethodId") as HTMLSelectElement;
      const drawer=form.elements.namedItem("fromDrawer") as HTMLInputElement;
      const updateDrawer=()=>{
        const cash=select.selectedOptions[0]?.dataset.type==="cash";
        d.querySelector<HTMLElement>("#supplier-drawer-option")!.hidden=!cash||!cashSession;
        if(!cash||!cashSession)drawer.checked=false;
        d.querySelector("#supplier-drawer-hint")!.textContent=cash?(cashSession?"Centang bila pembayaran menggunakan uang dari laci kas aktif. Jika tidak, hanya tagihan supplier yang diperbarui.":"Tidak ada sesi kas aktif. Pembayaran dicatat di luar laci kas."):"Pembayaran non-tunai dicatat tanpa mengubah saldo laci kas.";
      };
      select.addEventListener("change",updateDrawer);updateDrawer();
      const amountInput=form.elements.namedItem("amount") as HTMLInputElement;amountInput.focus();amountInput.select();
      form.addEventListener("submit",async event=>{
        event.preventDefault();
        const save=form.querySelector<HTMLButtonElement>("#supplier-payment-save")!,close=d.querySelector<HTMLButtonElement>("[data-close]")!;
        if(save.disabled)return;
        const data=new FormData(form);
        try{
          const amount=parseMoney(String(data.get("amount")),"Nominal pembayaran");
          if(amount<=0||amount>remaining)throw Error("Nominal harus lebih dari 0 dan tidak melebihi sisa tagihan.");
          save.disabled=true;close.disabled=true;
          await submitPurchase("pay",window.bizni.payPurchase,{purchaseId:purchase.id,paymentMethodId:String(data.get("paymentMethodId")),amount,
            reference:String(data.get("reference")??"").trim()||null,cashSessionId:drawer.checked&&cashSession?cashSession.id:null});
          d.close();await renderPurchasing(session,"Pembayaran supplier "+moneyFormat(amount)+" berhasil dicatat.");
        }catch(error){toolError(d,error);}
        finally{save.disabled=false;close.disabled=false;}
      });
      d.addEventListener("cancel",event=>{if(form.querySelector<HTMLButtonElement>("#supplier-payment-save")?.disabled)event.preventDefault();});
    } catch (error) {
      alert(error instanceof Error ? error.message : "Pembayaran supplier gagal dicatat.");
    }
  }));
  purchaseList?.querySelectorAll<HTMLButtonElement>("[data-return-purchase]").forEach(button => button.addEventListener("click", async () => {
    try {
      const detail = await window.bizni.getPurchase({ purchaseId: button.dataset.returnPurchase! });
      if (!detail) throw new Error("Pembelian tidak ditemukan.");
      const returnable = detail.items.filter(item => item.receivedQuantityMilli > item.returnedQuantityMilli);
      if (!returnable.length) {
        alert("Tidak ada barang diterima yang masih dapat diretur.");
        return;
      }
      const reason = await askText("Alasan retur pembelian " + detail.poNumber + " (wajib diisi):");
      if (reason === null) return;
      if (reason.trim().length < 3) throw new Error("Alasan retur minimal 3 karakter.");
      const items: Array<{purchaseItemId:string;quantityMilli:number}> = [];
      for (const item of returnable) {
        const left = item.receivedQuantityMilli - item.returnedQuantityMilli;
        const input = await askText(item.productName + " · " + item.sku +
          "\\nDiterima: " + quantityFormat(item.receivedQuantityMilli) +
          " · Sudah diretur: " + quantityFormat(item.returnedQuantityMilli) +
          "\\nMaksimal retur: " + quantityFormat(left) +
          "\\nJumlah yang diretur (0 untuk lewati):", "0");
        if (input === null) return;
        const qty = Number(input.replace(",", "."));
        if (!Number.isFinite(qty) || qty < 0 || qty * 1000 > left) {
          throw new Error("Jumlah retur tidak valid atau melebihi sisa barang yang dapat diretur.");
        }
        if (qty > 0) items.push({
          purchaseItemId: item.id,
          quantityMilli: Math.round(qty * 1000),
        });
      }
      if (!items.length) return;
      await submitPurchase("return",window.bizni.returnPurchase,{ purchaseId: detail.id, reason: reason.trim(), items });
      alert("Retur pembelian berhasil dicatat dan stok dikurangi.");
      await renderPurchasing(session);
    } catch (error) {
      alert(error instanceof Error ? error.message : "Retur pembelian gagal dicatat.");
    }
  }));
  purchaseList?.querySelectorAll<HTMLButtonElement>("[data-purchase-detail]").forEach(button => button.addEventListener("click", async () => {
    try {
      const detail=await window.bizni.getPurchase({purchaseId:button.dataset.purchaseDetail!});
      if(!detail)throw Error("Pembelian tidak ditemukan.");
      const canReceive=["ordered","partially_received"].includes(detail.status);
      const remaining=detail.items.filter(item=>item.quantityMilli>item.receivedQuantityMilli);
      const d=toolDialog("Detail pembelian",`<div class="purchase-detail-head"><strong>${escapeHtml(detail.poNumber)} · ${escapeHtml(detail.supplierName)}</strong><span>Total: ${moneyFormat(detail.grandTotal)}</span></div>
        <form id="receive-purchase-form"><div class="table-wrap"><table class="report-table"><thead><tr><th>Produk</th><th>Dipesan</th><th>Diterima</th><th>Sisa</th><th>Terima sekarang</th></tr></thead><tbody>
        ${detail.items.map(item=>{const left=item.quantityMilli-item.receivedQuantityMilli;return `<tr><td><strong>${escapeHtml(item.productName)} ${escapeHtml(item.variantName)}</strong><small>${escapeHtml(item.sku)}${item.unitName?" · "+escapeHtml(item.unitName):""}</small></td><td>${quantityFormat(item.quantityMilli)}</td><td>${quantityFormat(item.receivedQuantityMilli)}</td><td>${quantityFormat(left)}</td><td>${canReceive&&left>0?`<input aria-label="Terima ${escapeHtml(item.productName)} ${escapeHtml(item.sku)}" data-receive-item="${escapeHtml(item.id)}" type="number" inputmode="decimal" min="0" max="${left/1000}" step="0.001" value="${left/1000}" required/>`:"—"}</td></tr>`;}).join("")}
        </tbody></table></div>${canReceive&&remaining.length?'<p class="muted">Isi jumlah yang benar-benar datang. Stok bertambah setelah disimpan.</p><button id="receive-purchase-save" type="submit">Simpan penerimaan & tambah stok</button>':'<p class="muted">Tidak ada sisa pesanan yang dapat diterima.</p>'}</form>`);
      d.classList.add("wide-dialog");
      if(!canReceive||!remaining.length)return;
      const form=d.querySelector<HTMLFormElement>("#receive-purchase-form")!;
      form.addEventListener("submit",async event=>{
        event.preventDefault();const save=d.querySelector<HTMLButtonElement>("#receive-purchase-save")!;
        if(save.disabled)return;save.disabled=true;
        try{
          const items=[...form.querySelectorAll<HTMLInputElement>("[data-receive-item]")].map(field=>{
            const item=remaining.find(i=>i.id===field.dataset.receiveItem)!;
            const quantityMilli=parsePurchaseQuantity(field.value,true);
            if(quantityMilli>item.quantityMilli-item.receivedQuantityMilli)throw Error("Jumlah penerimaan melebihi sisa pesanan.");
            return {purchaseItemId:item.id,quantityMilli,unitCost:item.unitCost};
          }).filter(item=>item.quantityMilli>0);
          if(!items.length)throw Error("Isi minimal satu jumlah penerimaan.");
          await submitPurchase("receive",window.bizni.receivePurchase,{purchaseId:detail.id,items,note:"Penerimaan "+detail.poNumber});
          d.close();await renderPurchasing(session,"Penerimaan berhasil. Stok bertambah "+quantityFormat(items.reduce((sum,item)=>sum+item.quantityMilli,0))+".");
        }catch(error){toolError(d,error);}
        finally{save.disabled=false;}
      });
    }catch(error){alert(error instanceof Error?error.message:"Detail pembelian gagal dimuat.");}
  }));

}
async function renderStockTransferDetail(session: Extract<BizniSession, { authenticated: true }>, transferId: string): Promise<void> {
  if (!appRoot) return;
  try {
    const transfer = await window.bizni.getStockTransfer({transferId});
    if (!transfer) throw new Error("Transfer stok tidak ditemukan.");
    const statusLabel = transfer.status === "draft" ? "Draf" : transfer.status === "in_transit" ? "Dalam perjalanan" : transfer.status === "completed" ? "Selesai" : "Dibatalkan";
    appRoot.innerHTML = `
      <div class="page-heading"><div><p class="eyebrow">PERSEDIAAN</p><h1>Detail transfer stok</h1><p class="description">${escapeHtml(transfer.sourceWarehouseName)} → ${escapeHtml(transfer.destinationWarehouseName)} · ${statusLabel}</p></div>
      <button id="transfer-detail-back" class="secondary" type="button">Kembali ke transfer</button></div>
      <section class="panel"><p class="muted">${escapeHtml(transfer.note ?? "Tanpa catatan")} · Dibuat ${new Date(transfer.createdAt).toLocaleString("id-ID")}</p>
      <div class="table-wrap"><table><thead><tr><th>Produk</th><th>SKU</th><th>Dikirim</th><th>Diterima</th><th>Sisa</th></tr></thead><tbody>${transfer.items.map(item=>`<tr><td>${escapeHtml(item.productName)} ${item.variantName ? "· "+escapeHtml(item.variantName):""}</td><td>${escapeHtml(item.sku)}</td><td>${quantityFormat(item.quantityMilli)}</td><td>${quantityFormat(item.receivedQuantityMilli)}</td><td>${quantityFormat(item.quantityMilli-item.receivedQuantityMilli)}</td></tr>`).join("")}</tbody></table></div>
      <p id="transfer-detail-message" class="message" role="alert"></p><div class="form-actions" id="transfer-detail-actions"></div></section>`;
    document.querySelector<HTMLButtonElement>("#transfer-detail-back")?.addEventListener("click",()=>void renderStockTransfers(session));
    const actions=document.getElementById("transfer-detail-actions");
    if(transfer.status==="draft"&&actions){
      actions.innerHTML='<button id="transfer-dispatch" type="button">Kirim barang</button><button id="transfer-cancel" class="danger" type="button">Batalkan draf</button>';
      document.querySelector<HTMLButtonElement>("#transfer-dispatch")?.addEventListener("click",async event=>{
        const button=event.currentTarget as HTMLButtonElement;if(!confirm("Kirim seluruh barang dari gudang asal? Stok asal akan langsung berkurang."))return;
        button.disabled=true;try{await window.bizni.dispatchStockTransfer({transferId});await renderStockTransferDetail(session,transferId);}
        catch(error){alert(error instanceof Error?error.message:"Transfer gagal dikirim.");button.disabled=false;}
      });
      document.querySelector<HTMLButtonElement>("#transfer-cancel")?.addEventListener("click",async()=>{
        if(!confirm("Batalkan draf transfer ini? Saldo stok tidak berubah."))return;
        try{await window.bizni.cancelStockTransfer({transferId});await renderStockTransfers(session);}
        catch(error){alert(error instanceof Error?error.message:"Transfer gagal dibatalkan.");}
      });
    } else if(transfer.status==="in_transit"&&actions){
      actions.innerHTML='<button id="transfer-receive" type="button">Catat penerimaan</button>';
      document.querySelector<HTMLButtonElement>("#transfer-receive")?.addEventListener("click",async event=>{
        const button=event.currentTarget as HTMLButtonElement;button.disabled=true;
        try{
          const items:Array<{transferItemId:string;quantityMilli:number}>=[];
          for(const item of transfer.items){
            const outstanding=item.quantityMilli-item.receivedQuantityMilli;if(outstanding<=0)continue;
            const raw=await askText(item.productName+" · "+item.sku+"\\nSisa belum diterima: "+quantityFormat(outstanding)+"\\nJumlah yang diterima:",quantityFormat(outstanding));
            if(raw===null)return;
            const qty=Number(raw.replace(",","."));
            if(!Number.isFinite(qty)||qty<0||Math.round(qty*1000)>outstanding)throw new Error("Jumlah penerimaan tidak valid atau melebihi sisa.");
            if(qty>0)items.push({transferItemId:item.id,quantityMilli:Math.round(qty*1000)});
          }
          if(!items.length)return;
          const result=await window.bizni.receiveStockTransfer({transferId,clientTxId:crypto.randomUUID(),items});
          if(result.completed)alert("Transfer selesai. Semua barang sudah diterima.");
          else alert("Penerimaan parsial tersimpan. Sisa barang masih dalam perjalanan.");
          await renderStockTransferDetail(session,transferId);
        }catch(error){alert(error instanceof Error?error.message:"Penerimaan transfer gagal.");}
        finally{button.disabled=false;}
      });
    }
  } catch(error) {
    alert(error instanceof Error?error.message:"Transfer tidak dapat dibuka.");
    await renderStockTransfers(session);
  }
}

async function renderStockTransfers(session: Extract<BizniSession, { authenticated: true }>): Promise<void> {
  if(!appRoot)return;
  appRoot.innerHTML=`
    <div class="page-heading"><div><p class="eyebrow">PERSEDIAAN</p><h1>Transfer antar-gudang</h1><p class="description">Pindahkan stok antar-gudang dalam cabang yang sama. Pengiriman mengurangi stok asal; penerimaan menambah stok tujuan.</p></div><button id="transfer-back-stock" class="secondary" type="button">Kembali ke stok</button></div>
    <section class="panel"><div class="section-heading"><div><h2>Gudang cabang</h2><p class="muted">Gudang utama dibuat saat setup. Tambahkan gudang lain jika diperlukan.</p></div></div>
      <form id="warehouse-create-form" class="search-bar"><input name="code" required maxlength="16" placeholder="Kode gudang" /><input name="name" required minlength="2" maxlength="100" placeholder="Nama gudang baru" /><button type="submit">Tambah gudang</button></form><div id="warehouse-list" class="product-list">Memuat gudang…</div></section>
    <section class="panel"><h2>Buat transfer</h2><form id="transfer-create-form">
      <div class="form-grid"><label>Gudang asal<select name="source" required></select></label><label>Gudang tujuan<select name="destination" required></select></label>
      <label>Barang<select name="variant" required></select></label><label>Jumlah dikirim<input name="quantity" type="number" min="0.001" step="0.001" required value="1" /></label>
      <label>Catatan (opsional)<input name="note" maxlength="500" /></label></div>
      <p id="transfer-stock-hint" class="muted"></p><div class="form-actions"><button id="transfer-add-item" class="secondary" type="button">Tambah barang ke daftar</button><button type="submit">Simpan draf transfer</button></div>
      <div id="transfer-draft-items"></div><p id="transfer-create-message" class="message" role="alert"></p></form></section>
    <section class="panel"><h2>Riwayat transfer</h2><div id="transfer-history">Memuat transfer…</div></section>`;
  document.querySelector<HTMLButtonElement>("#transfer-back-stock")?.addEventListener("click",()=>void renderInventory(session));
  const warehouseList=document.getElementById("warehouse-list");
  const form=document.querySelector<HTMLFormElement>("#transfer-create-form");
  const source=form?.elements.namedItem("source") as HTMLSelectElement|null;
  const destination=form?.elements.namedItem("destination") as HTMLSelectElement|null;
  const variantSelect=form?.elements.namedItem("variant") as HTMLSelectElement|null;
  const qtyInput=form?.elements.namedItem("quantity") as HTMLInputElement|null;
  const noteInput=form?.elements.namedItem("note") as HTMLInputElement|null;
  const hint=document.getElementById("transfer-stock-hint");
  const draftNode=document.getElementById("transfer-draft-items");
  const message=document.getElementById("transfer-create-message");
  let inventory:WarehouseInventoryRow[]=[];const draft:Array<{variantId:string;quantityMilli:number;label:string;sku:string}>=[];
  const renderDraft=()=>{if(draftNode)draftNode.innerHTML=draft.length?'<div class="table-wrap"><table><thead><tr><th>Barang</th><th>Jumlah</th><th></th></tr></thead><tbody>'+draft.map((item,index)=>'<tr><td>'+escapeHtml(item.label)+' · '+escapeHtml(item.sku)+'</td><td>'+quantityFormat(item.quantityMilli)+'</td><td><button type="button" class="danger small" data-remove-transfer-item="'+index+'">Hapus</button></td></tr>').join("")+'</tbody></table></div>':'<p class="muted">Belum ada barang dalam draf.</p>';
    draftNode?.querySelectorAll<HTMLButtonElement>("[data-remove-transfer-item]").forEach(button=>button.addEventListener("click",()=>{draft.splice(Number(button.dataset.removeTransferItem),1);renderDraft();}));};
  const loadWarehouseStock=async()=>{
    if(!source?.value)return;
    try{
      inventory=await window.bizni.getWarehouseInventory({warehouseId:source.value});
      if(variantSelect)variantSelect.innerHTML=inventory.map(item=>'<option value="'+item.variantId+'">'+escapeHtml(item.productName+(item.variantName?" · "+item.variantName:""))+' · '+escapeHtml(item.sku)+' · stok '+quantityFormat(item.quantityMilli)+'</option>').join("");
      const selected=inventory.find(item=>item.variantId===variantSelect?.value);
      if(hint)hint.textContent=selected?"Stok tersedia di gudang asal: "+quantityFormat(selected.quantityMilli)+" "+(selected.unitName??""):"Tidak ada barang aktif yang melacak stok di gudang ini.";
    }catch(error){if(hint)hint.textContent=error instanceof Error?error.message:"Stok gudang gagal dimuat.";}
  };
  try{
    const [warehouses,transfers]=await Promise.all([window.bizni.listWarehouses(),window.bizni.listStockTransfers()]);
    if(!warehouses.length)throw new Error("Belum ada gudang aktif di cabang ini.");
    if(warehouseList)warehouseList.innerHTML=warehouses.map(w=>'<article class="product-row"><div class="product-info"><strong>'+escapeHtml(w.name)+(w.isDefault?' · Gudang utama':'')+'</strong><span>'+escapeHtml(w.code)+' · '+(w.status==="active"?"Aktif":"Nonaktif")+'</span></div></article>').join("");
    const options=warehouses.filter(w=>w.status==="active").map(w=>'<option value="'+w.id+'">'+escapeHtml(w.name)+(w.isDefault?' (utama)':'')+'</option>').join("");
    if(source)source.innerHTML=options;if(destination)destination.innerHTML=options;
    if(source&&destination&&source.value===destination.value&&warehouses.length>1)destination.selectedIndex=1;
    source?.addEventListener("change",()=>void loadWarehouseStock());
    variantSelect?.addEventListener("change",()=>{const selected=inventory.find(item=>item.variantId===variantSelect.value);if(hint)hint.textContent=selected?"Stok tersedia di gudang asal: "+quantityFormat(selected.quantityMilli)+" "+(selected.unitName??""):"";});
    await loadWarehouseStock();renderDraft();
    document.querySelector<HTMLFormElement>("#warehouse-create-form")?.addEventListener("submit",async event=>{
      event.preventDefault();const f=event.currentTarget as HTMLFormElement;const data=new FormData(f);
      const button=f.querySelector<HTMLButtonElement>('button[type="submit"]');if(button)button.disabled=true;
      try{await window.bizni.createWarehouse({code:String(data.get("code")??""),name:String(data.get("name")??"")});await renderStockTransfers(session);}
      catch(error){alert(error instanceof Error?error.message:"Gudang gagal dibuat.");if(button)button.disabled=false;}
    });
    document.querySelector<HTMLButtonElement>("#transfer-add-item")?.addEventListener("click",()=>{
      const item=inventory.find(row=>row.variantId===variantSelect?.value);if(!item||!qtyInput)return;
      const qty=Number(qtyInput.value.replace(",","."));
      if(!Number.isFinite(qty)||qty<=0||qty>1_000_000){if(message)message.textContent="Jumlah barang tidak valid.";return;}
      const quantityMilli=Math.round(qty*1000);
      const existing=draft.find(row=>row.variantId===item.variantId);
      if(existing)existing.quantityMilli+=quantityMilli;else draft.push({variantId:item.variantId,quantityMilli,label:item.productName+(item.variantName?" · "+item.variantName:""),sku:item.sku});
      if(message)message.textContent="";renderDraft();
    });
    form?.addEventListener("submit",async event=>{
      event.preventDefault();if(!source?.value||!destination?.value||source.value===destination.value){if(message)message.textContent="Pilih dua gudang yang berbeda.";return;}
      if(!draft.length){if(message)message.textContent="Tambahkan minimal satu barang.";return;}
      const submit=form.querySelector<HTMLButtonElement>('button[type="submit"]');if(submit)submit.disabled=true;
      try{
        const transfer=await window.bizni.createStockTransfer({clientTxId:crypto.randomUUID(),sourceWarehouseId:source.value,destinationWarehouseId:destination.value,note:noteInput?.value||null,items:draft.map(item=>({variantId:item.variantId,quantityMilli:item.quantityMilli}))});
        await renderStockTransferDetail(session,transfer.id);
      }catch(error){if(message)message.textContent=error instanceof Error?error.message:"Draf transfer gagal disimpan.";if(submit)submit.disabled=false;}
    });
    const history=document.getElementById("transfer-history");
    if(history)history.innerHTML=transfers.length?'<div class="table-wrap"><table><thead><tr><th>Tanggal</th><th>Asal → Tujuan</th><th>Status</th><th>Item diterima</th><th></th></tr></thead><tbody>'+transfers.map(t=>'<tr><td>'+new Date(t.createdAt).toLocaleString("id-ID")+'</td><td>'+escapeHtml(t.sourceWarehouseName)+' → '+escapeHtml(t.destinationWarehouseName)+'</td><td>'+({draft:"Draf",in_transit:"Dalam perjalanan",completed:"Selesai",cancelled:"Dibatalkan"}[t.status])+'</td><td>'+t.receivedItems+'/'+t.itemCount+'</td><td><button type="button" class="secondary small" data-open-transfer="'+t.id+'">Buka</button></td></tr>').join("")+'</tbody></table></div>':'<p class="muted">Belum ada transfer.</p>';
    history?.querySelectorAll<HTMLButtonElement>("[data-open-transfer]").forEach(button=>button.addEventListener("click",()=>void renderStockTransferDetail(session,button.dataset.openTransfer??"")));
  }catch(error){if(warehouseList)warehouseList.textContent=error instanceof Error?error.message:"Gudang tidak dapat dimuat.";}
}

async function renderStocktake(session: Extract<BizniSession, { authenticated: true }>, stocktakeId: string, returnSearch = ""): Promise<void> {
  if (!appRoot) return;
  try {
    const stocktake = await window.bizni.getStocktake({ stocktakeId });
    if (!stocktake) throw new Error("Sesi stok opname tidak ditemukan.");
    if (stocktake.status !== "draft") throw new Error("Sesi stok opname ini sudah ditutup.");
    appRoot.innerHTML = `
      <div class="page-heading"><div><p class="eyebrow">PERSEDIAAN</p><h1>Stok opname</h1><p class="description">Masukkan jumlah fisik setiap barang. Stok sistem tidak berubah sampai opname diselesaikan.</p></div>
      <button id="stocktake-back" class="secondary" type="button">Kembali ke stok</button></div>
      <section class="panel"><p class="muted">${stocktake.items.length} varian masuk dalam sesi opname. Perubahan stok selama proses opname akan membuat finalisasi ditolak untuk melindungi transaksi terbaru.</p>
      <div class="table-wrap"><table><thead><tr><th>Produk</th><th>SKU</th><th>Stok sistem</th><th>Stok fisik</th></tr></thead><tbody id="stocktake-rows"></tbody></table></div>
      <p id="stocktake-message" class="message" role="alert"></p><div class="form-actions"><button id="stocktake-save" class="secondary" type="button">Simpan hitungan</button><button id="stocktake-finalize" type="button">Selesaikan opname</button></div></section>`;
    document.querySelector<HTMLButtonElement>("#stocktake-back")?.addEventListener("click", () => void renderInventory(session, returnSearch));
    const rows = document.getElementById("stocktake-rows");
    if (rows) rows.innerHTML = stocktake.items.map(item => `
      <tr><td>${escapeHtml(item.productName)} ${item.variantName ? "· " + escapeHtml(item.variantName) : ""}</td>
      <td>${escapeHtml(item.sku)}</td><td>${quantityFormat(item.expectedQuantityMilli)} ${escapeHtml(item.unitName ?? "")}</td>
      <td><input data-stocktake-item="${item.id}" type="number" min="0" max="1000000" step="0.001" value="${item.countedQuantityMilli == null ? "" : String((item.countedQuantityMilli) / 1000)}" aria-label="Jumlah fisik ${escapeHtml(item.productName)}" /></td></tr>`).join("");
    const collect = () => {
      const counts: Array<{ itemId: string; countedQuantityMilli: number }> = [];
      rows?.querySelectorAll<HTMLInputElement>("[data-stocktake-item]").forEach(input => {
        const raw = input.value.trim();
        if (raw === "") throw new Error("Isi jumlah fisik seluruh barang sebelum menyimpan.");
        const quantity = Number(raw.replace(",", "."));
        if (!input.validity.valid || !Number.isFinite(quantity) || quantity < 0 || quantity > 1_000_000) throw new Error("Jumlah fisik harus 0 sampai 1.000.000.");
        counts.push({ itemId: input.dataset.stocktakeItem ?? "", countedQuantityMilli: Math.round(quantity * 1000) });
      });
      return counts;
    };
    const message = document.getElementById("stocktake-message");
    const save = async () => {
      const counts = collect();
      await window.bizni.saveStocktake({ stocktakeId, counts });
      if (message) { message.className = "message success"; message.textContent = counts.length + " hitungan tersimpan. Periksa kembali sebelum menyelesaikan opname."; }
      return counts;
    };
    document.querySelector<HTMLButtonElement>("#stocktake-save")?.addEventListener("click", async event => {
      const button = event.currentTarget as HTMLButtonElement;
      button.disabled = true;
      try { await save(); }
      catch (error) { if (message) { message.className = "message error"; message.textContent = error instanceof Error ? error.message : "Hitungan gagal disimpan."; } }
      finally { button.disabled = false; }
    });
    document.querySelector<HTMLButtonElement>("#stocktake-finalize")?.addEventListener("click", async event => {
      const button = event.currentTarget as HTMLButtonElement;
      if (!confirm("Selesaikan stok opname dan terapkan selisih ke saldo stok? Tindakan ini tidak dapat dibatalkan.")) return;
      button.disabled = true;
      try {
        await save();
        const result = await window.bizni.finalizeStocktake({ stocktakeId });
        alert("Stok opname selesai. " + result.movements + " pergerakan penyesuaian dicatat.");
        await renderInventory(session, returnSearch);
      } catch (error) {
        if (message) { message.className = "message error"; message.textContent = error instanceof Error ? error.message : "Opname gagal diselesaikan."; }
        button.disabled = false;
      }
    });
  } catch (error) {
    alert(error instanceof Error ? error.message : "Stok opname tidak dapat dibuka.");
    await renderInventory(session, returnSearch);
  }
}

async function renderInventory(session: Extract<BizniSession, { authenticated: true }>, search = ""): Promise<void> {
  if (!appRoot) return;
  appRoot.innerHTML = `
    <div class="page-heading"><div><p class="eyebrow">PERSEDIAAN</p><h1>Stok barang</h1><p class="description">Pantau saldo stok dan catat penyesuaian masuk atau keluar. Semua perubahan tersimpan di buku pergerakan stok.</p></div>
    <div class="heading-actions"><button id="open-stock-transfers" class="secondary" type="button">Transfer antar-gudang</button><button id="start-stocktake" type="button">Mulai stok opname</button><button id="back-dashboard" class="secondary" type="button">Dashboard</button><button id="inventory-products" class="secondary" type="button">Kelola produk</button></div></div>
    <form id="inventory-search" class="search-bar"><input name="search" value="${escapeHtml(search)}" placeholder="Cari produk, SKU, atau barcode…" /><button type="submit">Cari</button></form>
    <section class="panel recent-panel"><div class="section-heading"><div><p class="eyebrow">SESI OPNAME</p><h2>Stok opname tersimpan</h2></div></div><div id="stocktake-sessions"><p class="muted">Memuat sesi opname…</p></div></section>
    <div id="inventory-list" class="product-list"><p class="muted">Memuat stok…</p></div>
    <section class="panel recent-panel inventory-history"><div class="section-heading"><div><p class="eyebrow">BUKU STOK</p><h2>Pergerakan terbaru</h2></div></div><div id="inventory-movements"><p class="muted">Memuat riwayat…</p></div></section>`;
  document.querySelector<HTMLButtonElement>("#back-dashboard")?.addEventListener("click", () => void renderHome(session));
  document.querySelector<HTMLButtonElement>("#open-stock-transfers")?.addEventListener("click", () => void renderStockTransfers(session));
  document.querySelector<HTMLButtonElement>("#inventory-products")?.addEventListener("click", () => void renderProducts(session));
  document.querySelector<HTMLButtonElement>("#start-stocktake")?.addEventListener("click", async buttonEvent => {
    const button = buttonEvent.currentTarget as HTMLButtonElement;
    button.disabled = true;
    try {
      const stocktake = await window.bizni.createStocktake({ note: "Stok opname manual" });
      await renderStocktake(session, stocktake.id, search);
    } catch (error) {
      alert(error instanceof Error ? error.message : "Sesi stok opname gagal dibuat.");
      button.disabled = false;
    }
  });
  document.querySelector<HTMLFormElement>("#inventory-search")?.addEventListener("submit", (event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget as HTMLFormElement);
    void renderInventory(session, String(data.get("search") ?? ""));
  });
  try {
    const [rows, movements, stocktakes] = await Promise.all([
      window.bizni.listInventory({ search }),
      window.bizni.getInventoryMovements(),
      window.bizni.listStocktakes(),
    ]);
    const list = document.getElementById("inventory-list");
    if (list) {
      if (!rows.length) {
        list.innerHTML = '<div class="empty-state"><strong>Belum ada stok</strong><span>Tambahkan produk yang melacak stok untuk mulai mengelola persediaan.</span></div>';
      } else {
        list.innerHTML = rows.map(row => {
          const negative = row.trackStock && row.quantityMilli < 0;
          const empty = row.trackStock && row.quantityMilli === 0;
          const low = row.trackStock && !negative && !empty && row.minStockMilli > 0 && row.quantityMilli <= row.minStockMilli;
          const stockClass = negative ? "stock-negative" : empty ? "stock-zero" : low ? "stock-low" : "stock-in";
          const stockLabel = negative ? "Stok minus" : empty ? "Habis" : low ? "Stok menipis" : "Stok tersedia";
          return `<article class="product-row inventory-row">
            <div class="product-info"><strong>${escapeHtml(row.productName)}${row.variantName ? " · " + escapeHtml(row.variantName) : ""}</strong>
              <span>SKU: ${escapeHtml(row.sku)}${row.barcode ? " · Barcode: " + escapeHtml(row.barcode) : ""}</span>
              <small>${escapeHtml(row.unitName ?? "Satuan belum diatur")} · Modal ${moneyFormat(row.costPrice)}</small></div>
            <div class="product-meta"><strong class="${stockClass}">${row.trackStock ? quantityFormat(row.quantityMilli) : "—"} ${escapeHtml(row.unitName ?? "")}</strong>
              <span class="${stockClass}">${row.trackStock ? stockLabel : "Tidak dilacak"}</span></div>
            <div class="row-actions">${row.trackStock ? `<button class="secondary small" data-adjust="${row.variantId}" type="button">Sesuaikan stok</button>` : ""}</div>
          </article>`;
        }).join("");
        list.querySelectorAll<HTMLButtonElement>("[data-adjust]").forEach(button => button.addEventListener("click", () => {
          const row = rows.find(item => item.variantId === button.dataset.adjust);
          if (!row || !appRoot) return;
          document.getElementById("stock-adjust-dialog")?.remove();
          const dialog = document.createElement("section");
          dialog.id = "stock-adjust-dialog";
          dialog.className = "panel";
          dialog.setAttribute("role", "dialog");
          dialog.setAttribute("aria-labelledby", "stock-adjust-title");
          dialog.innerHTML = `
            <div class="section-heading"><div><p class="eyebrow">KOREKSI PERSEDIAAN</p><h2 id="stock-adjust-title">Sesuaikan stok</h2></div>
              <button id="stock-adjust-cancel" class="secondary small" type="button">Tutup</button></div>
            <p class="description"><strong>${escapeHtml(row.productName)}</strong> · SKU ${escapeHtml(row.sku)}</p>
            <p class="muted">Stok saat ini: <strong>${quantityFormat(row.quantityMilli)} ${escapeHtml(row.unitName ?? "")}</strong></p>
            <form id="stock-adjust-form">
              <label>Perubahan jumlah (positif = masuk, negatif = keluar)
                <input name="amount" type="number" step="0.001" min="-1000000" max="1000000" required placeholder="Contoh: 5 atau -2.5" /></label>
              <label>Harga modal per satuan (Rp)
                <input name="unitCost" type="number" step="1" min="0" max="1000000000000" required value="${row.costPrice}" /></label>
              <label>Alasan penyesuaian
                <textarea name="reason" required minlength="3" maxlength="500" rows="3" placeholder="Contoh: stok fisik berbeda dari catatan"></textarea></label>
              <p id="stock-adjust-message" class="message" role="alert"></p>
              <div class="row-actions"><button type="submit">Simpan penyesuaian</button><button id="stock-adjust-cancel-bottom" class="secondary" type="button">Batal</button></div>
            </form>`;
          list.insertAdjacentElement("afterend", dialog);
          const close = () => dialog.remove();
          dialog.querySelector("#stock-adjust-cancel")?.addEventListener("click", close);
          dialog.querySelector("#stock-adjust-cancel-bottom")?.addEventListener("click", close);
          dialog.querySelector<HTMLFormElement>("#stock-adjust-form")?.addEventListener("submit", async event => {
            event.preventDefault();
            const form = event.currentTarget as HTMLFormElement;
            const data = new FormData(form);
            const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]');
            const message = dialog.querySelector<HTMLElement>("#stock-adjust-message");
            try {
              const amount = Number(String(data.get("amount") ?? "").replace(",", "."));
              if (!Number.isFinite(amount) || amount === 0 || Math.abs(amount) > 1_000_000) {
                throw new Error("Perubahan stok harus nonnol dan maksimal 1.000.000 satuan.");
              }
              const reason = String(data.get("reason") ?? "").trim();
              if (reason.length < 3 || reason.length > 500) throw new Error("Alasan penyesuaian harus 3–500 karakter.");
              const unitCost = parseMoney(String(data.get("unitCost") ?? ""), "Harga modal");
              if (submit) { submit.disabled = true; submit.textContent = "Menyimpan…"; }
              const result = await window.bizni.adjustInventory({
                variantId: row.variantId, deltaMilli: Math.round(amount * 1000),
                unitCost, reason, clientTxId: crypto.randomUUID(),
              });
              dialog.remove();
              alert((result.duplicate ? "Penyesuaian sudah tercatat sebelumnya. " : "Penyesuaian berhasil. ") +
                "Stok sekarang: " + quantityFormat(result.quantityMilli));
              await renderInventory(session, search);
            } catch (error) {
              if (message) { message.textContent = error instanceof Error ? error.message : "Penyesuaian stok gagal."; message.className = "message error"; }
              if (submit) { submit.disabled = false; submit.textContent = "Simpan penyesuaian"; }
            }
          });
          dialog.querySelector<HTMLInputElement>('input[name="amount"]')?.focus();
        }));
      }
    }
    const sessionsNode = document.getElementById("stocktake-sessions");
    if (sessionsNode) {
      sessionsNode.innerHTML = stocktakes.length ? `<div class="sales-list">${stocktakes.map(item => {
        const status = item.status === "draft" ? "Draf" : item.status === "completed" ? "Selesai" : "Dibatalkan";
        return `<div class="sale-row"><div><strong>${status} · ${item.countedItems}/${item.itemCount} barang dihitung</strong><span>${escapeHtml(new Date(item.createdAt).toLocaleString("id-ID"))}</span></div>
          <div class="row-actions">${item.status === "draft" ? `<button class="secondary small" data-stocktake-resume="${item.id}" type="button">Lanjutkan</button><button class="danger small" data-stocktake-cancel="${item.id}" type="button">Batalkan</button>` : ""}</div></div>`;
      }).join("")}</div>` : '<p class="muted">Belum ada sesi stok opname.</p>';
      sessionsNode.querySelectorAll<HTMLButtonElement>("[data-stocktake-resume]").forEach(button => button.addEventListener("click", () => {
        const id = button.dataset.stocktakeResume;
        if (id) void renderStocktake(session, id, search);
      }));
      sessionsNode.querySelectorAll<HTMLButtonElement>("[data-stocktake-cancel]").forEach(button => button.addEventListener("click", async () => {
        const id = button.dataset.stocktakeCancel;
        if (!id || !confirm("Batalkan sesi opname ini? Hitungan yang tersimpan tidak akan mengubah stok.")) return;
        try { await window.bizni.cancelStocktake({ stocktakeId: id }); await renderInventory(session, search); }
        catch (error) { alert(error instanceof Error ? error.message : "Sesi opname gagal dibatalkan."); }
      }));
    }
    const history = document.getElementById("inventory-movements");
    if (history) history.innerHTML = movements.length
      ? `<div class="sales-list">${movements.map(move => {
          const incoming = move.quantityMilli > 0;
          const labels: Record<string,string> = {
            initial: "Stok awal", sale: "Penjualan", sale_void: "Pembatalan penjualan",
            sale_return: "Retur penjualan", purchase_receipt: "Penerimaan pembelian",
            purchase_return: "Retur pembelian", adjustment_in: "Penyesuaian masuk",
            adjustment_out: "Penyesuaian keluar", damage: "Barang rusak",
            opname: "Stok opname", transfer_in: "Transfer masuk", transfer_out: "Transfer keluar",
          };
          return `<div class="sale-row"><div><strong>${escapeHtml(move.productName)} · ${escapeHtml(labels[move.movementType] ?? move.movementType)}</strong>
            <span>${escapeHtml(move.sku)} · ${escapeHtml(new Date(move.createdAt).toLocaleString("id-ID"))}${move.note ? " · " + escapeHtml(move.note) : ""}</span></div>
            <strong class="${incoming ? "stock-in" : "stock-out"}">${incoming ? "+" : ""}${quantityFormat(move.quantityMilli)}</strong></div>`;
        }).join("")}</div>`
      : '<p class="muted">Belum ada pergerakan stok.</p>';
  } catch (error) {
    const list = document.getElementById("inventory-list");
    if (list) list.textContent = error instanceof Error ? error.message : "Persediaan tidak dapat dimuat.";
  }
}
async function renderCustomers(session: Extract<BizniSession, { authenticated: true }>, search = ""): Promise<void> {
  if (!appRoot) return;
  let customers: CustomerRow[] = []; let memberships: MembershipRow[] = [];
  try { [customers, memberships] = await Promise.all([window.bizni.listCustomers({ search }), window.bizni.listMemberships()]); }
  catch (error) {
    appRoot.innerHTML = '<div class="page-heading"><h1>Pelanggan</h1><button id="customers-back" class="secondary" type="button">Dashboard</button></div><p class="message error">' + escapeHtml(error instanceof Error ? error.message : "Gagal memuat pelanggan.") + '</p>';
    document.querySelector<HTMLButtonElement>("#customers-back")?.addEventListener("click", () => void renderHome(session));
    return;
  }
  appRoot.innerHTML = '<div class="page-heading"><div><p class="eyebrow">DATA PELANGGAN</p><h1>Pelanggan & Member</h1><p class="description">Data pelanggan tersimpan secara lokal di perangkat ini.</p></div><div class="heading-actions"><button id="customer-add" type="button">Tambah pelanggan</button><button id="customers-back" class="secondary" type="button">Dashboard</button></div></div>' +
    '<form id="customer-search" class="panel search-panel"><label>Cari nama, WhatsApp, atau nomor member<input name="search" value="' + escapeHtml(search) + '" placeholder="Ketik nama atau nomor…" /></label><button type="submit">Cari</button></form>' +
    '<section class="panel"><div class="section-heading"><h2>Daftar pelanggan (' + customers.length + ')</h2></div>' +
    (customers.length ? '<div class="sales-list">' + customers.map(customer =>
      '<div class="sale-row customer-row"><div><strong>' + escapeHtml(customer.name) + '</strong><span>' + escapeHtml(customer.whatsapp || "Tanpa WhatsApp") +
      (customer.memberNumber ? ' · Member ' + escapeHtml(customer.memberNumber) : '') + '</span><span>' +
      (customer.isMember ? 'Member' : 'Pelanggan') + ' · ' + customer.pointsBalance + ' poin · Belanja ' + moneyFormat(customer.totalSpent) +
      '</span></div><div class="heading-actions"><button class="secondary small" type="button" data-customer-history="' + escapeHtml(customer.id) + '">Riwayat</button><button class="secondary small" type="button" data-customer-edit="' + escapeHtml(customer.id) + '">Ubah</button></div></div>'
    ).join("") + '</div>' : '<p class="muted">Belum ada pelanggan. Tambahkan pelanggan pertama.</p>') + '</section>' +
    '<section id="customer-editor" class="panel" hidden></section><section id="customer-history" class="panel" hidden></section>';
  document.querySelector<HTMLButtonElement>("#customers-back")?.addEventListener("click", () => void renderHome(session));
  document.querySelector<HTMLFormElement>("#customer-search")?.addEventListener("submit", event => {
    event.preventDefault(); const data = new FormData(event.currentTarget as HTMLFormElement);
    void renderCustomers(session, String(data.get("search") ?? ""));
  });
  const editor = document.getElementById("customer-editor");
  const openEditor = (customer?: CustomerRow) => {
    if (!editor) return;
    editor.hidden = false;
    editor.innerHTML = '<div class="section-heading"><h2>' + (customer ? 'Ubah pelanggan' : 'Tambah pelanggan') + '</h2><button id="customer-cancel" class="secondary small" type="button">Tutup</button></div>' +
      '<form id="customer-form" class="form-grid">' +
      '<label>Nama pelanggan *<input name="name" required maxlength="120" value="' + escapeHtml(customer?.name ?? '') + '" /></label>' +
      '<label>Nomor WhatsApp<input name="whatsapp" maxlength="20" inputmode="tel" value="' + escapeHtml(customer?.whatsapp ?? '') + '" /></label>' +
      '<label>Email<input name="email" type="email" maxlength="254" value="' + escapeHtml(customer?.email ?? '') + '" /></label>' +
      '<label>Nomor member<input name="memberNumber" maxlength="40" value="' + escapeHtml(customer?.memberNumber ?? '') + '" /></label>' +
      '<label class="checkbox-label"><input name="isMember" type="checkbox" ' + (customer?.isMember ? 'checked' : '') + ' /> Terdaftar sebagai member</label>' +
      '<label>Tingkat member<select name="membershipId"><option value="">Tanpa tingkat</option>' + memberships.map(m => '<option value="' + escapeHtml(m.id) + '" ' + (customer?.membershipId === m.id ? 'selected' : '') + '>' + escapeHtml(m.name) + '</option>').join("") + '</select></label>' +
      '<label>Batas kredit (Rp)<input name="creditLimit" type="number" min="0" step="1" value="' + (customer?.creditLimit ?? '') + '" /></label>' +
      '<label class="full-width">Alamat<textarea name="address" rows="2" maxlength="1000">' + escapeHtml(customer?.address ?? '') + '</textarea></label>' +
      '<label class="full-width">Catatan<textarea name="note" rows="2" maxlength="1000">' + escapeHtml(customer?.note ?? '') + '</textarea></label>' +
      '<p id="customer-form-message" class="message full-width" role="alert"></p><div class="full-width"><button type="submit">Simpan pelanggan</button></div></form>';
    document.querySelector<HTMLButtonElement>("#customer-cancel")?.addEventListener("click", () => { editor.hidden = true; });
    document.querySelector<HTMLFormElement>("#customer-form")?.addEventListener("submit", async event => {
      event.preventDefault(); const form = event.currentTarget as HTMLFormElement; const data = new FormData(form);
      const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]');
      if (submit) { submit.disabled = true; submit.textContent = "Menyimpan…"; }
      const msg = document.getElementById("customer-form-message");
      try {
        const rawLimit = String(data.get("creditLimit") ?? "").trim();
        const creditLimit = rawLimit === "" ? null : Number(rawLimit);
        if (creditLimit !== null && !Number.isSafeInteger(creditLimit)) throw new Error("Batas kredit harus berupa Rupiah bulat.");
        await window.bizni.saveCustomer({ customer: {
          id: customer?.id ?? null, name: String(data.get("name") ?? ""),
          whatsapp: String(data.get("whatsapp") ?? "").trim() || null,
          email: String(data.get("email") ?? "").trim() || null,
          memberNumber: String(data.get("memberNumber") ?? "").trim() || null,
          isMember: data.get("isMember") === "on", membershipId: String(data.get("membershipId") ?? "").trim() || null, creditLimit,
          address: String(data.get("address") ?? "").trim() || null,
          note: String(data.get("note") ?? "").trim() || null,
        }});
        await renderCustomers(session, search);
      } catch (error) {
        if (msg) { msg.className = "message error"; msg.textContent = error instanceof Error ? error.message : "Gagal menyimpan pelanggan."; }
        if (submit) { submit.disabled = false; submit.textContent = "Simpan pelanggan"; }
      }
    });
  };
  document.querySelector<HTMLButtonElement>("#customer-add")?.addEventListener("click", () => openEditor());
  document.querySelectorAll<HTMLButtonElement>("[data-customer-history]").forEach(button => button.addEventListener("click", async () => {
    const customer = customers.find(item => item.id === button.dataset.customerHistory);
    const host = document.getElementById("customer-history");
    if (!customer || !host) return;
    host.hidden = false;
    host.innerHTML = '<h2>Riwayat transaksi · ' + escapeHtml(customer.name) + '</h2><p class="muted">Menampilkan maksimal 100 transaksi pada cabang aktif.</p><p class="muted">Memuat riwayat…</p>';
    try {
      const rows = await window.bizni.getCustomerSalesHistory({ customerId: customer.id });
      host.innerHTML = '<div class="section-heading"><div><h2>Riwayat transaksi · ' + escapeHtml(customer.name) + '</h2><span class="muted">' + rows.length + ' transaksi · ' + customer.pointsBalance + ' poin · Total belanja tercatat ' + moneyFormat(customer.totalSpent) + '</span></div><button id="customer-history-close" class="secondary small">Tutup</button></div>' +
        (rows.length ? '<div class="table-wrap"><table><thead><tr><th>Waktu</th><th>Invoice</th><th>Status</th><th>Total</th><th>Dibayar</th><th>Sisa</th></tr></thead><tbody>' +
        rows.map(row => '<tr><td>' + escapeHtml(new Date(row.createdAt).toLocaleString("id-ID")) + '</td><td>' + escapeHtml(row.invoiceNumber) + '</td><td>' + row.status + ' · ' + row.paymentStatus + '</td><td>' + moneyFormat(row.grandTotal) + '</td><td>' + moneyFormat(row.paidAmount) + '</td><td>' + moneyFormat(row.dueAmount) + '</td></tr>').join("") +
        '</tbody></table></div>' : '<p class="muted">Belum ada transaksi untuk pelanggan ini pada cabang aktif.</p>');
      document.getElementById("customer-history-close")?.addEventListener("click", () => { host.hidden = true; });
    } catch (error) { host.textContent = error instanceof Error ? error.message : "Riwayat transaksi gagal dimuat."; }
  }));
  document.querySelectorAll<HTMLButtonElement>("[data-customer-edit]").forEach(button => button.addEventListener("click", () => {
    const customer = customers.find(item => item.id === button.dataset.customerEdit);
    if (customer) openEditor(customer);
  }));
}


async function renderLoyalty(session: Extract<BizniSession, { authenticated: true }>): Promise<void> {
  if (!appRoot) return;
  let tiers: MembershipRow[] = [];
  let rules: LoyaltyRules;
  try {
    [tiers, rules] = await Promise.all([window.bizni.listMemberships(), window.bizni.getLoyaltyRules()]);
  } catch (error) {
    appRoot.innerHTML = '<h1>Member & poin</h1><p class="message error">' + escapeHtml(error instanceof Error ? error.message : "Gagal memuat loyalitas.") + '</p><button id="loyalty-back" class="secondary">Dashboard</button>';
    document.getElementById("loyalty-back")?.addEventListener("click", () => void renderHome(session));
    return;
  }
  appRoot.innerHTML = '<div class="page-heading"><div><p class="eyebrow">LOYALITAS</p><h1>Member & poin</h1><p class="description">Kelola tingkat member dan program poin secara offline.</p></div><button id="loyalty-back" class="secondary">Dashboard</button></div>' +
    '<section class="panel"><div class="section-heading"><h2>Tingkat member</h2><button id="tier-add">+ Tambah tingkat</button></div><div id="tier-list" class="sales-list"></div><section id="tier-editor" class="panel" hidden></section></section>' +
    '<section class="panel"><h2>Aturan poin</h2><form id="loyalty-rules" class="form-grid">' +
    '<label class="checkbox-label"><input name="active" type="checkbox" ' + (rules.isActive ? 'checked' : '') + '> Aktifkan poin</label>' +
    '<label>Belanja per poin (Rp)<input name="spend" type="number" min="1" required value="' + rules.spendPerPoint + '"></label>' +
    '<label>Nilai poin (Rp)<input name="value" type="number" min="0" required value="' + rules.pointValue + '"></label>' +
    '<label>Minimal penukaran poin<input name="minimum" type="number" min="0" required value="' + rules.minRedeemPoints + '"></label>' +
    '<label>Maksimal diskon penukaran (%)<input name="maximum" type="number" min="0" max="100" step="0.01" required value="' + rules.maxRedeemBp / 100 + '"></label>' +
    '<label>Masa berlaku (hari; kosong = tidak kedaluwarsa)<input name="expiry" type="number" min="1" max="36500" value="' + (rules.expiryDays ?? '') + '"></label>' +
    '<p id="rules-message" class="message full-width"></p><button type="submit">Simpan aturan</button></form></section>' +
    '<section class="panel"><h2>Riwayat poin pelanggan</h2><form id="loyalty-customer" class="search-bar"><label>Pelanggan<select name="customerId" required><option value="">Pilih pelanggan…</option></select></label><button type="submit">Tampilkan</button></form><div id="loyalty-ledger"><p class="muted">Pilih pelanggan untuk melihat riwayat.</p></div></section>' +
    '<section class="panel"><h2>Catat penukaran reward</h2><p class="muted">Penukaran dicatat sebagai transaksi poin dan tidak otomatis menjadi diskon pada kasir.</p><form id="loyalty-redeem-form" class="form-grid"><label>Pelanggan<select name="customerId" required><option value="">Pilih pelanggan…</option></select></label><label>Jumlah poin<input name="points" type="number" min="1" step="1" required></label><label class="full-width">Reward / catatan<input name="note" minlength="5" maxlength="500" required placeholder="Contoh: Voucher belanja Rp20.000"></label><p id="loyalty-redeem-message" class="message full-width"></p><div class="full-width"><button type="submit">Catat penukaran</button></div></form></section>';
  document.getElementById("loyalty-back")?.addEventListener("click", () => void renderHome(session));
  const list = document.getElementById("tier-list")!;
  const editor = document.getElementById("tier-editor")!;
  const renderTiers = () => {
    list.innerHTML = tiers.length ? tiers.map(t => '<div class="sale-row"><div><strong>' + escapeHtml(t.name) + '</strong><span>Minimal belanja ' + moneyFormat(t.minTotalSpent) + ' · Diskon ' + (t.discountBp / 100) + '% · Poin ' + (t.pointMultiplierBp / 10000) + '× · ' + t.customerCount + ' pelanggan</span></div><button class="secondary" data-edit-tier="' + escapeHtml(t.id) + '">Ubah</button></div>').join("") : '<p class="muted">Belum ada tingkat member.</p>';
    list.querySelectorAll<HTMLButtonElement>("[data-edit-tier]").forEach(b => b.addEventListener("click", () => { const t = tiers.find(x => x.id === b.dataset.editTier); if (t) editTier(t); }));
  };
  const editTier = (t?: MembershipRow) => {
    editor.hidden = false;
    editor.innerHTML = '<form id="tier-form" class="form-grid"><h3>' + (t ? 'Ubah tingkat' : 'Tambah tingkat') + '</h3>' +
      '<label>Nama<input name="name" required maxlength="80" value="' + escapeHtml(t?.name ?? '') + '"></label>' +
      '<label>Minimal belanja (Rp)<input name="spent" type="number" min="0" required value="' + (t?.minTotalSpent ?? 0) + '"></label>' +
      '<label>Diskon (%)<input name="discount" type="number" min="0" max="100" step="0.01" required value="' + ((t?.discountBp ?? 0) / 100) + '"></label>' +
      '<label>Pengali poin<input name="multiplier" type="number" min="0" max="10" step="0.01" required value="' + ((t?.pointMultiplierBp ?? 10000) / 10000) + '"></label>' +
      '<label>Urutan<input name="order" type="number" min="0" required value="' + (t?.sortOrder ?? tiers.length) + '"></label>' +
      '<p id="tier-message" class="message full-width"></p><div class="form-actions"><button type="submit">Simpan</button><button id="tier-cancel" type="button" class="secondary">Batal</button></div></form>';
    document.getElementById("tier-cancel")?.addEventListener("click", () => { editor.hidden = true; });
    document.getElementById("tier-form")?.addEventListener("submit", async event => {
      event.preventDefault(); const data = new FormData(event.currentTarget as HTMLFormElement);
      try {
        await window.bizni.saveMembership({ membership: { id: t?.id ?? null, name: String(data.get("name") ?? ""), minTotalSpent: Number(data.get("spent")), discountBp: Math.round(Number(data.get("discount")) * 100), pointMultiplierBp: Math.round(Number(data.get("multiplier")) * 10000), sortOrder: Number(data.get("order")) } });
        await renderLoyalty(session);
      } catch (error) { const m = document.getElementById("tier-message"); if (m) { m.className = "message error"; m.textContent = error instanceof Error ? error.message : "Gagal menyimpan tingkat."; } }
    });
  };
  renderTiers();
  document.getElementById("tier-add")?.addEventListener("click", () => editTier());
  document.getElementById("loyalty-rules")?.addEventListener("submit", async event => {
    event.preventDefault(); const data = new FormData(event.currentTarget as HTMLFormElement); const message = document.getElementById("rules-message")!;
    try {
      const expiry = String(data.get("expiry") ?? "").trim(); const percent = Number(data.get("maximum"));
      await window.bizni.saveLoyaltyRules({ rules: { isActive: data.get("active") === "on", spendPerPoint: Number(data.get("spend")), pointValue: Number(data.get("value")), minRedeemPoints: Number(data.get("minimum")), maxRedeemBp: Math.round(percent * 100), expiryDays: expiry ? Number(expiry) : null } });
      message.className = "message success"; message.textContent = "Aturan poin tersimpan.";
    } catch (error) { message.className = "message error"; message.textContent = error instanceof Error ? error.message : "Gagal menyimpan aturan."; }
  });
  const customers = await window.bizni.listCustomers({});
  const select = document.querySelector<HTMLSelectElement>('#loyalty-customer select[name="customerId"]');
  const customerOptions = '<option value="">Pilih pelanggan…</option>' + customers.map(x => '<option value="' + escapeHtml(x.id) + '">' + escapeHtml(x.name) + '</option>').join("");
  if (select) select.innerHTML = customerOptions;
  const redeemSelect = document.querySelector<HTMLSelectElement>('#loyalty-redeem-form select[name="customerId"]');
  if (redeemSelect) redeemSelect.innerHTML = customerOptions;
  document.getElementById("loyalty-redeem-form")?.addEventListener("submit", async event => {
    event.preventDefault();
    const data = new FormData(event.currentTarget as HTMLFormElement);
    const message = document.getElementById("loyalty-redeem-message")!;
    const points = Number(data.get("points"));
    try {
      if (!Number.isSafeInteger(points) || points <= 0) throw new Error("Jumlah poin harus bilangan bulat positif.");
      const result = await window.bizni.redeemCustomerPoints({
        id: window.crypto.randomUUID(), customerId: String(data.get("customerId") ?? ""),
        points, note: String(data.get("note") ?? "")
      });
      message.className = "message success";
      message.textContent = "Penukaran tersimpan. Nilai reward " + moneyFormat(result.valueAmount) + "; saldo poin tersisa " + result.balanceAfter + ".";
      (event.currentTarget as HTMLFormElement).reset();
    } catch (error) {
      message.className = "message error";
      message.textContent = error instanceof Error ? error.message : "Penukaran poin gagal.";
    }
  });
  document.getElementById("loyalty-customer")?.addEventListener("submit", async event => {
    event.preventDefault(); const id = String(new FormData(event.currentTarget as HTMLFormElement).get("customerId") ?? ""); const host = document.getElementById("loyalty-ledger")!;
    try {
      const rows = await window.bizni.getCustomerLoyaltyHistory({ customerId: id });
      host.innerHTML = rows.length ? '<div class="table-wrap"><table><thead><tr><th>Waktu</th><th>Jenis</th><th>Poin</th><th>Saldo</th><th>Catatan</th></tr></thead><tbody>' +
        rows.map(x => '<tr><td>' + escapeHtml(new Date(x.createdAt).toLocaleString("id-ID")) + '</td><td>' + ({earn:"Perolehan",redeem:"Penukaran",expire:"Kedaluwarsa",adjust:"Penyesuaian",reverse:"Pembalikan"}[x.type] ?? x.type) + '</td><td>' + x.points + '</td><td>' + x.balanceAfter + '</td><td>' + escapeHtml(x.note ?? (x.saleId ?? '—')) + '</td></tr>').join("") + '</tbody></table></div>' : '<p class="muted">Belum ada riwayat poin.</p>';
    } catch (error) { host.textContent = error instanceof Error ? error.message : "Riwayat poin gagal dimuat."; }
  });
}

async function renderProducts(session: Extract<BizniSession, { authenticated: true }>, search = ""): Promise<void> {
  if (!appRoot) return;
  appRoot.innerHTML = `
    <div class="page-heading"><div><p class="eyebrow">KATALOG</p><h1>Produk</h1><p class="description">Kelola produk, varian, harga, barcode, dan stok awal.</p></div>
    <div class="heading-actions"><button id="masters" class="secondary">Kategori, merek & satuan</button><button id="export-products" class="secondary" type="button">Export Excel</button><button id="import-products" class="secondary" type="button">Import Excel/CSV</button><button id="new-product" type="button">+ Tambah produk</button><button id="back-dashboard" class="secondary" type="button">Dashboard</button></div></div>
    <form id="product-search" class="search-bar"><input name="search" value="${escapeHtml(search)}" placeholder="Cari nama produk atau SKU…" /><button type="submit">Cari</button></form>
    <div id="product-list" class="product-list"><p class="muted">Memuat produk…</p></div>`;
  document.querySelector<HTMLButtonElement>("#back-dashboard")?.addEventListener("click", () => void renderHome(session));
  document.querySelector<HTMLButtonElement>("#masters")!.onclick=()=>void openMaster().catch(e=>alert(e.message));
  document.querySelector<HTMLButtonElement>("#new-product")?.addEventListener("click", () => void renderProductForm(session));
  document.querySelector<HTMLButtonElement>("#import-products")?.addEventListener("click", () => void openProductImport(session, search));
  document.querySelector<HTMLButtonElement>("#export-products")?.addEventListener("click", async () => {
    const button = document.querySelector<HTMLButtonElement>("#export-products");
    if (button) { button.disabled = true; button.textContent = "Menyiapkan…"; }
    try {
      const result = await window.bizni.exportProducts();
      if (result.saved) showMessage("Data produk berhasil diekspor ke Excel.", "success");
    } catch (error) {
      showMessage(error instanceof Error ? error.message : "Ekspor produk gagal.");
    } finally {
      if (button) { button.disabled = false; button.textContent = "Export Excel"; }
    }
  });
  document.querySelector<HTMLFormElement>("#product-search")?.addEventListener("submit", (event) => {
    event.preventDefault(); const data = new FormData(event.currentTarget as HTMLFormElement);
    void renderProducts(session, String(data.get("search") ?? ""));
  });
  try {
    const rows = await window.bizni.listProducts({ search, status: "all" }); const list = document.getElementById("product-list");
    if (!list) return;
    if (!rows.length) { list.innerHTML = '<div class="empty-state"><strong>Belum ada produk</strong><span>Tambahkan produk pertama untuk mulai mengisi katalog.</span></div>'; return; }
    list.innerHTML = rows.map(product => {
      const activeVariants = product.variants.filter(v => v.status === "active");
      const price = activeVariants.length ? moneyFormat(Math.min(...activeVariants.map(v => v.sellPrice))) : "—";
      const stock = product.trackStock ? activeVariants.reduce((sum, v) => sum + v.stockMilli, 0) : null;
      return `<article class="product-row"><div class="product-info"><strong>${escapeHtml(product.name)}</strong><span>${escapeHtml(product.categoryName ?? "Tanpa kategori")} · ${activeVariants.length} varian · ${product.status === "active" ? "Aktif" : "Nonaktif"}</span><small>${activeVariants.map(v => escapeHtml(v.sku)).join(" · ")}</small></div>
        <div class="product-meta"><strong>${price}</strong><span>${stock === null ? "Stok tidak dilacak" : "Stok " + quantityFormat(stock)}</span></div>
        <div class="row-actions"><button class="secondary small" data-label="${product.id}">Label</button><button class="secondary small" data-edit="${product.id}" type="button">Edit</button><button class="danger small" data-archive="${product.id}" type="button">Arsipkan</button></div></article>`;
    }).join("");
    list.querySelectorAll<HTMLButtonElement>("[data-label]").forEach(b=>b.onclick=()=>labelDialog(rows.find(r=>r.id===b.dataset.label)!));
    list.querySelectorAll<HTMLButtonElement>("[data-edit]").forEach(button => button.addEventListener("click", () => void renderProductForm(session, button.dataset.edit)));
    list.querySelectorAll<HTMLButtonElement>("[data-archive]").forEach(button => button.addEventListener("click", async () => {
      const id = button.dataset.archive; if (!id || !confirm("Arsipkan produk ini? Produk tidak akan muncul di katalog aktif.")) return;
      try { await window.bizni.archiveProduct({ productId: id }); await renderProducts(session, search); }
      catch (error) { alert(error instanceof Error ? error.message : "Gagal mengarsipkan produk."); }
    }));
  } catch (error) {
    const list = document.getElementById("product-list"); if (list) list.textContent = error instanceof Error ? error.message : "Produk tidak dapat dimuat.";
  }
}
async function openProductImport(session: Extract<BizniSession, { authenticated: true }>, returnSearch = ""): Promise<void> {
  if (!appRoot) return;
  try {
    const initial = await window.bizni.previewProductImport();
    if (!initial) return;
    let current = initial;
    appRoot.innerHTML = '<div class="page-heading"><div><p class="eyebrow">MIGRASI DATA</p><h1>Pratinjau impor produk</h1><p class="description" id="import-summary"></p></div><button id="import-cancel" class="secondary" type="button">Batal</button></div><section class="panel"><h2>Pemetaan kolom</h2><p class="muted">Periksa kecocokan kolom otomatis. Jika nama kolom file berbeda, pilih kolom yang benar lalu tekan Terapkan pemetaan.</p><div id="import-mapping" class="form-grid"></div><div class="form-actions"><button id="import-remap" type="button" class="secondary">Terapkan pemetaan</button></div><pre id="import-preview" class="import-preview"></pre><p id="import-message" class="message" role="alert"></p><div class="form-actions"><button id="import-confirm" type="button">Impor barang valid</button><button id="import-cancel-bottom" class="secondary" type="button">Kembali</button></div></section>';
    const summary = document.getElementById("import-summary");
    const previewNode = document.getElementById("import-preview");
    const submit = document.querySelector<HTMLButtonElement>("#import-confirm");
    const message = document.getElementById("import-message");
    const mappingFields: Array<{ key: string; label: string; required?: boolean }> = [
      { key: "name", label: "Nama produk", required: true }, { key: "sku", label: "SKU / kode barang" },
      { key: "barcode", label: "Barcode utama" }, { key: "alternateBarcode", label: "Barcode alternatif" },
      { key: "costPrice", label: "Harga modal" }, { key: "sellPrice", label: "Harga jual", required: true },
      { key: "stock", label: "Stok awal" }, { key: "unit", label: "Satuan" },
      { key: "category", label: "Kategori" }, { key: "variantName", label: "Nama varian" },
    ];
    const mappingNode = document.getElementById("import-mapping");
    const renderMapping = () => {
      if (!mappingNode) return;
      mappingNode.innerHTML = mappingFields.map(field => {
        const selected = current.mapping[field.key] ?? "";
        const options = ['<option value="">— tidak dipetakan —</option>', ...current.headers.map((header, index) =>
          '<option value="' + index + '"' + (header === selected ? " selected" : "") + '>' + escapeHtml(header || "(kolom tanpa judul)") + '</option>'
        )].join("");
        return '<label>' + field.label + (field.required ? ' <span class="muted">(wajib)</span>' : '') + '<select data-import-map="' + field.key + '">' + options + '</select></label>';
      }).join("");
    };
    const renderPreview = () => {
      if (summary) summary.textContent = (current.source === "sid-retail" ? "Format SID Retail terdeteksi. " : "Format umum / pemetaan manual. ") +
        current.totalRows + " baris · " + current.validRows + " siap diimpor · " + current.invalidRows +
        " perlu diperiksa · " + current.duplicateSkus.length + " SKU ganda · " + current.duplicateBarcodes.length +
        " barcode ganda. Produk dengan SKU/barcode yang sudah ada akan dilewati, bukan ditimpa.";
      if (previewNode) previewNode.textContent = ["BARIS | NAMA | SKU | BARCODE | HARGA JUAL | STOK | STATUS", ...current.records.slice(0, 100).map(record =>
        [record.sourceRow, record.name, record.sku || "(otomatis)", record.barcode || "-", moneyFormat(record.sellPrice), record.stockMilli == null ? "-" : quantityFormat(record.stockMilli), record.errors.join(" ") || record.warnings.join(" ") || "Siap"].join(" | ")
      )].join("\n") + "\n\nMenampilkan maksimal 100 dari " + current.records.length + " baris.";
      if (submit) { submit.disabled = current.validRows === 0; submit.textContent = "Impor " + current.validRows + " barang"; }
    };
    renderMapping(); renderPreview();
    const cancel = () => void renderProducts(session, returnSearch);
    document.querySelector<HTMLButtonElement>("#import-cancel")?.addEventListener("click", cancel);
    document.querySelector<HTMLButtonElement>("#import-cancel-bottom")?.addEventListener("click", cancel);
    document.querySelector<HTMLButtonElement>("#import-remap")?.addEventListener("click", async () => {
      const mapping: Record<string, string | null> = {};
      mappingFields.forEach(field => {
        const select = document.querySelector<HTMLSelectElement>('[data-import-map="' + field.key + '"]');
        if (select && select.value !== "") mapping[field.key] = current.headers[Number(select.value)] ?? null;
        else mapping[field.key] = null;
      });
      const apply = document.querySelector<HTMLButtonElement>("#import-remap");
      if (apply) { apply.disabled = true; apply.textContent = "Memetakan…"; }
      try {
        current = await window.bizni.remapProductImport({ mapping });
        renderMapping(); renderPreview();
        if (message) { message.className = "message success"; message.textContent = "Pemetaan diterapkan. Periksa kembali pratinjau sebelum impor."; }
      } catch (error) {
        if (message) message.textContent = error instanceof Error ? error.message : "Pemetaan kolom gagal.";
      } finally {
        if (apply) { apply.disabled = false; apply.textContent = "Terapkan pemetaan"; }
      }
    });
    if (submit) submit.addEventListener("click", async () => {
      if (!confirm("Impor " + current.validRows + " barang ke database lokal usaha ini?")) return;
      submit.disabled = true; submit.textContent = "Mengimpor…";
      try {
        const result = await window.bizni.importProducts({ records: current.records.filter(record => record.errors.length === 0) });
        if (message) { message.className = "message success"; message.textContent = "Selesai. Berhasil: " + result.imported + ", dilewati: " + result.skipped + "."; }
        submit.textContent = "Impor selesai";
        const back = document.createElement("button"); back.type = "button"; back.textContent = "Kembali ke produk"; back.addEventListener("click", cancel); message?.after(back);
      } catch (error) {
        if (message) { message.className = "message"; message.textContent = error instanceof Error ? error.message : "Impor gagal. Tidak ada perubahan yang disimpan."; }
        submit.disabled = false; submit.textContent = "Coba lagi";
      }
    });
  } catch (error) { alert(error instanceof Error ? error.message : "File tidak dapat dibaca."); }
}

function variantCard(variant: Partial<ProductVariant> & { initialStockMilli?: number | null } = {}, index = 0): string {
  const val = (v: unknown) => v == null ? "" : String(v);
  return `<section class="variant-card" data-variant>
    <div class="variant-heading"><strong>Varian ${index + 1}</strong><button type="button" class="danger small" data-remove-variant>Hapus varian</button></div>
    <input type="hidden" data-field="id" value="${escapeHtml(val(variant.id))}" />
    <div class="form-grid">
      <label>SKU<input data-field="sku" required maxlength="64" value="${escapeHtml(val(variant.sku))}" placeholder="SKU-001" /></label>
      <label>Nama varian<input data-field="name" maxlength="120" value="${escapeHtml(val(variant.name))}" placeholder="Contoh: Merah / 1 kg" /></label>
      <label>Harga modal (Rp)<input data-field="costPrice" type="number" min="0" step="1" required value="${val(variant.costPrice ?? 0)}" /></label>
      <label>Harga jual (Rp)<input data-field="sellPrice" type="number" min="0" step="1" required value="${val(variant.sellPrice ?? 0)}" /></label>
      <label>Harga grosir (Rp)<input data-field="wholesalePrice" type="number" min="0" step="1" value="${val(variant.wholesalePrice)}" /></label>
      <label>Minimal grosir (qty)<input data-field="wholesaleMinQty" type="number" min="0" step="0.001" value="${variant.wholesaleMinQtyMilli == null ? "" : String((variant.wholesaleMinQtyMilli) / 1000)}" /></label>
      <label>Harga member (Rp)<input data-field="memberPrice" type="number" min="0" step="1" value="${val(variant.memberPrice)}" /></label>
      <label>Minimal stok (qty)<input data-field="minStock" type="number" min="0" step="0.001" value="${String((variant.minStockMilli ?? 0) / 1000)}" /></label>
      <label>Barcode<input data-field="barcode" maxlength="64" value="${escapeHtml(val(variant.barcode))}" /></label>
      <button type="button" class="secondary" data-generate>Buat EAN-13</button>
      <label>Barcode tambahan (pisahkan dengan koma)<input data-field="extra" value="${escapeHtml(variant.alternateBarcodes?.join(", ")||"")}"></label>
      <label>Format barcode<select data-field="barcodeFormat">${["CODE128","CODE39","EAN13","EAN8","UPC"].map(format => `<option value="${format}" ${(variant.barcodeFormat ?? "CODE128") === format ? "selected" : ""}>${format}</option>`).join("")}</select></label>
      <label>Stok awal (qty)<input data-field="initialStock" type="number" min="0" step="0.001" value="${variant.initialStockMilli == null ? "" : String((variant.initialStockMilli) / 1000)}" /></label>
      <label>Status<select data-field="status"><option value="active" ${(variant.status ?? "active") === "active" ? "selected" : ""}>Aktif</option><option value="inactive" ${variant.status === "inactive" ? "selected" : ""}>Nonaktif</option></select></label>
    </div></section>`;
}
async function renderProductForm(session: Extract<BizniSession, { authenticated: true }>, productId?: string): Promise<void> {
  if (!appRoot) return;
  appRoot.innerHTML = '<p class="muted">Menyiapkan formulir produk…</p>';
  try {
    const [options, existing] = await Promise.all([
      window.bizni.getProductOptions(), productId ? window.bizni.getProduct({ productId }) : Promise.resolve(null),
    ]);
    if (productId && !existing) throw new Error("Produk tidak ditemukan.");
    const product = existing;
    const optionsHtml = (items: Array<{id:string;name:string}>, selected: string | null, empty: string) =>
      `<option value="">${empty}</option>` + items.map(item => `<option value="${item.id}" ${selected === item.id ? "selected" : ""}>${escapeHtml(item.name)}</option>`).join("");
    const variants = product?.variants ?? [{ sku: "SKU-" + Date.now().toString(36).toUpperCase(), name: "", costPrice: 0, sellPrice: 0, wholesalePrice: null, wholesaleMinQtyMilli: null, memberPrice: null, minStockMilli: 0, barcode: null, barcodeFormat: "CODE128", stockMilli: 0, status: "active" as const, initialStockMilli: null }];
    appRoot.innerHTML = `
      <div class="page-heading"><div><p class="eyebrow">KATALOG PRODUK</p><h1>${product ? "Edit produk" : "Tambah produk"}</h1><p class="description">Informasi dasar dan varian produk disimpan di database lokal.</p></div>
      <div class="heading-actions"><button id="cancel-product" class="secondary" type="button">Kembali</button></div></div>
      <form id="product-form" class="product-form">
        <section class="panel"><h2>Informasi produk</h2><div class="form-grid">
          <label class="span-two">Nama produk<input name="name" required maxlength="160" value="${escapeHtml(product?.name ?? "")}" placeholder="Contoh: Kopi Arabika" /></label>
          <label>Kategori<select name="categoryId">${optionsHtml(options.categories, product?.categoryId ?? null, "Tanpa kategori")}</select></label>
          <label>Merek<select name="brandId">${optionsHtml(options.brands, product?.brandId ?? null, "Tanpa merek")}</select></label>
          <label>Satuan<select name="unitId">${optionsHtml(options.units, product?.unitId ?? null, "Tanpa satuan")}</select></label>
          <label>Status<select name="status"><option value="active" ${(product?.status ?? "active") === "active" ? "selected" : ""}>Aktif</option><option value="inactive" ${product?.status === "inactive" ? "selected" : ""}>Nonaktif</option></select></label>
          <label class="span-two">Deskripsi<textarea name="description" rows="3" maxlength="4000">${escapeHtml(product?.description ?? "")}</textarea></label>
          <label class="check-label"><input name="trackStock" type="checkbox" ${product?.trackStock !== false ? "checked" : ""} /> Lacak persediaan stok</label>
        </div></section>
        <section class="panel"><div class="section-heading"><div><h2>Varian dan harga</h2><p class="muted">Setiap varian harus memiliki SKU unik.</p></div><button id="add-variant" class="secondary" type="button">+ Tambah varian</button></div>
          <div id="variant-list">${variants.map((v, i) => variantCard({ ...v, initialStockMilli: null }, i)).join("")}</div>
        </section>
        <p id="form-message" class="message" role="alert"></p><div class="form-actions"><button type="submit">${product ? "Simpan perubahan" : "Simpan produk"}</button></div>
      </form>`;
    document.querySelector<HTMLButtonElement>("#cancel-product")?.addEventListener("click", () => void renderProducts(session));
    const variantList = document.getElementById("variant-list");
    if(!product)variantList?.querySelectorAll<HTMLSelectElement>('[data-field="barcodeFormat"]').forEach(s=>s.value=options.barcodeFormat??"CODE128");
    variantList?.addEventListener("click",event=>{
      const button=(event.target as Element).closest("[data-generate]");
      const card=button?.closest("[data-variant]");if(!card)return;
      const field=card.querySelector<HTMLInputElement>('[data-field="barcode"]')!;
      if(field.value&&!confirm("Ganti barcode saat ini?"))return;
      const prefix=options.barcodePrefix??"20";
      field.value=generateInternalEan13(crypto.getRandomValues(new Uint32Array(1))[0]!%10**(12-prefix.length),prefix);
      card.querySelector<HTMLSelectElement>('[data-field="barcodeFormat"]')!.value="EAN13";
    });
    const refreshVariantEvents = () => {
      variantList?.querySelectorAll<HTMLButtonElement>("[data-remove-variant]").forEach(button => button.onclick = () => {
        const cards = variantList.querySelectorAll<HTMLElement>("[data-variant]");
        if (cards.length <= 1) { showMessage("Produk minimal harus memiliki satu varian."); return; }
        button.closest("[data-variant]")?.remove();
        variantList.querySelectorAll<HTMLElement>("[data-variant]").forEach((card, i) => {
          const heading = card.querySelector("strong"); if (heading) heading.textContent = "Varian " + (i + 1);
        });
      });
    };
    refreshVariantEvents();
    document.querySelector<HTMLButtonElement>("#add-variant")?.addEventListener("click", () => {
      const count = variantList?.querySelectorAll("[data-variant]").length ?? 0;
      if (count >= 200) { showMessage("Maksimal 200 varian per produk."); return; }
      variantList?.insertAdjacentHTML("beforeend", variantCard({ barcodeFormat:options.barcodeFormat,sku: "SKU-" + Date.now().toString(36).toUpperCase(), costPrice: 0, sellPrice: 0 }, count));
      refreshVariantEvents();
    });
    document.querySelector<HTMLFormElement>("#product-form")?.addEventListener("submit", async (event) => {
      event.preventDefault(); const form = event.currentTarget as HTMLFormElement;
      const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]');
      if (submit) { submit.disabled = true; submit.textContent = "Menyimpan…"; }
      try {
        const data = new FormData(form);
        const variantInputs = Array.from(form.querySelectorAll<HTMLElement>("[data-variant]"));
        const parsedVariants = variantInputs.map(card => {
          const field = (name: string) => card.querySelector<HTMLInputElement | HTMLSelectElement>(`[data-field="${name}"]`)?.value ?? "";
          const optionalNumber = (name: string) => field(name).trim() === "" ? null : Number(field(name));
          return {
            id: field("id") || null, sku: field("sku"), name: field("name"),
            costPrice: parseMoney(field("costPrice"), "Harga modal"), sellPrice: parseMoney(field("sellPrice"), "Harga jual"),
            wholesalePrice: optionalNumber("wholesalePrice"), wholesaleMinQtyMilli: optionalNumber("wholesaleMinQty") === null ? null : parseQuantity(field("wholesaleMinQty"), "Minimal grosir"),
            memberPrice: optionalNumber("memberPrice"), minStockMilli: parseQuantity(field("minStock"), "Minimal stok"),
            alternateBarcodes: field("extra").split(",").map(s=>s.trim()).filter(Boolean), barcode: field("barcode") || null, barcodeFormat: field("barcodeFormat"),
            initialStockMilli: field("initialStock").trim() === "" ? null : parseQuantity(field("initialStock"), "Stok awal"),
            status: field("status") as "active" | "inactive",
          };
        });
        const input: ProductSaveInput = {
          id: product?.id ?? null, name: String(data.get("name") ?? ""), description: String(data.get("description") ?? "") || null,
          categoryId: String(data.get("categoryId") ?? "") || null, brandId: String(data.get("brandId") ?? "") || null,
          unitId: String(data.get("unitId") ?? "") || null, trackStock: data.get("trackStock") === "on",
          status: String(data.get("status") ?? "active") as "active" | "inactive", variants: parsedVariants,
        };
        await window.bizni.saveProduct({ product: input });
        await renderProducts(session);
      } catch (error) {
        showMessage(error instanceof Error ? error.message : "Gagal menyimpan produk.");
        if (submit) { submit.disabled = false; submit.textContent = product ? "Simpan perubahan" : "Simpan produk"; }
      }
    });
  } catch (error) {
    appRoot.innerHTML = `<p class="message error">${escapeHtml(error instanceof Error ? error.message : "Form produk gagal dimuat.")}</p><button id="form-back" class="secondary">Kembali</button>`;
    document.querySelector<HTMLButtonElement>("#form-back")?.addEventListener("click", () => void renderProducts(session));
  }
}

async function enterWorkspace(session:ActiveSession) {
  let recover=false;
  try {recover=!!(await window.bizni.getPendingCheckout() || await window.bizni.activeCart({action:"read"}));}
  catch { /* Other roles can still use their dashboard. */ }
  if(recover)await renderPos(session);
  else await renderHome(session);
}

function recoveredReceipt(session:ActiveSession,clientTxId:string,receipt:RecoveredReceipt) {
  if(!appRoot)return;
  document.onkeydown=null;
  appRoot.innerHTML=`<section class="panel"><h1>Transaksi terakhir sudah tersimpan</h1>
    <p>No. nota <strong>${escapeHtml(receipt.invoice)}</strong></p>
    <p>Total ${moneyFormat(receipt.total)} · Kembalian ${moneyFormat(receipt.change)} · Piutang ${moneyFormat(receipt.due)}</p>
    <p>Jangan input ulang transaksi ini. Periksa kertas dan antrean printer sebelum mencetak salinan.</p>
    <p id="recovery-info" role="status"></p><div class="form-actions">
    <button class="secondary" id="recovery-copy">Cetak salinan</button>
    <button id="receipt-return">Lanjut ke kasir</button></div></section>`;
  const info=document.getElementById("recovery-info")!;
  const back=document.querySelector<HTMLButtonElement>("#receipt-return")!;
  const copy=document.querySelector<HTMLButtonElement>("#recovery-copy")!;
  copy.onclick=async()=>{
    copy.disabled=true;
    try {await window.bizni.printSale({saleId:receipt.id,...readPrintSettings()});info.textContent="Salinan dikirim ke printer.";}
    catch(e){info.textContent=e instanceof Error?e.message:"Cetak gagal.";}
    finally{copy.disabled=false;}
  };
  back.onclick=async()=>{
    back.disabled=true;
    try {await window.bizni.clearPendingCheckout({clientTxId});await renderPos(session);}
    catch {info.textContent="Nota sudah tersimpan. Coba lanjutkan kembali.";back.disabled=false;}
  };
}
async function renderPos(session: Extract<BizniSession, { authenticated: true }>): Promise<void> {
  hideWorkspaceNavigation();
  if (!appRoot) return;
  let cashSession: PosCashSession | null;
  let pending:Awaited<ReturnType<typeof window.bizni.getPendingCheckout>>;
  try {
    pending=await window.bizni.getPendingCheckout();
    if(pending?.receipt){recoveredReceipt(session,pending.clientTxId,pending.receipt);return;}
    cashSession = await window.bizni.getCashSession();
  } catch (error) {
    appRoot.innerHTML = `<p class="message error">${escapeHtml(error instanceof Error ? error.message : "Tidak dapat memeriksa sesi kas.")}</p><button id="cash-back" class="secondary" type="button">Dashboard</button>`;
    document.querySelector<HTMLButtonElement>("#cash-back")?.addEventListener("click", () => void renderHome(session));
    return;
  }
  if (!cashSession) {
    appRoot.innerHTML = `
      <p class="eyebrow">KASIR</p><h1>Buka sesi kas</h1>
      <p class="description">Masukkan modal awal sebelum mulai mencatat transaksi.</p>
      <form id="cash-open-form" class="panel">
        <label>Modal awal (Rp)<input name="openingCash" type="number" min="0" max="1000000000000" step="1" value="0" required /></label>
        <label>Catatan (opsional)<input name="note" maxlength="500" /></label>
        <p id="cash-message" class="message" role="alert"></p>
        <div class="form-actions"><button id="cash-back" class="secondary" type="button">Dashboard</button><button type="submit">Buka sesi kas</button></div>
      </form>`;
    document.querySelector<HTMLButtonElement>("#cash-back")?.addEventListener("click", () => void renderHome(session));
    document.querySelector<HTMLFormElement>("#cash-open-form")?.addEventListener("submit", async event => {
      event.preventDefault();
      const form = event.currentTarget as HTMLFormElement;
      const data = new FormData(form);
      const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]');
      if (submit) { submit.disabled = true; submit.textContent = "Membuka sesi…"; }
      try {
        const openingCash = Number(data.get("openingCash"));
        if (!Number.isSafeInteger(openingCash) || openingCash < 0 || openingCash > 1_000_000_000_000) {
          throw new Error("Modal awal harus berupa Rupiah bulat nonnegatif.");
        }
        await window.bizni.openCashSession({openingCash, note:String(data.get("note") ?? "") || null});
        await renderPos(session);
      } catch(error) {
        const message = document.getElementById("cash-message");
        if (message) message.textContent = error instanceof Error ? error.message : "Sesi kas gagal dibuka.";
        if (submit) { submit.disabled = false; submit.textContent = "Buka sesi kas"; }
      }
    });
    return;
  }
  appRoot.innerHTML = `
    <div class="page-heading"><div><p class="eyebrow">POINT OF SALE</p><h1>Kasir</h1><p class="description">Transaksi dihitung dari harga dan stok pada database lokal.</p></div>
      <div class="heading-actions"><button id="pos-back" class="secondary" type="button">Dashboard</button></div></div>
    <div class="pos-layout">
      <section class="pos-catalog panel">
        <form id="pos-search" class="search-bar"><button class="secondary" type="button" id="scan-camera">Kamera</button><input name="search" placeholder="Cari nama, SKU, atau barcode…" /><button type="submit">Cari</button></form>
        <div id="pos-stock-notice" role="status" class="stock-negative" hidden></div>
        <div id="pos-items" class="pos-items"><p class="muted">Memuat katalog…</p></div>
      </section>
      <aside class="pos-checkout panel">
        <div class="section-heading"><div><p class="eyebrow" id="pos-origin">TRANSAKSI BARU</p><h2>Keranjang</h2><p class="muted">Sesi kas dibuka · modal ${moneyFormat(cashSession.openingCash)}</p></div><div class="row-actions"><button id="pos-suspend" class="secondary small" type="button">Simpan</button><button id="pos-resume" class="secondary small" type="button">Ambil tersimpan</button><button id="pos-delete-suspended" class="secondary small" type="button">Hapus tersimpan</button><button id="pos-cash-movement" class="secondary small" type="button">Kas masuk/keluar</button><button id="pos-close-cash" class="secondary small" type="button">Tutup kas</button><button id="pos-clear" class="secondary small" type="button">Kosongkan</button></div></div>
        <div id="pos-cart" class="pos-cart"><p class="muted">Belum ada barang.</p></div>
        <div class="pos-total"><span>Subtotal</span><strong id="pos-subtotal">Rp0</strong></div>
        <div class="pos-total grand"><span>Total belanja</span><strong id="pos-total">Rp0</strong></div>
        <p class="keyboard-hints">F2 Cari barang · F8 Pembayaran · Esc Dashboard</p>
        <small id="cart-saved" class="muted" role="status"></small>
        <p id="pos-message" class="message" role="alert"></p>
        <button id="pos-open-payment" class="pos-submit" type="button" disabled>F8 · Pembayaran</button>
        <div id="pos-payment-modal" class="pos-payment-overlay" hidden>
          <section class="pos-payment-dialog" role="dialog" aria-modal="true" aria-labelledby="pos-payment-title">
            <div class="section-heading"><div><p class="eyebrow">PEMBAYARAN</p><h2 id="pos-payment-title">Selesaikan pembayaran</h2></div>
              <button id="pos-payment-close" class="secondary small" type="button">Tutup</button></div>
            <div class="payment-total"><span>Total belanja</span><strong id="pos-payment-total">Rp0</strong></div>
            <p id="pos-method-summary" class="payment-method-summary">Tunai</p>
            <label>Jumlah pembayaran (Rp)<input id="pos-tendered" type="number" min="0" step="1" value="" inputmode="numeric" /></label>
            <div class="pos-change"><span>Kembalian</span><strong id="pos-change">Rp0</strong></div>
            <p id="pos-payment-message" class="message" role="alert"></p>
            <button id="pos-checkout" class="pos-submit" type="button" disabled>Enter · Simpan & cetak nota</button>
            <details class="payment-options"><summary>Metode lain, pelanggan, diskon & piutang</summary><div class="payment-option-fields">
            <label>Pelanggan (opsional)<select id="pos-customer"><option value="">Pelanggan umum</option></select></label>
            <div class="form-grid"><label>Diskon transaksi<input id="pos-discount" maxlength="16" placeholder="5000 atau 10%"></label><label>Ongkir (Rp)<input id="pos-shipping" type="number" min="0" step="1" value="0"></label></div>
            <label>Tukar poin (opsional)<input id="pos-redeem-points" type="number" min="0" step="1" value="0" /></label>
            <p id="pos-loyalty-hint" class="muted">Pilih pelanggan untuk menukar poin.</p>
            <label>Metode pembayaran pertama<select id="pos-payment"></select></label>
            <label>Metode pembayaran kedua (opsional)<select id="pos-payment-second"><option value="">Tidak digunakan</option></select></label>
            <label id="pos-second-amount-label" hidden>Nominal metode kedua (Rp)<input id="pos-second-amount" type="number" min="1" step="1" value="1" /></label>
            <p id="pos-payment-breakdown" class="muted">Pembayaran pertama: Rp0</p>
            <label>Sisa yang dijadikan piutang (Rp)<input id="pos-due" type="number" min="0" step="1" value="0" /></label>
            <label id="due-label" hidden>Jatuh tempo<input type="date" id="pos-due-date" /></label>
            <label>Catatan (opsional)<input id="pos-note" maxlength="500" placeholder="Catatan transaksi" /></label>
            </div></details>
            <button id="pos-cancel-recovery" class="secondary" type="button" hidden>Batalkan transaksi tertahan</button>
          </section>
        </div>
      </aside>
    </div>`;
  const layout=appRoot.querySelector<HTMLElement>(".pos-layout");
  if(layout)layout.inert=true;
  document.querySelector<HTMLButtonElement>("#pos-cash-movement")?.addEventListener("click", async () => {
    const rawType = await askText("Jenis: 1 = Kas masuk, 2 = Kas keluar, 3 = Pengeluaran", "1");
    if (rawType === null) return;
    const type = rawType === "1" ? "cash_in" : rawType === "2" ? "cash_out" : rawType === "3" ? "expense" : null;
    if (!type) { window.alert("Jenis pergerakan kas tidak valid."); return; }
    const rawAmount = await askText("Nominal Rupiah (angka bulat positif):");
    if (rawAmount === null) return;
    const amount = Number(rawAmount);
    if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 1_000_000_000_000) { window.alert("Nominal harus berupa Rupiah bulat positif."); return; }
    const reason = await askText("Keterangan pergerakan kas:");
    if (reason === null || !reason.trim()) return;
    try {
      await window.bizni.recordCashMovement({cashSessionId:cashSession.id,type,amount,reason:reason.trim()});
      window.alert("Pergerakan kas berhasil dicatat.");
    } catch (error) { window.alert(error instanceof Error ? error.message : "Pergerakan kas gagal dicatat."); }
  });
  let catalog: PosCatalogRow[] = [];
  let paymentMethods: PosPaymentMethod[] = [];
  let posCustomers: PosCustomer[] = [];
  let taxConfig: PosTaxConfig = {allowNegativeStock:false,enabled:false,rateBp:0,inclusive:false,loyalty:{isActive:false,pointValue:0,minRedeemPoints:0,maxRedeemBp:0}};
  let resumed:PosSuspendedCart|null=null;
  const cart = new Map<string, { item: PosCatalogRow; quantityMilli: number }>();
  const itemsElement = document.getElementById("pos-items");
  const cartElement = document.getElementById("pos-cart");
  const paymentSelect = document.querySelector<HTMLSelectElement>("#pos-payment");
  const secondPaymentSelect = document.querySelector<HTMLSelectElement>("#pos-payment-second");
  const secondAmountInput = document.querySelector<HTMLInputElement>("#pos-second-amount");
  const secondAmountLabel = document.getElementById("pos-second-amount-label");
  const customerSelect = document.querySelector<HTMLSelectElement>("#pos-customer");
  const redeemPointsInput = document.querySelector<HTMLInputElement>("#pos-redeem-points");
  const selectedCustomer = () => posCustomers.find(customer => customer.id === customerSelect?.value) ?? null;
  const dueInput = document.querySelector<HTMLInputElement>("#pos-due")!;
  const dueDate = document.querySelector<HTMLInputElement>("#pos-due-date")!;
  dueDate.min = new Date(Date.now()+7*3600000).toISOString().slice(0,10);
  const tenderedInput = document.querySelector<HTMLInputElement>("#pos-tendered");
  const checkoutButton = document.querySelector<HTMLButtonElement>("#pos-checkout");
  const cancelRecoveryButton = document.querySelector<HTMLButtonElement>("#pos-cancel-recovery");
  const openPaymentButton = document.querySelector<HTMLButtonElement>("#pos-open-payment");
  const paymentModal = document.getElementById("pos-payment-modal");
  const paymentMessage = document.getElementById("pos-payment-message");
  const message = document.getElementById("pos-message");
  const discounts=new Map<string,string>();
  const orderDiscount=document.querySelector<HTMLInputElement>("#pos-discount")!;
  const shipping=document.querySelector<HTMLInputElement>("#pos-shipping")!;
  let pricingError="";
  let quoteTotal = 0;
  let quoteSubtotal = 0;
  const selectedMethod = () => paymentMethods.find(method => method.id === paymentSelect?.value);
  const resetPayment = () => {
    dueInput.value = "0";
    dueDate.value = "";
    if (secondPaymentSelect) secondPaymentSelect.value = "";
    if (secondAmountInput) secondAmountInput.value = "1";
    if (tenderedInput) tenderedInput.value = "";
    if (redeemPointsInput) redeemPointsInput.value = "0";
    if (customerSelect) customerSelect.value = "";
    const note = document.querySelector<HTMLInputElement>("#pos-note");
    if (note) note.value = "";
  };
  const drawerId=cashSession.id;
  const savedStatus=document.getElementById("cart-saved")!;
  const noteField=document.querySelector<HTMLInputElement>("#pos-note")!;
  let ready=false, revision=0, lastDraft="null", durable=true;
  let writes=Promise.resolve();
  const snapshot=():ActiveCart|null=>cart.size?{
    lines:[...cart.values()].map(({item,quantityMilli})=>({variantId:item.variantId,quantityMilli})),
    sourceCartId:resumed?.id,discounts:Object.fromEntries(discounts),discount:orderDiscount.value,
    shippingFee:Number(shipping.value),customerId:customerSelect?.value||null,note:noteField.value,
    due:dueInput.value,dueDate:dueDate.value,points:redeemPointsInput?.value||"0",
    secondMethod:secondPaymentSelect?.value||"",secondAmount:secondAmountInput?.value||"1"
  }:null;
  const saveDraft=()=>{
    if(!ready || checkoutRecoveryRequired || checkoutInProgress)return;
    const data=snapshot(), encoded=JSON.stringify(data);
    if(encoded===lastDraft)return;
    lastDraft=encoded;
    const current=++revision;
    durable=false;
    savedStatus.textContent="Menyimpan keranjang…";
    writes=writes.then(async()=>{
      try{
        await window.bizni.activeCart({action:"save",sessionId:drawerId,cart:data});
        if(current===revision){
          durable=true;
          savedStatus.className="muted";
          savedStatus.textContent=data?"Keranjang tersimpan otomatis":"";
        }
      }catch{
        if(current===revision){
          lastDraft="";
          savedStatus.className="message error";
          savedStatus.textContent="Keranjang belum tersimpan. Periksa ruang penyimpanan sebelum keluar.";
        }
      }
    });
  };
  const flushDraft=async()=>{
    saveDraft();
    await writes;
    if(!durable)throw Error("Gagal menyimpan keranjang. Periksa penyimpanan dan coba lagi.");
  };
  noteField.addEventListener("input",saveDraft);
  dueDate.addEventListener("input",saveDraft);
  const leave=async()=>{
    if(!ready || checkoutInProgress || checkoutRecoveryRequired)return;
    try {
      while(pendingScans)await scanQueue;
      await flushDraft();
      document.onkeydown=null;
      await renderHome(session);
    } catch {savedStatus.textContent="Keranjang belum aman. Simpan kembali sebelum keluar.";}
  };
  document.getElementById("pos-back")!.onclick=()=>void leave();
  const renderTotals = () => {
    saveDraft();
    const lines = [...cart.values()];
    pricingError="";
    if (!lines.length) { quoteTotal = 0; quoteSubtotal = 0; discounts.clear();shipping.value="0";orderDiscount.value="";resetPayment(); }

    else {
      const priced = new Map<string, PricedVariant>(lines.map(({item}) => [item.variantId, {
        variantId: item.variantId, sellPrice: item.sellPrice, branchPrice: item.branchPrice,
        memberPrice: item.memberPrice, wholesalePrice: item.wholesalePrice,
        wholesaleMinQty: item.wholesaleMinQtyMilli == null ? null : item.wholesaleMinQtyMilli / 1000,
        allowDecimal: item.allowDecimal,
      }]));
      const points = Number(redeemPointsInput?.value ?? 0);
      const loyalty = taxConfig.loyalty;
      const loyaltyDiscount = selectedCustomer() && Number.isSafeInteger(points) && points > 0 && loyalty.isActive
        ? points * loyalty.pointValue : 0;
      const inputs=lines.map(line=>({variantId:line.item.variantId,quantity:line.quantityMilli/1000,discount:parseDiscount(discounts.get(line.item.variantId)??"")}));
      const context={isMember:selectedCustomer()?.isMember===true,tax:taxConfig};
      let totals;
      try {
        if (!Number.isSafeInteger(points) || points < 0) throw Error("Masukkan jumlah poin yang valid.");
        if (points && !selectedCustomer()) throw Error("Pilih pelanggan sebelum menukar poin.");
        if (points && !loyalty.isActive) throw Error("Program poin belum aktif.");
        if (points && points < loyalty.minRedeemPoints) throw Error("Jumlah poin belum mencapai minimal penukaran.");
        const base=computeCart({lines:inputs,transactionDiscount:parseDiscount(orderDiscount.value),shippingFee:Number(shipping.value)},priced,context);
        if (loyaltyDiscount > Math.floor((base.subtotal - base.itemDiscountTotal) * loyalty.maxRedeemBp / 10000)) throw Error("Diskon poin melebihi batas program.");
        if(loyaltyDiscount>base.taxableAmount)throw Error("Diskon dan poin melebihi nilai barang.");
        totals=loyaltyDiscount?computeCart({lines:inputs,transactionDiscount:{kind:"amount",value:base.transactionDiscount+loyaltyDiscount},shippingFee:base.shippingFee},priced,context):base;
        if (totals.grandTotal <= 0) throw Error("Total transaksi harus lebih dari Rp0.");
      }catch(error){
        pricingError=error instanceof Error?error.message:"Harga tidak valid.";
        if(paymentMessage)paymentMessage.textContent=pricingError;
        if(checkoutButton)checkoutButton.disabled=true;
        return;
      }
      if(paymentMessage&&!pendingCheckoutPayload)paymentMessage.textContent="";
      const hint = document.getElementById("pos-loyalty-hint");
      if (hint) hint.textContent = !selectedCustomer()
        ? "Pilih pelanggan untuk menukar poin."
        : !loyalty.isActive ? "Program poin belum aktif."
        : loyaltyDiscount > 0 ? `Diskon poin: ${moneyFormat(loyaltyDiscount)} · batas program ${(loyalty.maxRedeemBp/100).toFixed(2)}%`
        : `Saldo poin dapat ditukar sesuai aturan program. Minimal ${loyalty.minRedeemPoints} poin.`;
      quoteSubtotal = totals.subtotal; quoteTotal = totals.grandTotal;
    }
    const subtotalEl = document.getElementById("pos-subtotal");
    const totalEl = document.getElementById("pos-total");
    if (subtotalEl) subtotalEl.textContent = moneyFormat(quoteSubtotal);
    if (totalEl) totalEl.textContent = moneyFormat(quoteTotal);
    const paymentTotalEl = document.getElementById("pos-payment-total");
    if (paymentTotalEl) paymentTotalEl.textContent = moneyFormat(quoteTotal);
    const method = selectedMethod();
    const secondMethod = paymentMethods.find(item => item.id === secondPaymentSelect?.value);
    const secondAmount = secondMethod ? Number(secondAmountInput?.value ?? 0) : 0;
    document.getElementById("due-label")!.hidden = !dueInput.valueAsNumber;
    const firstAmount = quoteTotal - Number(dueInput.value) - (Number.isSafeInteger(secondAmount) ? secondAmount : 0);
    if (secondAmountLabel) secondAmountLabel.hidden = !secondMethod;
    const breakdown = document.getElementById("pos-payment-breakdown");
    if (breakdown) breakdown.textContent = `Pembayaran pertama: ${moneyFormat(firstAmount)}${secondMethod ? ` · ${secondMethod.name}: ${moneyFormat(secondAmount)}` : ""}`;
    if (tenderedInput) {
      tenderedInput.disabled = firstAmount <= 0 || method?.type !== "cash";
      if (firstAmount <= 0) tenderedInput.value = "0";
      if (method?.type !== "cash") tenderedInput.value = String(Math.max(0, firstAmount));

    }
    const methodSummary = document.getElementById("pos-method-summary");
    if (methodSummary) methodSummary.textContent = method?.name ?? "Metode pembayaran belum tersedia";
    const changeEl = document.getElementById("pos-change");
    const tendered = Number(tenderedInput?.value ?? 0);
    if (changeEl) changeEl.textContent = moneyFormat(Math.max(0, tendered - firstAmount));
    if (checkoutButton) checkoutButton.disabled = cart.size === 0 || paymentMethods.length === 0;
    if (openPaymentButton) openPaymentButton.disabled = cart.size === 0 || paymentMethods.length === 0;
  };
  const stockNotice = document.querySelector<HTMLElement>("#pos-stock-notice")!;
  const showStockNotice = (text = "") => {
    stockNotice.textContent = text;
    stockNotice.hidden = !text;
  };
  const focusScanner = () => document.querySelector<HTMLInputElement>('#pos-search input[name="search"]')?.focus({preventScroll:true});
  const exceedsStock = (item: PosCatalogRow, quantity: number) =>
    item.trackStock && !taxConfig.allowNegativeStock && quantity > item.quantityMilli;
  const warnShortage = (item: PosCatalogRow) => {
    const reason = item.quantityMilli <= 0 ? "Stok habis" : "Stok tersisa " + quantityFormat(item.quantityMilli);
    showStockNotice(reason + " · " + item.productName + " (" + item.sku + "). Barang tidak ditambahkan. Silakan pindai barang lain.");
    focusScanner();
  };
  const addUnit = (item: PosCatalogRow) => {
    if (checkoutInProgress || checkoutRecoveryRequired || !paymentModal?.hidden) return;
    const previous = cart.get(item.variantId);
    if (!previous && cart.size >= 100) {
      showStockNotice("Maksimal 100 jenis barang per nota. Selesaikan transaksi ini dahulu.");
      focusScanner();
      return;
    }
    const quantityMilli = (previous?.quantityMilli ?? 0) + 1000;
    if (exceedsStock(item, quantityMilli) && !(item.allowDecimal && !previous && item.quantityMilli > 0)) {
      warnShortage(item);
      return;
    }
    cart.set(item.variantId, {item, quantityMilli});
    try {
      renderCart();
      renderTotals();
      if (message) message.textContent = "";
    } catch (error) {
      if (previous) cart.set(item.variantId, previous);
      else cart.delete(item.variantId);
      renderCart();
      renderTotals();
      showStockNotice(error instanceof Error ? error.message : "Barang gagal ditambahkan.");
    }
    focusScanner();
  };
  const renderCart = () => {
    showStockNotice();
    if(!cart.size)resumed=null;
    document.querySelector<HTMLElement>("#pos-origin")!.textContent=resumed?"Pesanan · "+resumed.label:"TRANSAKSI BARU";
    const suspendButton=document.querySelector<HTMLButtonElement>("#pos-suspend")!;
    suspendButton.disabled=!!resumed;
    suspendButton.title=resumed?"Pesanan ini sudah tersimpan. Setelah transaksi berhasil, pesanan akan keluar dari daftar.":"";
    if (!cartElement) return;
    const lines = [...cart.values()];
    if (!lines.length) cartElement.innerHTML = '<p class="muted">Belum ada barang.</p>';
    else cartElement.innerHTML = lines.map(({item,quantityMilli}) => {
      const unitPrice = resolveUnitPrice({
        variantId: item.variantId, sellPrice: item.sellPrice, branchPrice: item.branchPrice,
        memberPrice: item.memberPrice, wholesalePrice: item.wholesalePrice,
        wholesaleMinQty: item.wholesaleMinQtyMilli == null ? null : item.wholesaleMinQtyMilli / 1000,
        allowDecimal: item.allowDecimal,
      }, quantityMilli / 1000, selectedCustomer()?.isMember === true).price;
      const lineBase=Math.round(unitPrice*quantityMilli/1000);
      const lineTotal=lineBase-computeDiscount(lineBase,parseDiscount(discounts.get(item.variantId)??""));
      const projectedStock = item.quantityMilli - quantityMilli;
      const stockWarning = item.trackStock && projectedStock < 0
        ? `<small class="stock-negative">Stok akan minus: ${quantityFormat(projectedStock)}</small>`
        : item.trackStock && projectedStock === 0
          ? '<small class="stock-zero">Stok akan habis</small>' : "";
      return `<article class="pos-cart-row">
        <div class="pos-cart-info"><strong>${escapeHtml(item.productName)}${item.variantName ? " · " + escapeHtml(item.variantName) : ""}</strong>
          <span>${escapeHtml(item.sku)} · ${moneyFormat(unitPrice)}</span>${stockWarning}<button class="secondary small" data-discount="${item.variantId}">Diskon ${escapeHtml(discounts.get(item.variantId)??"")}</button></div>
        <div class="pos-quantity"><button type="button" class="secondary small" data-minus="${item.variantId}">−</button>
          <input data-qty="${item.variantId}" type="number" min="${item.allowDecimal ? "0.001" : "1"}" step="${item.allowDecimal ? "0.001" : "1"}" value="${quantityMilli/1000}" />
          <button type="button" class="secondary small" data-plus="${item.variantId}">+</button></div>
        <strong class="pos-line-total">${moneyFormat(lineTotal)}</strong>
      </article>`;
    }).join("");
    cartElement.querySelectorAll<HTMLButtonElement>("[data-discount]").forEach(button=>button.onclick=async()=>{
      const id=button.dataset.discount!;
      const value=await askText("Diskon barang dalam rupiah atau persen. Kosongkan untuk menghapus.",discounts.get(id)??"");
      if(value===null)return;
      try{if(parseDiscount(value))discounts.set(id,value.trim());else discounts.delete(id);renderCart();renderTotals()}
      catch(error){alert(error instanceof Error?error.message:"Diskon tidak valid.")}
    });
    cartElement.querySelectorAll<HTMLButtonElement>("[data-minus]").forEach(button => button.addEventListener("click", () => {
      const id = button.dataset.minus!; const line = cart.get(id); if (!line) return;
      line.quantityMilli -= 1000;
      if (line.quantityMilli <= 0) {cart.delete(id);discounts.delete(id);}
      renderCart(); renderTotals();
    }));
    cartElement.querySelectorAll<HTMLButtonElement>("[data-plus]").forEach(button => button.addEventListener("click", () => {
      const line = cart.get(button.dataset.plus!); if (!line) return;
      addUnit(line.item);
    }));
    cartElement.querySelectorAll<HTMLInputElement>("[data-qty]").forEach(input=>input.oninput=()=>{
      const line=cart.get(input.dataset.qty!);
      if(line && input.validity.valid && input.valueAsNumber>0 && input.valueAsNumber<=1_000_000){
        line.quantityMilli=Math.round(input.valueAsNumber*1000);
        renderTotals();
      }
    });
    cartElement.querySelectorAll<HTMLInputElement>("[data-qty]").forEach(input => input.addEventListener("change", () => {
      const id = input.dataset.qty!; const line = cart.get(id); if (!line) return;
      const quantity = Number(input.value);
      if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 1_000_000 ||
          Math.abs(quantity*1000-Math.round(quantity*1000))>1e-6 || (!line.item.allowDecimal && !Number.isInteger(quantity))) {
        input.value = String(line.quantityMilli/1000); return;
      }
      line.quantityMilli = Math.round(quantity * 1000); renderCart(); renderTotals();
    }));
  };
  const renderCatalog = () => {
    if (!itemsElement) return;
    if (!catalog.length) { itemsElement.innerHTML = '<div class="empty-state"><strong>Produk tidak ditemukan</strong><span>Coba kata kunci lain atau tambahkan produk melalui menu katalog.</span></div>'; return; }
    itemsElement.innerHTML = catalog.map(item => {
      const price = item.branchPrice ?? item.sellPrice;
      const stockClass = !item.trackStock ? "" : item.quantityMilli < 0 ? "stock-negative"
        : item.quantityMilli === 0 ? "stock-zero"
          : item.minStockMilli > 0 && item.quantityMilli <= item.minStockMilli ? "stock-low" : "stock-in";
      const stock = !item.trackStock ? "Stok tidak dilacak"
        : item.quantityMilli < 0 ? "Stok minus: " + quantityFormat(item.quantityMilli)
          : item.quantityMilli === 0 ? "Habis" : "Stok " + quantityFormat(item.quantityMilli);
      return `<button type="button" class="pos-product" data-add="${item.variantId}">
        <span class="pos-product-name">${escapeHtml(item.productName)}${item.variantName ? " · " + escapeHtml(item.variantName) : ""}</span>
        <span class="pos-product-meta">${escapeHtml(item.sku)} · <strong class="${stockClass}">${stock}</strong></span>
        <strong>${moneyFormat(price)}</strong>
      </button>`;
    }).join("");
    itemsElement.querySelectorAll<HTMLButtonElement>("[data-add]").forEach(button => button.addEventListener("click", () => {
      const item = catalog.find(row => row.variantId === button.dataset.add); if (!item) return;
      addUnit(item);
    }));
  };
  document.querySelector<HTMLButtonElement>("#scan-camera")!.onclick=async()=>{
    const d=toolDialog("Pindai barcode",'<video muted playsinline style="width:100%"></video>');
    try{
      const {BrowserMultiFormatReader}=await import("@zxing/browser");
      if(!d.open)return;
      const reader=new BrowserMultiFormatReader();
      const controls=await reader.decodeFromVideoDevice(undefined,d.querySelector("video")!,result=>{
        if(!result||!d.open)return;
        const form=document.querySelector<HTMLFormElement>("#pos-search")!;
        form.querySelector("input")!.value=result.getText();
        d.close();form.requestSubmit();
      });
      if(!d.open)controls.stop();else d.addEventListener("close",()=>controls.stop(),{once:true});
    }catch{toolError(d,"Kamera tidak tersedia. Periksa izin kamera atau gunakan pemindai USB.")}
  };
  let scanQueue = Promise.resolve();
  let pendingScans = 0;
  let scanGeneration = 0;
  const clearCart = () => {
    scanGeneration++;
    cart.clear();
    renderCart();
    renderTotals();
    focusScanner();
  };
  document.querySelector<HTMLFormElement>("#pos-search")?.addEventListener("submit", event => {
    event.preventDefault();
    if (checkoutInProgress || checkoutRecoveryRequired || !paymentModal?.hidden) return;
    const field = (event.currentTarget as HTMLFormElement).querySelector<HTMLInputElement>('input[name="search"]')!;
    const term = field.value.trim();
    field.value = "";
    field.focus();
    const generation = scanGeneration;
    pendingScans++;
    scanQueue = scanQueue.then(async () => {
      try {
        if (!field.isConnected || generation !== scanGeneration) return;
        const result = await window.bizni.getPosCatalog({search:term});
        if (!field.isConnected || generation !== scanGeneration) return;
        catalog = result;
        renderCatalog();
        const matches=catalog.filter(item=>item.barcode===term||item.sku===term);
        if (term && matches.length===1 && !checkoutRecoveryRequired && !checkoutInProgress) {
          const button=Array.from(itemsElement?.querySelectorAll<HTMLButtonElement>("[data-add]")??[]).find(b=>b.dataset.add===matches[0]!.variantId);
          button?.click();
        }
      } catch(error) {
        if(itemsElement && generation === scanGeneration) itemsElement.textContent = error instanceof Error ? error.message : "Katalog gagal dimuat.";
      } finally { pendingScans--; }
    });
  });
  document.querySelector<HTMLButtonElement>("#pos-clear")?.addEventListener("click", clearCart);
  document.querySelector<HTMLButtonElement>("#pos-suspend")?.addEventListener("click", async () => {
    while (pendingScans) await scanQueue;
    if (!cart.size) { window.alert("Keranjang masih kosong."); return; }
    if(pricingError){alert(pricingError);return;}
    const label = await askText("Nama keranjang / nama pelanggan:", "Pesanan tertunda");
    if (label === null) return;
    try {
      if(layout)layout.inert=true;
      await flushDraft();
      await window.bizni.saveSuspendedCart({
        activeSessionId:drawerId,
        discounts:Object.fromEntries(discounts),discount:orderDiscount.value,shippingFee:Number(shipping.value),
        label,
        lines:[...cart.values()].map(line=>({variantId:line.item.variantId,quantityMilli:line.quantityMilli})),
        customerId:customerSelect?.value || null,
        note:document.querySelector<HTMLInputElement>("#pos-note")?.value || null,
      });
      lastDraft="null";savedStatus.textContent="";
      cart.clear();
      if(customerSelect) customerSelect.value="";
      if(redeemPointsInput) redeemPointsInput.value="0";
      const noteInput=document.querySelector<HTMLInputElement>("#pos-note"); if(noteInput) noteInput.value="";
      renderCart(); renderTotals();
      if(message){message.className="message success";message.textContent="Keranjang berhasil disimpan. Stok belum berkurang dan transaksi belum tercatat.";}
    } catch(error) { window.alert(error instanceof Error?error.message:"Gagal menyimpan keranjang."); } finally {if(layout)layout.inert=false;}
  });
  document.querySelector<HTMLButtonElement>("#pos-delete-suspended")?.addEventListener("click", async () => {
    try {
      const saved=await window.bizni.listSuspendedCarts();
      if(!saved.length){window.alert("Belum ada keranjang tersimpan.");return;}
      const menu=saved.map((item,index)=>(index+1)+". "+item.label+" · "+item.lines.length+" item").join("\n");
      const raw=await askText("Pilih nomor keranjang yang akan dihapus:\n"+menu,"1");
      if(raw===null)return;
      const index=Number(raw)-1;
      if(!Number.isInteger(index)||index<0||index>=saved.length){window.alert("Pilihan keranjang tidak valid.");return;}
      const selected=saved[index]!;
      if(resumed?.id===selected.id){window.alert("Kosongkan keranjang aktif sebelum menghapus pesanan ini.");return;}
      if(!window.confirm("Hapus keranjang "+selected.label+"? Tindakan ini tidak dapat dibatalkan."))return;
      await window.bizni.deleteSuspendedCart({cartId:selected.id});
      if(message){message.className="message success";message.textContent="Keranjang tersimpan berhasil dihapus.";}
    } catch(error) {window.alert(error instanceof Error?error.message:"Gagal menghapus keranjang tersimpan.");}
  });
  document.querySelector<HTMLButtonElement>("#pos-resume")?.addEventListener("click", async () => {
    try {
      const saved=await window.bizni.listSuspendedCarts();
      if(!saved.length){window.alert("Belum ada keranjang tersimpan.");return;}
      const menu=saved.map((item,index)=>(index+1)+". "+item.label+" · "+item.lines.length+" item · "+new Date(item.updatedAt).toLocaleString("id-ID")).join("\n");
      const raw=await askText("Pilih nomor keranjang yang akan diambil:\n"+menu,"1");
      if(raw===null)return;
      const index=Number(raw)-1;
      if(!Number.isInteger(index)||index<0||index>=saved.length){window.alert("Pilihan keranjang tidak valid.");return;}
      if(cart.size&&!window.confirm("Keranjang aktif akan diganti. Simpan dahulu jika masih diperlukan. Lanjutkan?"))return;
      const selected=saved[index]!;
      const loaded=await Promise.all(selected.lines.map(line=>window.bizni.getPosCatalog({search:line.variantId})));
      const byId=new Map(loaded.flat().map(item=>[item.variantId,item]));
      const restored=new Map<string,{item:PosCatalogRow;quantityMilli:number}>();
      for(const line of selected.lines){
        const item=byId.get(line.variantId);
        if(!item)throw new Error("Salah satu produk pada keranjang tersimpan sudah tidak aktif atau tidak ditemukan. Keranjang tidak diubah.");
        restored.set(line.variantId,{item,quantityMilli:line.quantityMilli});
      }
      resetPayment();
      discounts.clear();
      for(const [id,value] of Object.entries(selected.discounts??{}))discounts.set(id,value);
      orderDiscount.value=selected.discount??"";
      shipping.value=String(selected.shippingFee??0);
      dueInput.value="0";dueDate.value="";
      resumed=selected;
      scanGeneration++;
      cart.clear(); for(const [id,line] of restored)cart.set(id,line);
      if(customerSelect)customerSelect.value=selected.customerId&&posCustomers.some(c=>c.id===selected.customerId)?selected.customerId:"";
      if(redeemPointsInput)redeemPointsInput.value="0";
      const noteInput=document.querySelector<HTMLInputElement>("#pos-note");if(noteInput)noteInput.value=selected.note??"";
      renderCart();renderTotals();
      if(message){message.className="message";message.textContent="Keranjang "+selected.label+" berhasil diambil. Periksa kembali harga dan stok sebelum pembayaran.";}
    } catch(error) { window.alert(error instanceof Error?error.message:"Gagal mengambil keranjang tersimpan."); }
  });

  document.querySelector<HTMLButtonElement>("#pos-close-cash")?.addEventListener("click", async () => {
    if (cart.size > 0) {
      if (message) message.textContent = "Kosongkan keranjang sebelum menutup sesi kas.";
      return;
    }
    const enteredCash = await askText("Masukkan jumlah uang tunai fisik saat ini (Rp):", "0");
    if (enteredCash === null) return;
    const countedCash = Number(enteredCash);
    if (!Number.isSafeInteger(countedCash) || countedCash < 0 || countedCash > 1_000_000_000_000) return;
    const confirmed = window.confirm("Tutup sesi kas sekarang? Transaksi baru akan memerlukan sesi kas baru.");
    if (!confirmed) return;
    try {
      await flushDraft();
      const result = await window.bizni.closeCashSession({cashSessionId:cashSession.id,countedCash});
      window.alert("Sesi kas ditutup. Kas yang seharusnya: " + moneyFormat(result.expectedCash ?? 0) +
        ". Selisih: " + moneyFormat(countedCash - (result.expectedCash ?? 0)) + ".");
      await renderPos(session);
    } catch(error) {
      if (message) { message.className = "message error"; message.textContent = error instanceof Error ? error.message : "Gagal menutup kas."; }
    }
  });
  paymentSelect?.addEventListener("change", () => { if(tenderedInput) tenderedInput.value=""; renderTotals(); if(selectedMethod()?.type==="cash") tenderedInput?.focus(); });
  customerSelect?.addEventListener("change", () => { if(redeemPointsInput && !customerSelect.value) redeemPointsInput.value="0"; renderCart(); renderTotals(); });
  redeemPointsInput?.addEventListener("input", renderTotals);
  const closePayment = () => { if (checkoutRecoveryRequired || checkoutInProgress) return; if (paymentModal) paymentModal.hidden = true; document.querySelector<HTMLInputElement>('#pos-search input[name="search"]')?.focus(); };
  const openPayment = async () => {
    while (pendingScans) await scanQueue;
    const editing = document.activeElement;
    if (editing instanceof HTMLInputElement && editing.matches("[data-qty]")) {
      if (!editing.value || !editing.validity.valid || editing.valueAsNumber > 1_000_000) {
        showStockNotice("Periksa jumlah barang sebelum membayar.");
        editing.select();
        return;
      }
      editing.blur();
    }
    if (!cart.size || !paymentModal || !paymentModal.isConnected || checkoutInProgress || checkoutRecoveryRequired) return;
    const short = [...cart.values()].find(line => exceedsStock(line.item, line.quantityMilli));
    if (short) {
      showStockNotice("Stok " + short.item.sku + " tidak cukup. Kurangi jumlah atau hapus barang sebelum membayar.");
      cartElement?.querySelector<HTMLInputElement>(`[data-qty="${CSS.escape(short.item.variantId)}"]`)?.select();
      return;
    }
    if (!paymentModal.hidden) return;
    {
      const cashMethod=paymentMethods.find(method=>method.type==="cash");
      if(cashMethod && paymentSelect) paymentSelect.value=cashMethod.id;
      if(tenderedInput) tenderedInput.value="";
      const details=paymentModal.querySelector("details");
      if(details) details.open=!!(pricingError || secondPaymentSelect?.value || Number(dueInput.value) || Number(redeemPointsInput?.value));
    }
    if (paymentMessage) { paymentMessage.textContent = ""; paymentMessage.className = "message"; }
    paymentModal.hidden = false;
    renderTotals();
    if (selectedMethod()?.type === "cash" && !tenderedInput?.disabled) { tenderedInput?.focus(); tenderedInput?.select(); }
    else { const details=paymentModal.querySelector("details"); if(details) details.open=true; paymentSelect?.focus(); }
  };
  openPaymentButton?.addEventListener("click", () => void openPayment());
  document.querySelector<HTMLButtonElement>("#pos-payment-close")?.addEventListener("click", closePayment);
  paymentModal?.addEventListener("click", event => { if (event.target === paymentModal) closePayment(); });
  for(const input of [shipping,orderDiscount])input.addEventListener("input",renderTotals);
  dueInput.addEventListener("input", () => {
    if (tenderedInput) tenderedInput.value = "0";
    renderTotals();
  });
  tenderedInput?.addEventListener("input", () => renderTotals());
  secondPaymentSelect?.addEventListener("change", () => { if (secondAmountInput) secondAmountInput.value = "1"; renderTotals(); });
  secondAmountInput?.addEventListener("input", () => renderTotals());
  let checkoutInProgress = false;
  let pendingCheckoutClientTxId: string | null = null;
  let pendingCheckoutPayload: Parameters<typeof window.bizni.checkoutPos>[0] | null = null;
  let checkoutRecoveryRequired = false;
  let recoveringPersistedCheckout = false;
  const lockCheckoutAttempt = (reason = "") => {
    checkoutRecoveryRequired = true;
    for (const control of appRoot.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | HTMLButtonElement>(
      "input,select,textarea,button"
    )) {
      if (control === checkoutButton || control === cancelRecoveryButton) continue;
      control.disabled = true;
    }
    if (checkoutButton) { checkoutButton.disabled = false; checkoutButton.textContent = "Ulangi konfirmasi transaksi"; }
    if (cancelRecoveryButton) { cancelRecoveryButton.hidden = false; cancelRecoveryButton.disabled = false; }
    if (paymentMessage) {
      paymentMessage.className = "message error";
      paymentMessage.textContent = (reason ? reason + " " : "") + "Status transaksi belum dapat dipastikan. Keranjang dikunci agar tidak berubah. Tekan ulangi konfirmasi untuk memeriksa transaksi yang sama.";
    }
  };
  cancelRecoveryButton?.addEventListener("click", async () => {
    if (checkoutInProgress || !pendingCheckoutClientTxId || !checkoutRecoveryRequired) return;
    if (!window.confirm("Batalkan pemulihan ini? Bizni akan memeriksa database terlebih dahulu. Jika transaksi sudah tersimpan, pembatalan akan ditolak.")) return;
    cancelRecoveryButton.disabled = true;
    try {
      await window.bizni.cancelPendingCheckout({clientTxId:pendingCheckoutClientTxId});
      pendingCheckoutClientTxId = null;
      pendingCheckoutPayload = null;
      checkoutRecoveryRequired = false;
      recoveringPersistedCheckout = false;
      await renderPos(session);
    } catch (error) {
      if (paymentMessage) { paymentMessage.className = "message error"; paymentMessage.textContent = error instanceof Error ? error.message : "Pemulihan tidak dapat dibatalkan."; }
      cancelRecoveryButton.disabled = false;
    }
  });
  const completeCheckout = async () => {
    if ((checkoutRecoveryRequired || pricingError) && !pendingCheckoutPayload) return;
    const method = selectedMethod();
    const secondMethod = paymentMethods.find(item => item.id === secondPaymentSelect?.value);
    const secondAmount = secondMethod ? Number(secondAmountInput?.value ?? 0) : 0;
    const dueAmount = Number(dueInput.value);
    const firstAmount = quoteTotal - secondAmount - dueAmount;
    if (!pendingCheckoutPayload && (!Number.isSafeInteger(dueAmount) || dueAmount < 0 || dueAmount > quoteTotal ||
        (dueAmount > 0 && (!selectedCustomer() || !dueDate.value || !dueDate.checkValidity())))) {
      alert("Untuk penjualan tempo pilih pelanggan, isi sisa tagihan maksimal sebesar total, dan pilih tanggal jatuh tempo.");
      return;
    }
    if (checkoutInProgress || (!pendingCheckoutPayload && (!method || cart.size === 0))) return;
    if (!pendingCheckoutPayload && secondMethod && (secondMethod.id === method?.id || !Number.isSafeInteger(secondAmount) || secondAmount <= 0 || secondAmount >= quoteTotal - dueAmount)) {
      const targetMessage = paymentMessage ?? message;
      if (targetMessage) { targetMessage.className = "message error"; targetMessage.textContent = "Pilih metode kedua yang berbeda dan nominalnya harus lebih kecil dari total transaksi."; }
      secondAmountInput?.focus(); return;
    }
    const firstTendered = method?.type === "cash" ? Number(tenderedInput?.value ?? 0) : firstAmount;
    if (!pendingCheckoutPayload && (!Number.isSafeInteger(firstTendered) || firstTendered < firstAmount)) {
      const targetMessage = paymentMessage ?? message;
      if (targetMessage) { targetMessage.className = "message error"; targetMessage.textContent = "Uang diterima metode pertama belum mencukupi nominal pembayaran."; }
      tenderedInput?.focus(); tenderedInput?.select(); return;
    }
    const freshAttempt = !pendingCheckoutPayload;
    if(freshAttempt)saveDraft();
    checkoutInProgress = true;
    if(paymentModal)paymentModal.inert=true;
    if (cancelRecoveryButton) cancelRecoveryButton.disabled = true;
    pendingCheckoutClientTxId ??= crypto.randomUUID();
    if (checkoutButton) { checkoutButton.disabled = true; checkoutButton.textContent = "Menyimpan transaksi…"; }
    if (message) { message.className = "message"; message.textContent = ""; }
    if (paymentMessage) { paymentMessage.className = "message"; paymentMessage.textContent = ""; }
    const customer = selectedCustomer();
    try {
    await writes;
    if(freshAttempt && !durable)throw Error("Keranjang belum tersimpan. Periksa penyimpanan lalu coba lagi.");
    const receiptPriced = new Map<string, PricedVariant>([...cart.values()].map(({item}) => [item.variantId, {
      variantId: item.variantId, sellPrice: item.sellPrice, branchPrice: item.branchPrice,
      memberPrice: item.memberPrice, wholesalePrice: item.wholesalePrice,
      wholesaleMinQty: item.wholesaleMinQtyMilli == null ? null : item.wholesaleMinQtyMilli / 1000,
      allowDecimal: item.allowDecimal,
    }]));
    const receiptTotals = recoveringPersistedCheckout ? {lines:[]} : computeCart({lines:[...cart.values()].map(line => ({variantId:line.item.variantId,quantity:line.quantityMilli/1000,discount:parseDiscount(discounts.get(line.item.variantId)??"")})),transactionDiscount:parseDiscount(orderDiscount.value),shippingFee:Number(shipping.value)},
      receiptPriced, {isMember:customer?.isMember === true, tax:taxConfig});
    const receiptLines = receiptTotals.lines.map(line => {
      const item = cart.get(line.variantId)!.item;
      return {name:item.productName + (item.variantName ? " · " + item.variantName : ""),
        sku:item.sku, quantity:Math.round(line.quantity * 1000), price:line.unitPrice, lineTotal:line.lineTotal};
    });
    const note = document.querySelector<HTMLInputElement>("#pos-note")?.value || null;
    if (!pendingCheckoutPayload) {
      pendingCheckoutPayload = {
        ...(resumed?{sourceCartId:resumed.id}:{}),
        lines: [...cart.values()].map(line => ({variantId:line.item.variantId,quantityMilli:line.quantityMilli})),
        discounts:Object.fromEntries(discounts),discount:orderDiscount.value,shippingFee:Number(shipping.value),
        dueAmount, dueDate: dueAmount ? dueDate.value : null, paymentMethodId: method!.id, tendered: firstTendered, cashSessionId: cashSession.id, note,
        ...(secondMethod ? {payments:[{paymentMethodId:method!.id,amount:firstAmount,tendered:firstTendered},{paymentMethodId:secondMethod.id,amount:secondAmount,tendered:secondAmount}]} : {}),
        customerId: customer?.id ?? null,
        redeemPoints: Number(redeemPointsInput?.value ?? 0),
        clientTxId: pendingCheckoutClientTxId!,
      };
    }
      await window.bizni.savePendingCheckout({
        clientTxId: pendingCheckoutClientTxId!,
        payload: pendingCheckoutPayload!,
      });
      const result = await window.bizni.checkoutPos(pendingCheckoutPayload);
      const committedId=pendingCheckoutPayload.clientTxId!;
      document.onkeydown=null;
      if(recoveringPersistedCheckout){
        await renderPos(session);
        return;
      }
      const receiptTime = new Date().toLocaleString("id-ID");
      document.documentElement.style.setProperty("--receipt-width", readPrintSettings().paperWidth + "mm");
      appRoot.innerHTML = `
        <section class="receipt-print">
          <div class="receipt-brand">${readBranding().logo ? `<img src="${readBranding().logo}" alt="Logo" />` : "<strong>BIZNI</strong>"}</div>
          <h2>${escapeHtml(taxConfig.storeName||session.businessName)}</h2><p style="white-space:pre-line">${escapeHtml(taxConfig.receiptHeader??"")}</p><p>${escapeHtml(session.branchName)}</p>
          <hr /><p>No. ${escapeHtml(result.invoiceNumber)}</p><p>${receiptTime}</p>${customer ? `<p>Pelanggan: ${escapeHtml(customer.name)}${customer.isMember ? " · Member" : ""}</p>` : ""}<hr />
          ${receiptLines.map(line => `<div class="receipt-line"><span>${escapeHtml(line.name)}<br />${quantityFormat(line.quantity)} × ${moneyFormat(line.price)}</span><strong>${moneyFormat(line.lineTotal)}</strong></div>`).join("")}
          ${"transactionDiscount" in receiptTotals && receiptTotals.transactionDiscount ? `<div class="receipt-line"><span>Diskon transaksi</span><span>−${moneyFormat(receiptTotals.transactionDiscount)}</span></div>` : ""}
          ${Number(shipping.value)?`<div class="receipt-line"><span>Ongkir</span><span>${moneyFormat(Number(shipping.value))}</span></div>`:""}
          ${"taxAmount" in receiptTotals && receiptTotals.taxAmount && !result.pointsRedeemed ? `<div class="receipt-line"><span>Pajak${taxConfig.inclusive?" (termasuk)":""}</span><span>${moneyFormat(receiptTotals.taxAmount)}</span></div>`:""}
          ${result.pointsRedeemed > 0 ? `<div class="receipt-line"><span>Penukaran ${result.pointsRedeemed} poin</span><strong>−${moneyFormat(result.loyaltyDiscount)}</strong></div>` : ""}
          <hr /><div class="receipt-line"><strong>Total</strong><strong>${moneyFormat(result.grandTotal)}</strong></div>
          ${(secondMethod ? [{name:method!.name,amount:firstAmount},{name:secondMethod.name,amount:secondAmount}] : [{name:method!.name,amount:result.paidAmount}]).map(payment => `<div class="receipt-line"><span>${escapeHtml(payment.name)}</span><span>${moneyFormat(payment.amount)}</span></div>`).join("")}
          ${dueAmount ? `<div class="receipt-line"><span>Sisa tagihan</span><strong>${moneyFormat(dueAmount)}</strong></div><p>Jatuh tempo ${escapeHtml(dueDate.value)}</p>` : ""}
          <div class="receipt-line"><span>Kembalian</span><strong>${moneyFormat(result.changeAmount)}</strong></div>
          ${note ? `<p>Catatan: ${escapeHtml(note)}</p>` : ""}
          <hr /><p class="receipt-thanks" style="white-space:pre-line">${escapeHtml(taxConfig.receiptFooter??"Terima kasih telah berbelanja.")}</p>
        </section>
        <div class="receipt-actions"><p class="message success">Transaksi tersimpan. Mengirim nota ke printer…</p><button id="receipt-return" type="button">Kembali ke kasir</button><button id="receipt-reprint" class="secondary" type="button">Cetak ulang</button></div>`;
      const back = document.querySelector<HTMLButtonElement>("#receipt-return")!;
      const reprint = document.querySelector<HTMLButtonElement>("#receipt-reprint")!;
      const status = document.querySelector<HTMLElement>(".receipt-actions .message")!;
      const returnToPos = () => {
        if (!back.isConnected || back.disabled) return;
        back.disabled = reprint.disabled = true;
        void window.bizni.clearPendingCheckout({clientTxId:committedId}).then(()=>renderPos(session)).catch(()=>{
          status.textContent="Transaksi tersimpan. Klik kembali untuk melanjutkan.";
          back.disabled=false;
        });
      };
      const print = async () => {
        if (reprint.disabled || !back.isConnected) return;
        reprint.disabled = true;
        status.className = "message success";
        status.textContent = "Transaksi tersimpan. Mengirim nota ke printer…";
        try {
          await window.bizni.printReceipt(readPrintSettings());
          returnToPos();
        } catch (error) {
          if (!back.isConnected || back.disabled) return;
          status.className = "message error";
          status.textContent = "Transaksi tersimpan. " + (error instanceof Error ? error.message : "Printer tidak tersedia.");
          reprint.disabled = false;
          back.focus();
        }
      };
      back.addEventListener("click", returnToPos);
      reprint.addEventListener("click", () => void print());
      await print();
    } catch(error) {
      if (paymentMessage) { paymentMessage.className = "message error"; paymentMessage.textContent = error instanceof Error ? error.message : "Transaksi gagal disimpan."; }
      else if (message) { message.className = "message error"; message.textContent = error instanceof Error ? error.message : "Transaksi gagal disimpan."; }
      // Only release a fresh attempt after the database has atomically checked
      // that there is no committed sale and removed this cashier's intent.
      if (freshAttempt && pendingCheckoutClientTxId && pendingCheckoutPayload) {
        try {
          await window.bizni.cancelPendingCheckout({clientTxId:pendingCheckoutClientTxId});
          pendingCheckoutClientTxId = null;
          pendingCheckoutPayload = null;
        } catch { /* Committed or uncertain: keep the original ID for recovery. */ }
      }
      checkoutInProgress = false;
      if(paymentModal)paymentModal.inert=false;
      if (pendingCheckoutPayload) {
        lockCheckoutAttempt(error instanceof Error ? error.message : "");
      } else if (checkoutButton) {
        checkoutButton.disabled = false;
        checkoutButton.textContent = "Selesaikan Transaksi & Cetak Nota";
      }
    }
  };
  checkoutButton?.addEventListener("click", () => void completeCheckout());
  tenderedInput?.addEventListener("keydown", event => {
    if (event.key === "Enter") { event.preventDefault(); void completeCheckout(); }
  });
  document.onkeydown = event => {
    if (document.querySelector("dialog[open]")) return;
    if (checkoutInProgress) { event.preventDefault(); return; }
    const target = event.target as HTMLElement | null;
    const typing = !!target && (target.matches("input,textarea,select") || target.isContentEditable);
    if (event.key === "Escape") {
      event.preventDefault();
      if (paymentModal && !paymentModal.hidden) { closePayment(); return; }
      void leave(); return;
    }
    if (event.key === "F2") {
      event.preventDefault(); if (paymentModal && !paymentModal.hidden) return; const search = document.querySelector<HTMLInputElement>('#pos-search input[name="search"]'); search?.focus(); search?.select(); return;
    }
    if (event.key === "F8") {
      event.preventDefault();
      if (!cart.size && !pendingScans) { if (message) message.textContent = "Tambahkan barang terlebih dahulu."; return; }
      void openPayment();
      return;
    }
    if (paymentModal && !paymentModal.hidden) {
      if (event.key === "Tab") {
        const controls=[...paymentModal.querySelectorAll<HTMLElement>("button, input, select, summary")].filter(el=>!el.matches(":disabled") && el.getClientRects().length>0);
        const first=controls[0],last=controls.at(-1);
        if(event.shiftKey && document.activeElement===first){event.preventDefault();last?.focus();}
        else if(!event.shiftKey && document.activeElement===last){event.preventDefault();first?.focus();}
      }
      return;
    }
    if (!typing && event.ctrlKey && event.key === "Backspace") {
      event.preventDefault();
      if (cart.size && window.confirm("Kosongkan semua barang dari keranjang?")) { clearCart(); }
      return;
    }
    if (!typing && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      const buttons = [...(itemsElement?.querySelectorAll<HTMLButtonElement>("[data-add]") ?? [])];
      if (!buttons.length) return;
      event.preventDefault();
      const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
      buttons[Math.max(0, Math.min(buttons.length - 1, index + (event.key === "ArrowDown" ? 1 : -1)))]?.focus();
    }
    if (!typing && event.key === "Enter" && target?.matches("[data-add]")) {
      event.preventDefault(); (target as HTMLButtonElement).click();
    }
  };
  try {
    const [items, methods, tax, customers] = await Promise.all([window.bizni.getPosCatalog({}), window.bizni.getPosPaymentMethods(), window.bizni.getPosTaxConfig(), window.bizni.listPosCustomers({})]);
    catalog = items; paymentMethods = methods; taxConfig = tax; posCustomers = customers;
    if (paymentSelect) paymentSelect.innerHTML = methods.map(method => `<option value="${method.id}">${escapeHtml(method.name)}</option>`).join("");
    if (secondPaymentSelect) secondPaymentSelect.innerHTML = `<option value="">Tidak digunakan</option>` + methods.map(method => `<option value="${method.id}">${escapeHtml(method.name)}</option>`).join("");
    if (customerSelect) customerSelect.innerHTML = `<option value="">Pelanggan umum</option>` + customers.map(customer => `<option value="${customer.id}">${escapeHtml(customer.name)}${customer.isMember ? " · Member" : ""}${customer.whatsapp ? " · " + escapeHtml(customer.whatsapp) : ""}</option>`).join("");
    if (!methods.length && message) message.textContent = "Belum ada metode pembayaran aktif.";
    const draft=await window.bizni.activeCart({action:"read"});
    if(draft){
      if(draft.sourceCartId){
        resumed=(await window.bizni.listSuspendedCarts()).find(row=>row.id===draft.sourceCartId)??null;
        if(!resumed)throw Error("Pesanan tersimpan sudah diproses atau dihapus. Periksa riwayat penjualan.");
      }
      for(const line of draft.lines){
        const item=catalog.find(r=>r.variantId===line.variantId) ??
          (await window.bizni.getPosCatalog({search:line.variantId})).find(r=>r.variantId===line.variantId);
        if(!item)throw Error("Barang tidak tersedia. Periksa kembali produk di katalog.");
        cart.set(line.variantId,{item,quantityMilli:line.quantityMilli});
      }
      for(const [id,value] of Object.entries(draft.discounts))discounts.set(id,value);
      orderDiscount.value=draft.discount;
      shipping.value=String(draft.shippingFee);
      noteField.value=draft.note;
      if(customerSelect)customerSelect.value=draft.customerId??"";
      if(redeemPointsInput)redeemPointsInput.value=draft.points;
      dueInput.value=draft.due;
      dueDate.value=draft.dueDate;
      if(secondPaymentSelect)secondPaymentSelect.value=draft.secondMethod;
      if(secondAmountInput)secondAmountInput.value=draft.secondAmount;
      lastDraft=JSON.stringify(snapshot());
      savedStatus.textContent="Keranjang dipulihkan. Periksa harga, pelanggan dan stok sebelum membayar.";
    }
    renderCatalog(); renderCart(); renderTotals();
    ready=true;
    if(layout)layout.inert=false;

    if (pending) {
      pendingCheckoutClientTxId = pending.clientTxId;
      pendingCheckoutPayload = { ...pending.payload, clientTxId: pending.clientTxId };
      recoveringPersistedCheckout = true;
      if (cancelRecoveryButton) cancelRecoveryButton.hidden = false;
      if (paymentModal) paymentModal.hidden = false;
      lockCheckoutAttempt();
      if (paymentMessage) paymentMessage.textContent = "Pembayaran terputus dan belum tercatat. Pastikan uang diterima sebelum mengonfirmasi. Batalkan untuk kembali ke keranjang.";
    } else {
      const searchInput = document.querySelector<HTMLInputElement>('#pos-search input[name="search"]'); searchInput?.focus();
    }
  } catch(error) {
    if (itemsElement) itemsElement.textContent = error instanceof Error ? error.message : "Kasir gagal dimuat.";
    if(!pending && layout){
      const discard=document.createElement("button");
      discard.textContent="Buang keranjang yang tidak dapat dipulihkan";
      discard.className="secondary";
      discard.onclick=async()=>{
        if(!window.confirm("Hapus keranjang aktif yang belum dibayar? Riwayat penjualan tetap tersimpan."))return;
        try{await window.bizni.activeCart({action:"save",sessionId:drawerId,cart:null});await renderPos(session);}
        catch{discard.textContent="Gagal menghapus. Coba lagi.";}
      };
      layout.before(discard);
    }
    document.getElementById("pos-back")!.onclick=()=>void renderHome(session);
    document.onkeydown=null;
  }
}

async function initialize(): Promise<void> {
  try {
    applyBranding();
    const [appVersion, database] = await Promise.all([window.bizni.getVersion(), window.bizni.getDatabaseStatus()]);
    document.title = `Bizni Desktop ${appVersion.version}`;
    if (version) version.textContent = `Versi ${appVersion.version} · Build ${__BIZNI_BUILD__} · ${appVersion.platform} · SQLite ${database.schemaVersion}`;
    const subtitle = document.querySelector(".brand-subtitle");
    if (subtitle) subtitle.textContent = `Desktop ${appVersion.version} · Offline lokal`;
    if (!database.ready) { if (appRoot) appRoot.innerHTML = '<h1>Database belum siap.</h1><p class="description">Periksa log aplikasi sebelum melanjutkan.</p>'; return; }
    const license=await window.bizni.shopLicense("status");
    if(license.commercial&&!license.holder&&appRoot){
      appRoot.innerHTML=`<section class="panel"><h1>Aktifkan Bizni Desktop</h1><p>Kirim ID instalasi ini kepada penerbit untuk mendapatkan lisensi permanen.</p><label>ID instalasi<input readonly value="${escapeHtml(license.installation)}"></label><button id="activate">Pilih file lisensi</button><p role="alert"></p></section>`;
      appRoot.querySelector<HTMLButtonElement>("#activate")!.onclick=async()=>{
        try{await window.bizni.shopLicense("import");await initialize();}
        catch(e){appRoot!.querySelector("[role=alert]")!.textContent=e instanceof Error?e.message:"Aktivasi gagal.";}
      };return;
    }
    const setup = await window.bizni.getSetupStatus();
    if (!setup.initialized) { renderSetup(); return; }
    const session = await window.bizni.getSession();
    if (session.authenticated) await enterWorkspace(session); else renderLogin();
  } catch {
    if (appRoot) appRoot.innerHTML = '<h1>Tidak dapat memulai Bizni.</h1><p class="description">Jembatan aplikasi atau database lokal gagal diinisialisasi.</p>';
  }
}
void initialize();
