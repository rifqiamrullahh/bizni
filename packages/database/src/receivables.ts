import { assertLocalAuthorization } from "./authorization";
import type { SqliteMigrationAdapter } from "./migrations";

export interface LocalReceivableRow extends Record<string,unknown> {
 id:string;invoiceNumber:string;customerName:string;branchName:string;
 originalAmount:number;paidAmount:number;balance:number;status:"open"|"partial"|"paid";
 dueDate:string|null;createdAt:string;paymentCount:number;
}
export interface LocalReceivablePaymentRow {
 id:string;amount:number;reference:string|null;paidAt:string;methodName:string;createdByName:string;
}
export interface LocalReceivableDetail extends LocalReceivableRow {
 customerWhatsapp:string|null;payments:LocalReceivablePaymentRow[];
}
export interface LocalReceivablePaymentMethod extends Record<string,unknown> {id:string;name:string;type:string}

export async function listLocalReceivables(
 database:SqliteMigrationAdapter,input:{userId:string;tenantId:string;branchId:string;search?:string;status?:"open"|"partial"|"paid"|"all"},
):Promise<LocalReceivableRow[]>{
 await assertLocalAuthorization(database,{userId:input.userId,tenantId:input.tenantId,permission:"receivables.view",branchId:input.branchId});
 const search=(input.search??"").trim().slice(0,100),status=input.status??"all";
 return database.query<LocalReceivableRow>(
  `SELECT r.id,s.invoice_number AS invoiceNumber,c.name AS customerName,b.name AS branchName,
    r.original_amount AS originalAmount,r.paid_amount AS paidAmount,r.balance,
    r.status,r.due_date AS dueDate,r.created_at AS createdAt,
    (SELECT COUNT(*) FROM receivable_payments rp WHERE rp.tenant_id=r.tenant_id AND rp.receivable_id=r.id) AS paymentCount
   FROM active_receivables r JOIN sales s ON s.tenant_id=r.tenant_id AND s.id=r.sale_id
   JOIN customers c ON c.tenant_id=r.tenant_id AND c.id=r.customer_id
   JOIN branches b ON b.tenant_id=r.tenant_id AND b.id=r.branch_id
   WHERE r.tenant_id=? AND r.branch_id=? AND (?='all' OR r.status=?)
    AND (?='' OR s.invoice_number LIKE '%'||?||'%' OR c.name LIKE '%'||?||'%')
   ORDER BY CASE WHEN r.status='paid' THEN 1 ELSE 0 END,
    CASE WHEN r.due_date IS NULL THEN 1 ELSE 0 END,r.due_date,r.created_at DESC LIMIT 500;`,
  [input.tenantId,input.branchId,status,status,search,search,search]);
}

export async function getLocalReceivableDetail(
 database:SqliteMigrationAdapter,input:{userId:string;tenantId:string;branchId:string;receivableId:string},
):Promise<LocalReceivableDetail|null>{
 await assertLocalAuthorization(database,{userId:input.userId,tenantId:input.tenantId,permission:"receivables.view",branchId:input.branchId});
 const rows=await database.query<{id:string;invoice_number:string;customer_name:string;customer_whatsapp:string|null;branch_name:string;
  original_amount:number;paid_amount:number;balance:number;status:"open"|"partial"|"paid";due_date:string|null;created_at:string;payment_count:number}>(
  `SELECT r.id,s.invoice_number,c.name AS customer_name,c.whatsapp AS customer_whatsapp,b.name AS branch_name,
    r.original_amount,r.paid_amount,r.balance,r.status,r.due_date,r.created_at,
    (SELECT COUNT(*) FROM receivable_payments rp WHERE rp.tenant_id=r.tenant_id AND rp.receivable_id=r.id) AS payment_count
   FROM active_receivables r JOIN sales s ON s.tenant_id=r.tenant_id AND s.id=r.sale_id
   JOIN customers c ON c.tenant_id=r.tenant_id AND c.id=r.customer_id
   JOIN branches b ON b.tenant_id=r.tenant_id AND b.id=r.branch_id
   WHERE r.tenant_id=? AND r.branch_id=? AND r.id=? LIMIT 1;`,
  [input.tenantId,input.branchId,input.receivableId]);
 const row=rows[0];if(!row)return null;
 const payments=await database.query<{id:string;amount:number;reference:string|null;paid_at:string;method_name:string;created_by_name:string}>(
  `SELECT rp.id,rp.amount,rp.reference,rp.paid_at,pm.name AS method_name,p.full_name AS created_by_name
   FROM receivable_payments rp JOIN payment_methods pm ON pm.tenant_id=rp.tenant_id AND pm.id=rp.payment_method_id
   JOIN profiles p ON p.id=rp.created_by
   WHERE rp.tenant_id=? AND rp.receivable_id=? ORDER BY rp.paid_at DESC,rp.id DESC;`,
  [input.tenantId,input.receivableId]);
 return{id:row.id,invoiceNumber:row.invoice_number,customerName:row.customer_name,customerWhatsapp:row.customer_whatsapp,
  branchName:row.branch_name,originalAmount:Number(row.original_amount),paidAmount:Number(row.paid_amount),
  balance:Number(row.balance),status:row.status,dueDate:row.due_date,createdAt:row.created_at,
  paymentCount:Number(row.payment_count),payments:payments.map(payment=>({id:payment.id,amount:Number(payment.amount),
   reference:payment.reference,paidAt:payment.paid_at,methodName:payment.method_name,createdByName:payment.created_by_name}))};
}

export async function listLocalReceivablePaymentMethods(
 database:SqliteMigrationAdapter,input:{userId:string;tenantId:string;branchId:string},
):Promise<LocalReceivablePaymentMethod[]>{
 await assertLocalAuthorization(database,{userId:input.userId,tenantId:input.tenantId,permission:"receivables.manage",branchId:input.branchId});
 return database.query<LocalReceivablePaymentMethod>(
  "SELECT id,name,type FROM payment_methods WHERE tenant_id=? AND is_active=1 AND type<>'credit' ORDER BY sort_order,name;",
  [input.tenantId]);
}
