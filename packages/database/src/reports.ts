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
export interface LocalReportData {
  summary:LocalReportSummary;daily:LocalReportDaily[];
  payments:LocalReportPayment[];topProducts:LocalReportProduct[];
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

export async function getLocalReportData(
 database:SqliteMigrationAdapter,input:{userId:string;tenantId:string;branchId:string;startDate:string;endDate:string},
):Promise<LocalReportData>{
 await assertLocalAuthorization(database,{userId:input.userId,tenantId:input.tenantId,permission:"reports.view",branchId:input.branchId});
 const range=dateRange(input.startDate,input.endDate),{start,end}=range;
 const [sales,refunds,receivables,collections,cash,daily,productRows,salePaymentRows,receivablePaymentRows]=await Promise.all([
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
 ]);
 const sale=sales[0]!,refund=Number(refunds[0]?.amount??0);
 const paymentMap=new Map<string,LocalReportPayment>();
 for(const row of [...salePaymentRows,...receivablePaymentRows]){
  const key=row.method_name+"|"+row.type,existing=paymentMap.get(key);
  if(existing){existing.amount+=Number(row.amount);existing.transactionCount+=Number(row.transactions);}
  else paymentMap.set(key,{methodName:row.method_name,type:row.type,amount:Number(row.amount),transactionCount:Number(row.transactions)});
 }
 return{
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
 };
}
