import { getLocalFundsReport, getLocalProfitReport, type LocalProfitReport, type LocalFundsReport } from "./finance-report";
import { divRoundHalfUp, toSafeNumber } from "../../domain/src/money";
import { assertLocalAuthorization } from "./authorization";
import type { SqliteMigrationAdapter } from "./migrations";

export interface LocalReportSummary {
  startDate:string;endDate:string;transactions:number;grossSales:number;refunds:number;netSales:number;
  discounts:number;tax:number;paidAtSale:number;outstandingAtSale:number;currentOutstanding:number;
  receivablesCreated:number;receivablesCollected:number;
  cashIn:number;cashOut:number;expenses:number;
}
export interface LocalReportDaily {
  date:string;transactions:number;grossSales:number;refunds:number;netSales:number;paid:number;
}
export interface LocalReportPayment {
  methodName:string;type:string;amount:number;transactionCount:number;
}
export interface LocalReportProduct {
  productName:string;variantName:string;sku:string;quantityMilli:number;netSales:number;
}
export interface LocalStockValueRow {
  warehouseId:string;warehouseName:string;productName:string;variantName:string;sku:string;
  quantityMilli:number;costPrice:number;value:number|null;
}
export interface LocalSupplierReportRow {
  supplierId:string;supplierName:string;orders:number;orderedAmount:number;paidInPeriod:number;
  returnedInPeriod:number;balance:number;overdueBalance:number;
}
import { periodJournal, receiptsInPeriod } from "./journal";
export interface LocalReportData {
  journal:ReturnType<typeof periodJournal>;
  summary:LocalReportSummary;daily:LocalReportDaily[];
  payments:LocalReportPayment[];topProducts:LocalReportProduct[];
  branch:{id:string;name:string};
  profit:LocalProfitReport;funds:LocalFundsReport;
  stock:{rows:LocalStockValueRow[];knownValue:number;missingCostRows:number;negativeRows:number;warehouseCount:number};
  purchasing:{suppliers:LocalSupplierReportRow[];orders:number;orderedAmount:number;paidInPeriod:number;returnedInPeriod:number;balance:number;overdueBalance:number};
}

function dateRange(startDate:string,endDate:string):{start:string;end:string}{
  const valid=(value:string)=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&!Number.isNaN(Date.parse(value+"T00:00:00Z"))&&new Date(value+"T00:00:00Z").toISOString().slice(0,10)===value;
  if(!valid(startDate)||!valid(endDate))throw new Error("Tanggal laporan harus menggunakan format YYYY-MM-DD.");
  const startDay=Date.parse(startDate+"T00:00:00Z"),endDay=Date.parse(endDate+"T00:00:00Z");
  if(endDay<startDay)throw new Error("Tanggal akhir laporan tidak boleh sebelum tanggal awal.");
  if((endDay-startDay)/86_400_000>365)throw new Error("Rentang laporan maksimal 366 hari.");
  // Local operational day follows the Indonesian default timezone (UTC+7).
  return{start:new Date(startDay-7*60*60*1000).toISOString(),end:new Date(endDay+86_400_000-7*60*60*1000).toISOString()};
}

/** Report balances reflect the live database, not a historical inventory snapshot.
 * Zero cost is treated as unverified, not as a free product. Negative stock
 * remains visible and signed so discrepancies cannot be silently hidden. */
