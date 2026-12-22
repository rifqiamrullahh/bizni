import { divRoundHalfUp, toSafeNumber } from "../../domain/src/money";
import type { SqliteMigrationAdapter } from "./migrations";

export interface LocalProfitReport {
  merchandiseSales:number; merchandiseReturns:number; merchandiseVoids:number; netMerchandise:number;
  salesCost:number; restoredReturnCost:number; restoredVoidCost:number; netCost:number;
  grossProfit:number|null; shippingIncome:number; netTax:number; operatingExpenses:number;
  operatingProfit:number|null; missingCostLines:number;
}
export interface LocalFundsReport {
  saleReceipts:number; receivableReceipts:number; manualCashIn:number; refundOut:number;
  voidRefundOut:number; supplierPayments:number; manualCashOut:number; expenses:number;
  totalIn:number; totalOut:number; netMovement:number;
}
type Scope={tenantId:string;branchId:string;start:string;end:string};
const asNumber=(n:bigint)=>toSafeNumber(n);
const roundCost=(cost:number,qty:number)=>divRoundHalfUp(BigInt(cost)*BigInt(qty),1000n);

/**
 * Operational P&L is event-based: sale on sale date, void on void date,
 * return on return date. Historical booked line costs are retained.
 * Taxes are removed from merchandise revenue. Return tax is allocated
 * across cumulative refunds so split returns cannot create rounding drift.
 * This is not a formal balance sheet or a tax filing calculation.
 * Caller runs under a branch-authorized read transaction.
 */
