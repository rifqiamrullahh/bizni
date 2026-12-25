import type { LocalFundsReport, LocalProfitReport } from "./finance-report";
import { divRoundHalfUp, toSafeNumber } from "../../domain/src/money";

import type { SqliteMigrationAdapter } from "./migrations";

export async function receiptsInPeriod(db:SqliteMigrationAdapter,tenant:string,branch:string,start:string,end:string){
 const lines=await db.query<{line_total:number;quantity_milli:number;previous:number;received:number}>(`
  SELECT i.line_total,i.quantity_milli,
   SUM(CASE WHEN r.received_at<? THEN l.quantity_milli ELSE 0 END) AS previous,
   SUM(l.quantity_milli) AS received
  FROM purchase_receipts r JOIN purchase_receipt_items l ON l.tenant_id=r.tenant_id AND l.receipt_id=r.id
  JOIN purchases p ON p.tenant_id=r.tenant_id AND p.id=r.purchase_id
  JOIN purchase_items i ON i.tenant_id=l.tenant_id AND i.id=l.purchase_item_id
  WHERE r.tenant_id=? AND p.branch_id=? AND r.received_at<?
  GROUP BY i.id HAVING MAX(r.received_at)>=?`,[start,tenant,branch,end,start]);
 return toSafeNumber(lines.reduce((total,row)=>{
   const share=(q:number)=>divRoundHalfUp(BigInt(row.line_total)*BigInt(q),BigInt(row.quantity_milli));
   return total+share(row.received)-share(row.previous);
 },0n));
}

// Derived per period, so opening balances are never implied. Each source is posted once.
export function periodJournal(p:LocalProfitReport,f:LocalFundsReport,received:number,returned:number) {
 const rows:{event:string;account:string;debit:number;credit:number}[]=[];
 function post(event:string,account:string,amount:bigint){
  if(amount!==0n)rows.push({event,account,debit:amount>0n?toSafeNumber(amount):0,credit:amount<0n?toSafeNumber(-amount):0});
 }
 function pair(event:string,debit:string,credit:string,amount:number){
  post(event,debit,BigInt(amount));post(event,credit,-BigInt(amount));
 }
 const funds="Kas dan pembayaran nontunai",ar="Piutang pelanggan";
 const cash=BigInt(f.saleReceipts)-BigInt(f.refundOut)-BigInt(f.voidRefundOut);
 const sales="Penjualan setelah retur dan pembatalan";
 post(sales,funds,cash);
 post(sales,ar,BigInt(p.netMerchandise)+BigInt(p.shippingIncome)+BigInt(p.netTax)-cash);
 post(sales,"Pendapatan barang",-BigInt(p.netMerchandise));
 post(sales,"Pendapatan pengiriman",-BigInt(p.shippingIncome));
 post(sales,"Pajak penjualan terutang",-BigInt(p.netTax));
 pair("Harga pokok bersih","Harga pokok penjualan","Persediaan barang",p.netCost);
 pair("Pelunasan piutang",funds,ar,f.receivableReceipts);
 const supplier="Utang dan uang muka supplier";
 pair("Barang diterima","Persediaan barang",supplier,received);
 pair("Retur pembelian",supplier,"Persediaan barang",returned);
 pair("Pembayaran supplier",supplier,funds,f.supplierPayments);
 pair("Pengeluaran","Beban operasional",funds,f.expenses);
 pair("Kas masuk manual",funds,"Kas masuk belum diklasifikasi",f.manualCashIn);
 pair("Kas keluar manual","Kas keluar belum diklasifikasi",funds,f.manualCashOut);
 const sum=(k:"debit"|"credit")=>toSafeNumber(rows.reduce((n,r)=>n+BigInt(r[k]),0n));
 const debit=sum("debit"),credit=sum("credit");
 if(debit!==credit)throw Error("Jurnal tidak seimbang.");
 return {rows,debit,credit};
}