async function stockValue(database:SqliteMigrationAdapter,tenantId:string,branchId:string):Promise<LocalReportData["stock"]>{
 const rows=await database.query<{warehouse_id:string;warehouse_name:string;product_name:string;variant_name:string;sku:string;quantity_milli:number;cost_price:number}>(
  `SELECT w.id AS warehouse_id,w.name AS warehouse_name,p.name AS product_name,v.name AS variant_name,
   v.sku,b.quantity_milli,v.cost_price
   FROM stock_balances b JOIN warehouses w ON w.tenant_id=b.tenant_id AND w.id=b.warehouse_id
   JOIN product_variants v ON v.tenant_id=b.tenant_id AND v.id=b.variant_id
   JOIN products p ON p.tenant_id=v.tenant_id AND p.id=v.product_id
   WHERE b.tenant_id=? AND w.branch_id=? AND b.quantity_milli<>0
   ORDER BY w.name,p.name,v.sku;`,[tenantId,branchId]);
 const result=rows.map(row=>{
  const quantity=Number(row.quantity_milli),cost=Number(row.cost_price);
  const value=cost===0?null:toSafeNumber(divRoundHalfUp(BigInt(cost)*BigInt(Math.abs(quantity)),1000n)*(quantity<0?-1n:1n));
  return{warehouseId:row.warehouse_id,warehouseName:row.warehouse_name,productName:row.product_name,variantName:row.variant_name,
   sku:row.sku,quantityMilli:quantity,costPrice:cost,value};
 });
 const warehouseCount=(await database.query<{count:number}>("SELECT COUNT(*) AS count FROM warehouses WHERE tenant_id=? AND branch_id=?",[tenantId,branchId]))[0]!.count;
 return{rows:result,knownValue:toSafeNumber(result.reduce((total,row)=>total+BigInt(row.value??0),0n)),
  missingCostRows:result.filter(row=>row.value===null).length,negativeRows:result.filter(row=>row.quantityMilli<0).length,warehouseCount};
}

async function purchasingReport(database:SqliteMigrationAdapter,tenantId:string,branchId:string,start:string,end:string):Promise<LocalReportData["purchasing"]>{
 const now=new Date().toISOString(),today=new Date(Date.parse(now)+7*3600000).toISOString().slice(0,10);
 // Aggregate each ledger independently: joining items, payments and returns
 // directly would multiply amounts for orders with several ledger entries.
 const rows=await database.query<{supplier_id:string;supplier_name:string;orders:number;ordered_amount:number;paid:number;returned:number;balance:number;overdue:number}>(
  `WITH scoped AS (
    SELECT * FROM purchases WHERE tenant_id=? AND branch_id=? AND status NOT IN ('draft','canceled')
   ), orders AS (
    SELECT supplier_id,COUNT(CASE WHEN created_at>=? AND created_at<? THEN 1 END) AS orders,
     SUM(CASE WHEN created_at>=? AND created_at<? THEN grand_total ELSE 0 END) AS ordered_amount,
     SUM(MAX(0,grand_total-paid_amount-returned_amount)) AS balance,
     SUM(CASE WHEN due_date<? THEN MAX(0,grand_total-paid_amount-returned_amount) ELSE 0 END) AS overdue
    FROM scoped GROUP BY supplier_id
   ), payments AS (
    SELECT p.supplier_id,SUM(pp.amount) AS amount FROM scoped p JOIN purchase_payments pp ON pp.tenant_id=p.tenant_id AND pp.purchase_id=p.id
    WHERE pp.paid_at>=? AND pp.paid_at<? GROUP BY p.supplier_id
   ), returns AS (
    SELECT p.supplier_id,SUM(pr.total_amount) AS amount FROM scoped p JOIN purchase_returns pr ON pr.tenant_id=p.tenant_id AND pr.purchase_id=p.id
    WHERE pr.created_at>=? AND pr.created_at<? GROUP BY p.supplier_id
   )
   SELECT s.id AS supplier_id,s.name AS supplier_name,o.orders,o.ordered_amount,COALESCE(pp.amount,0) AS paid,
    COALESCE(pr.amount,0) AS returned,o.balance,o.overdue
   FROM orders o JOIN suppliers s ON s.tenant_id=? AND s.id=o.supplier_id
   LEFT JOIN payments pp ON pp.supplier_id=o.supplier_id LEFT JOIN returns pr ON pr.supplier_id=o.supplier_id
   WHERE o.orders>0 OR o.balance>0 OR COALESCE(pp.amount,0)>0 OR COALESCE(pr.amount,0)>0
   ORDER BY o.balance DESC,s.name;`,[tenantId,branchId,start,end,start,end,today,start,end,start,end,tenantId]);
 const suppliers=rows.map(row=>({supplierId:row.supplier_id,supplierName:row.supplier_name,orders:Number(row.orders),
  orderedAmount:Number(row.ordered_amount),paidInPeriod:Number(row.paid),returnedInPeriod:Number(row.returned),
  balance:Number(row.balance),overdueBalance:Number(row.overdue)}));
 const totals=suppliers.reduce((total,row)=>({orders:total.orders+row.orders,orderedAmount:total.orderedAmount+row.orderedAmount,
  paidInPeriod:total.paidInPeriod+row.paidInPeriod,returnedInPeriod:total.returnedInPeriod+row.returnedInPeriod,
  balance:total.balance+row.balance,overdueBalance:total.overdueBalance+row.overdueBalance}),
  {orders:0,orderedAmount:0,paidInPeriod:0,returnedInPeriod:0,balance:0,overdueBalance:0});
 return{...totals,suppliers};
}