export async function getLocalProfitReport(db:SqliteMigrationAdapter,s:Scope):Promise<LocalProfitReport>{
 const args=[s.tenantId,s.branchId,s.start,s.end];
 const [sold,voided,returns,restocked,missing,expenses]=await Promise.all([
  db.query<{merchandise:number;cost:number;shipping:number;tax:number}>(
   `SELECT COALESCE(SUM(grand_total-shipping_fee-tax_amount),0) AS merchandise,
     COALESCE(SUM(total_cost),0) AS cost,COALESCE(SUM(shipping_fee),0) AS shipping,COALESCE(SUM(tax_amount),0) AS tax
     FROM sales WHERE tenant_id=? AND branch_id=? AND created_at>=? AND created_at<?`,args),
  db.query<{merchandise:number;cost:number;shipping:number;tax:number}>(
   `SELECT COALESCE(SUM(grand_total-shipping_fee-tax_amount),0) AS merchandise,
     COALESCE(SUM(total_cost),0) AS cost,COALESCE(SUM(shipping_fee),0) AS shipping,COALESCE(SUM(tax_amount),0) AS tax
     FROM sales WHERE tenant_id=? AND branch_id=? AND status='voided' AND voided_at>=? AND voided_at<?`,args),
  db.query<{refund:number;before_refund:number;tax:number;goods_total:number}>(
   `WITH touched AS (
     SELECT tenant_id,sale_id,SUM(refund_amount) AS refund FROM sale_returns
     WHERE tenant_id=? AND branch_id=? AND created_at>=? AND created_at<? GROUP BY tenant_id,sale_id
    ) SELECT t.refund,s.tax_amount AS tax,s.grand_total-s.shipping_fee AS goods_total,
      COALESCE((SELECT SUM(r.refund_amount) FROM sale_returns r WHERE r.tenant_id=t.tenant_id AND r.sale_id=t.sale_id AND r.created_at<?),0) AS before_refund
    FROM touched t JOIN sales s ON s.tenant_id=t.tenant_id AND s.id=t.sale_id`,[...args,s.start]),
  db.query<{qty:number;before_qty:number;unit_cost:number;quantity_milli:number}>(
   `WITH touched AS (
      SELECT i.tenant_id,i.sale_item_id,SUM(i.quantity_milli) AS qty FROM sale_return_items i
      JOIN sale_returns r ON r.tenant_id=i.tenant_id AND r.id=i.sale_return_id
      WHERE r.tenant_id=? AND r.branch_id=? AND r.restock=1 AND r.created_at>=? AND r.created_at<?
      GROUP BY i.tenant_id,i.sale_item_id
     ) SELECT t.qty,si.unit_cost,si.quantity_milli,
      COALESCE((SELECT SUM(i.quantity_milli) FROM sale_return_items i JOIN sale_returns r ON r.tenant_id=i.tenant_id AND r.id=i.sale_return_id
      WHERE i.tenant_id=t.tenant_id AND i.sale_item_id=t.sale_item_id AND r.restock=1 AND r.created_at<?),0) AS before_qty
     FROM touched t JOIN sale_items si ON si.tenant_id=t.tenant_id AND si.id=t.sale_item_id`,[...args,s.start]),
  db.query<{count:number}>(
   `SELECT COUNT(*) AS count FROM sale_items i JOIN sales s ON s.tenant_id=i.tenant_id AND s.id=i.sale_id
    WHERE s.tenant_id=? AND s.branch_id=? AND i.unit_cost=0 AND
    ((s.created_at>=? AND s.created_at<?) OR (s.status='voided' AND s.voided_at>=? AND s.voided_at<?)
     OR EXISTS(SELECT 1 FROM sale_return_items ri JOIN sale_returns r ON r.tenant_id=ri.tenant_id AND r.id=ri.sale_return_id
       WHERE ri.tenant_id=i.tenant_id AND ri.sale_item_id=i.id AND r.restock=1 AND r.created_at>=? AND r.created_at<?))`,
   [...args,s.start,s.end,s.start,s.end]),
  db.query<{amount:number}>(
   `SELECT COALESCE(SUM(m.amount),0) AS amount FROM cash_movements m
    JOIN cash_sessions c ON c.tenant_id=m.tenant_id AND c.id=m.cash_session_id
    WHERE c.tenant_id=? AND c.branch_id=? AND m.created_at>=? AND m.created_at<? AND m.type='expense'`,args),
 ]);
 const a=sold[0]!,v=voided[0]!;
 let refundNet=0n,returnTax=0n,returnCost=0n;
 for(const r of returns){
  const cap=BigInt(Math.max(0,r.goods_total));
  const portion=(refund:bigint)=>cap===0n?0n:BigInt(r.tax)*(refund>cap?cap:refund)/cap;
  const prior=BigInt(r.before_refund),current=BigInt(r.refund);
  const tax=portion(prior+current)-portion(prior);
  returnTax+=tax;refundNet+=current-tax;
 }
 for(const r of restocked){
  const before=Math.min(r.before_qty,r.quantity_milli),after=Math.min(before+r.qty,r.quantity_milli);
  returnCost+=roundCost(r.unit_cost,after)-roundCost(r.unit_cost,before);
 }
 const netMerchandise=BigInt(a.merchandise)-refundNet-BigInt(v.merchandise);
 const netCost=BigInt(a.cost)-returnCost-BigInt(v.cost);
 const shipping=BigInt(a.shipping)-BigInt(v.shipping);
 const operatingExpenses=BigInt(expenses[0]!.amount);
 const unknown=Number(missing[0]!.count);
 const gross=netMerchandise-netCost;
 return {merchandiseSales:a.merchandise,merchandiseReturns:asNumber(refundNet),merchandiseVoids:v.merchandise,
  netMerchandise:asNumber(netMerchandise),salesCost:a.cost,restoredReturnCost:asNumber(returnCost),restoredVoidCost:v.cost,netCost:asNumber(netCost),
  grossProfit:unknown?null:asNumber(gross),shippingIncome:asNumber(shipping),netTax:asNumber(BigInt(a.tax)-returnTax-BigInt(v.tax)),
  operatingExpenses:asNumber(operatingExpenses),operatingProfit:unknown?null:asNumber(gross+shipping-operatingExpenses),missingCostLines:unknown};
}

/** Cash/funds movement from recorded business events, not account balances.
 * Generated drawer mirror entries are removed by exact matching IDs so,
 * for example, a cash receivable collection is not counted a second time.
 * Original receipts remain in the original period even after a later void.
 */