export async function getLocalReportData(
 database:SqliteMigrationAdapter,input:{userId:string;tenantId:string;branchId:string;startDate:string;endDate:string},
):Promise<LocalReportData>{
 return database.transaction(async()=>{
 await assertLocalAuthorization(database,{userId:input.userId,tenantId:input.tenantId,permission:"reports.view",branchId:input.branchId});
 const range=dateRange(input.startDate,input.endDate),{start,end}=range;
 const [sales,refunds,receivables,collections,cash,daily,productRows,salePaymentRows,receivablePaymentRows,stock,purchasing,branches,profit,funds,received]=await Promise.all([
  database.query<{transactions:number;gross_sales:number;discounts:number;tax:number;paid:number;outstanding:number}>(
   `SELECT COUNT(CASE WHEN status<>'voided' THEN 1 END) AS transactions,
     COALESCE(SUM(CASE WHEN status<>'voided' THEN grand_total ELSE 0 END),0) AS gross_sales,
     COALESCE(SUM(CASE WHEN status<>'voided' THEN item_discount_total+transaction_discount ELSE 0 END),0) AS discounts,
     COALESCE(SUM(CASE WHEN status<>'voided' THEN tax_amount ELSE 0 END),0) AS tax,
     COALESCE(SUM(CASE WHEN status<>'voided' THEN paid_amount ELSE 0 END),0) AS paid,
     COALESCE(SUM(CASE WHEN status<>'voided' THEN due_amount ELSE 0 END),0) AS outstanding
    FROM sales WHERE tenant_id=? AND branch_id=? AND created_at>=? AND created_at<?;`,
   [input.tenantId,input.branchId,start,end]),
  database.query<{amount:number}>(
   "SELECT COALESCE(SUM(refund_amount),0) AS amount FROM sale_returns WHERE tenant_id=? AND branch_id=? AND created_at>=? AND created_at<?;",
   [input.tenantId,input.branchId,start,end]),
  database.query<{amount:number}>(
   "SELECT COALESCE(SUM(original_amount),0) AS amount FROM active_receivables WHERE tenant_id=? AND branch_id=? AND created_at>=? AND created_at<?;",
   [input.tenantId,input.branchId,start,end]),
  database.query<{amount:number}>(
   `SELECT COALESCE(SUM(rp.amount),0) AS amount FROM receivable_payments rp
    JOIN receivables r ON r.tenant_id=rp.tenant_id AND r.id=rp.receivable_id
    WHERE r.tenant_id=? AND r.branch_id=? AND rp.paid_at>=? AND rp.paid_at<?;`,
   [input.tenantId,input.branchId,start,end]),
  database.query<{cash_in:number;cash_out:number;expenses:number}>(
   `SELECT COALESCE(SUM(CASE WHEN cm.type='cash_in' THEN cm.amount ELSE 0 END),0) AS cash_in,
     COALESCE(SUM(CASE WHEN cm.type='cash_out' THEN cm.amount ELSE 0 END),0) AS cash_out,
     COALESCE(SUM(CASE WHEN cm.type='expense' THEN cm.amount ELSE 0 END),0) AS expenses
    FROM cash_movements cm JOIN cash_sessions cs ON cs.tenant_id=cm.tenant_id AND cs.id=cm.cash_session_id
    WHERE cm.tenant_id=? AND cs.branch_id=? AND cm.created_at>=? AND cm.created_at<?;`,
   [input.tenantId,input.branchId,start,end]),
  database.query<{date:string;transactions:number;gross_sales:number;refunds:number;paid:number}>(
   `WITH days AS (
      SELECT date(created_at,'+7 hours') AS day FROM sales WHERE tenant_id=? AND branch_id=? AND created_at>=? AND created_at<?
      UNION SELECT date(created_at,'+7 hours') AS day FROM sale_returns WHERE tenant_id=? AND branch_id=? AND created_at>=? AND created_at<?
    )
    SELECT days.day AS date,
      (SELECT COUNT(*) FROM sales s WHERE s.tenant_id=? AND s.branch_id=? AND s.status<>'voided' AND date(s.created_at,'+7 hours')=days.day) AS transactions,
      (SELECT COALESCE(SUM(s.grand_total),0) FROM sales s WHERE s.tenant_id=? AND s.branch_id=? AND s.status<>'voided' AND date(s.created_at,'+7 hours')=days.day) AS gross_sales,
      (SELECT COALESCE(SUM(r.refund_amount),0) FROM sale_returns r WHERE r.tenant_id=? AND r.branch_id=? AND date(r.created_at,'+7 hours')=days.day) AS refunds,
      (SELECT COALESCE(SUM(sp.amount),0) FROM sale_payments sp JOIN sales s ON s.tenant_id=sp.tenant_id AND s.id=sp.sale_id WHERE s.tenant_id=? AND s.branch_id=? AND s.status<>'voided' AND date(sp.created_at,'+7 hours')=days.day) AS paid
    FROM days ORDER BY days.day;`,
   [input.tenantId,input.branchId,start,end,input.tenantId,input.branchId,start,end,
    input.tenantId,input.branchId,input.tenantId,input.branchId,input.tenantId,input.branchId,input.tenantId,input.branchId]),
  database.query<{product_name:string;variant_name:string;sku:string;quantity_milli:number;net_sales:number}>(
   `SELECT si.product_name,si.variant_name,si.sku,
     SUM(si.quantity_milli-COALESCE((SELECT SUM(sri.quantity_milli) FROM sale_return_items sri
       JOIN sale_returns sr ON sr.tenant_id=sri.tenant_id AND sr.id=sri.sale_return_id
       WHERE sri.tenant_id=si.tenant_id AND sri.sale_item_id=si.id AND sr.created_at>=? AND sr.created_at<?),0)) AS quantity_milli,
     SUM(si.line_total-COALESCE((SELECT SUM(sri.refund_amount) FROM sale_return_items sri
       JOIN sale_returns sr ON sr.tenant_id=sri.tenant_id AND sr.id=sri.sale_return_id
       WHERE sri.tenant_id=si.tenant_id AND sri.sale_item_id=si.id AND sr.created_at>=? AND sr.created_at<?),0)) AS net_sales
    FROM sale_items si JOIN sales s ON s.tenant_id=si.tenant_id AND s.id=si.sale_id
    WHERE s.tenant_id=? AND s.branch_id=? AND s.status<>'voided' AND s.created_at>=? AND s.created_at<?
    GROUP BY si.product_name,si.variant_name,si.sku ORDER BY net_sales DESC LIMIT 10;`,
   [start,end,start,end,input.tenantId,input.branchId,start,end]),
  database.query<{method_name:string;type:string;amount:number;transactions:number}>(
   `SELECT pm.name AS method_name,sp.type,SUM(sp.amount) AS amount,COUNT(DISTINCT sp.sale_id) AS transactions
    FROM sale_payments sp JOIN sales s ON s.tenant_id=sp.tenant_id AND s.id=sp.sale_id
    JOIN payment_methods pm ON pm.tenant_id=sp.tenant_id AND pm.id=sp.payment_method_id
    WHERE s.tenant_id=? AND s.branch_id=? AND s.status<>'voided' AND sp.created_at>=? AND sp.created_at<?
    GROUP BY pm.name,sp.type;`,
   [input.tenantId,input.branchId,start,end]),
  database.query<{method_name:string;type:string;amount:number;transactions:number}>(
   `SELECT pm.name AS method_name,pm.type,SUM(rp.amount) AS amount,COUNT(DISTINCT rp.receivable_id) AS transactions
    FROM receivable_payments rp JOIN receivables r ON r.tenant_id=rp.tenant_id AND r.id=rp.receivable_id
    JOIN payment_methods pm ON pm.tenant_id=rp.tenant_id AND pm.id=rp.payment_method_id
    WHERE r.tenant_id=? AND r.branch_id=? AND rp.paid_at>=? AND rp.paid_at<?
    GROUP BY pm.name,pm.type;`,
   [input.tenantId,input.branchId,start,end]),
  stockValue(database,input.tenantId,input.branchId),
  purchasingReport(database,input.tenantId,input.branchId,start,end),
  database.query<{id:string;name:string}>("SELECT id,name FROM branches WHERE tenant_id=? AND id=?",[input.tenantId,input.branchId]),
  getLocalProfitReport(database,{...input,start,end}),
  getLocalFundsReport(database,{...input,start,end}),
  receiptsInPeriod(database,input.tenantId,input.branchId,start,end),
 ]);
 const sale=sales[0]!,refund=Number(refunds[0]?.amount??0);
 const paymentMap=new Map<string,LocalReportPayment>();
 for(const row of [...salePaymentRows,...receivablePaymentRows]){
  const key=row.method_name+"|"+row.type,existing=paymentMap.get(key);
  if(existing){existing.amount+=Number(row.amount);existing.transactionCount+=Number(row.transactions);}
  else paymentMap.set(key,{methodName:row.method_name,type:row.type,amount:Number(row.amount),transactionCount:Number(row.transactions)});
 }
 return{
  branch:branches[0]!,stock,purchasing,profit,funds,journal:periodJournal(profit,funds,received,purchasing.returnedInPeriod),
  summary:{startDate:input.startDate,endDate:input.endDate,transactions:Number(sale.transactions),grossSales:Number(sale.gross_sales),
   refunds:refund,netSales:Number(sale.gross_sales)-refund,discounts:Number(sale.discounts),tax:Number(sale.tax),
   paidAtSale:salePaymentRows.reduce((total,row)=>total+Number(row.amount),0),currentOutstanding:Number(sale.outstanding),outstandingAtSale:Number(receivables[0]?.amount??0),
   receivablesCreated:Number(receivables[0]?.amount??0),receivablesCollected:Number(collections[0]?.amount??0),
   cashIn:Number(cash[0]?.cash_in??0),cashOut:Number(cash[0]?.cash_out??0),expenses:Number(cash[0]?.expenses??0)},
  daily:daily.map(row=>({date:row.date,transactions:Number(row.transactions),grossSales:Number(row.gross_sales),
   refunds:Number(row.refunds),netSales:Number(row.gross_sales)-Number(row.refunds),paid:Number(row.paid)})),
  payments:[...paymentMap.values()].sort((a,b)=>b.amount-a.amount),
  topProducts:productRows.map(row=>({productName:row.product_name,variantName:row.variant_name,sku:row.sku,
   quantityMilli:Number(row.quantity_milli),netSales:Number(row.net_sales)})),
 }; });
}