export async function getLocalFundsReport(db:SqliteMigrationAdapter,s:Scope):Promise<LocalFundsReport>{
 const args=[s.tenantId,s.branchId,s.start,s.end];
 const rows=await db.query<{kind:string;amount:number}>(
  `WITH amounts AS (
    SELECT 'saleReceipts' AS kind,COALESCE(SUM(p.amount),0) AS amount FROM sale_payments p JOIN sales s ON s.tenant_id=p.tenant_id AND s.id=p.sale_id
      WHERE s.tenant_id=? AND s.branch_id=? AND p.created_at>=? AND p.created_at<? AND p.type<>'credit'
    UNION ALL SELECT 'receivableReceipts',COALESCE(SUM(p.amount),0) FROM receivable_payments p JOIN receivables r ON r.tenant_id=p.tenant_id AND r.id=p.receivable_id
      WHERE r.tenant_id=? AND r.branch_id=? AND p.paid_at>=? AND p.paid_at<?
    UNION ALL SELECT 'refundOut',COALESCE(SUM(refund_amount),0) FROM sale_returns
      WHERE tenant_id=? AND branch_id=? AND created_at>=? AND created_at<?
    UNION ALL SELECT 'voidRefundOut',COALESCE(SUM(p.amount),0) FROM sale_payments p JOIN sales s ON s.tenant_id=p.tenant_id AND s.id=p.sale_id
      WHERE s.tenant_id=? AND s.branch_id=? AND s.status='voided' AND s.voided_at>=? AND s.voided_at<? AND p.type<>'credit'
    UNION ALL SELECT 'supplierPayments',COALESCE(SUM(p.amount),0) FROM purchase_payments p JOIN purchases o ON o.tenant_id=p.tenant_id AND o.id=p.purchase_id
      WHERE o.tenant_id=? AND o.branch_id=? AND p.paid_at>=? AND p.paid_at<?
    UNION ALL SELECT CASE m.type WHEN 'cash_in' THEN 'manualCashIn' WHEN 'cash_out' THEN 'manualCashOut' ELSE 'expenses' END,SUM(m.amount)
      FROM cash_movements m JOIN cash_sessions c ON c.tenant_id=m.tenant_id AND c.id=m.cash_session_id
      WHERE c.tenant_id=? AND c.branch_id=? AND m.created_at>=? AND m.created_at<?
      AND NOT EXISTS(SELECT 1 FROM receivable_payments p WHERE p.tenant_id=m.tenant_id AND m.id LIKE 'receivable-cash-%' AND p.id=substr(m.id,17))
      AND NOT EXISTS(SELECT 1 FROM sale_returns r WHERE r.tenant_id=m.tenant_id AND m.id LIKE 'sale-return-refund-%' AND r.id=substr(m.id,20))
      AND NOT EXISTS(SELECT 1 FROM sales s WHERE s.tenant_id=m.tenant_id AND m.id LIKE 'sale-void-refund-%' AND s.id=substr(m.id,18))
      AND NOT EXISTS(SELECT 1 FROM purchase_payments p WHERE p.tenant_id=m.tenant_id AND m.id LIKE 'supplier-cash-%' AND p.id=substr(m.id,15))
      GROUP BY m.type
   ) SELECT kind,amount FROM amounts`,[...args,...args,...args,...args,...args,...args]);
 const lookup=new Map(rows.map(row=>[row.kind,BigInt(row.amount)]));
 const read=(key:string)=>lookup.get(key)??0n;
 const totalIn=read("saleReceipts")+read("receivableReceipts")+read("manualCashIn");
 const totalOut=read("refundOut")+read("voidRefundOut")+read("supplierPayments")+read("manualCashOut")+read("expenses");
 return {saleReceipts:asNumber(read("saleReceipts")),receivableReceipts:asNumber(read("receivableReceipts")),manualCashIn:asNumber(read("manualCashIn")),
  refundOut:asNumber(read("refundOut")),voidRefundOut:asNumber(read("voidRefundOut")),supplierPayments:asNumber(read("supplierPayments")),
  manualCashOut:asNumber(read("manualCashOut")),expenses:asNumber(read("expenses")),totalIn:asNumber(totalIn),totalOut:asNumber(totalOut),netMovement:asNumber(totalIn-totalOut)};
}
