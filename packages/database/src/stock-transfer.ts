import { createHash, randomUUID } from "node:crypto";
import type { SqliteMigrationAdapter } from "./migrations";
import { assertLocalAuthorization } from "./authorization";

export interface LocalWarehouse {
  id: string;
  code: string;
  name: string;
  isDefault: boolean;
  status: "active" | "inactive";
}
export interface LocalWarehouseInventoryRow {
  variantId:string; productName:string; variantName:string; sku:string; unitName:string|null;
  quantityMilli:number; trackStock:boolean;
}
export interface LocalStockTransferItem {
  id: string;
  variantId: string;
  productName: string;
  variantName: string;
  sku: string;
  unitName: string | null;
  quantityMilli: number;
  receivedQuantityMilli: number;
}
export interface LocalStockTransfer {
  id: string;
  status: "draft" | "in_transit" | "completed" | "cancelled";
  sourceWarehouseId: string;
  sourceWarehouseName: string;
  destinationWarehouseId: string;
  destinationWarehouseName: string;
  note: string | null;
  createdAt: string;
  dispatchedAt: string | null;
  completedAt: string | null;
  items: LocalStockTransferItem[];
}
export interface LocalStockTransferSummary {
  id: string;
  status: LocalStockTransfer["status"];
  sourceWarehouseName: string;
  destinationWarehouseName: string;
  createdAt: string;
  itemCount: number;
  receivedItems: number;
}

function validateQuantity(value: number): void {
  if (!Number.isSafeInteger(value) || value <= 0 || value > 1_000_000_000) {
    throw new Error("Kuantitas transfer harus bilangan bulat milli-unit yang lebih dari nol.");
  }
}

export async function listLocalWarehouses(
  database: SqliteMigrationAdapter,
  input: { userId: string; tenantId: string; branchId: string },
): Promise<LocalWarehouse[]> {
  await assertLocalAuthorization(database, {
    userId: input.userId, tenantId: input.tenantId, permission: "inventory.view", branchId: input.branchId,
  });
  const rows = await database.query<{id:string;code:string;name:string;is_default:number;status:"active"|"inactive"}>(
    "SELECT id, code, name, is_default, status FROM warehouses WHERE tenant_id = ? AND branch_id = ? ORDER BY is_default DESC, name COLLATE NOCASE;",
    [input.tenantId, input.branchId],
  );
  return rows.map(row => ({id:row.id,code:row.code,name:row.name,isDefault:row.is_default===1,status:row.status}));
}

export async function createLocalWarehouse(
  database: SqliteMigrationAdapter,
  input: { userId:string; tenantId:string; branchId:string; code:string; name:string },
): Promise<{id:string;created:true}> {
  const code=input.code.trim().toUpperCase();
  const name=input.name.trim();
  if (!/^[A-Z0-9_-]{1,16}$/.test(code)) throw new Error("Kode gudang harus 1–16 karakter: huruf, angka, garis bawah, atau tanda hubung.");
  if (name.length<2 || name.length>100) throw new Error("Nama gudang harus 2–100 karakter.");
  return database.transaction(async()=>{
    await assertLocalAuthorization(database,{userId:input.userId,tenantId:input.tenantId,permission:"inventory.manage",branchId:input.branchId});
    const id=randomUUID(), now=new Date().toISOString();
    await database.query(
      "INSERT INTO warehouses (id,tenant_id,branch_id,code,name,is_default,status,created_at,updated_at) VALUES (?,?,?,?,?,0,'active',?,?) RETURNING id;",
      [id,input.tenantId,input.branchId,code,name,now,now],
    );
    return {id,created:true as const};
  });
}

async function loadTransfer(database:SqliteMigrationAdapter,tenantId:string,transferId:string):Promise<LocalStockTransfer|null>{
  const heads=await database.query<{
    id:string;status:LocalStockTransfer["status"];source_warehouse_id:string;source_name:string;
    destination_warehouse_id:string;destination_name:string;note:string|null;created_at:string;
    dispatched_at:string|null;completed_at:string|null;
  }>(
    `SELECT t.id,t.status,t.source_warehouse_id,s.name AS source_name,
      t.destination_warehouse_id,d.name AS destination_name,t.note,t.created_at,t.dispatched_at,t.completed_at
     FROM stock_transfers t
     JOIN warehouses s ON s.tenant_id=t.tenant_id AND s.id=t.source_warehouse_id
     JOIN warehouses d ON d.tenant_id=t.tenant_id AND d.id=t.destination_warehouse_id
     WHERE t.tenant_id=? AND t.id=? LIMIT 1;`,
    [tenantId,transferId],
  );
  const head=heads[0]; if(!head)return null;
  const items=await database.query<{
    id:string;variant_id:string;product_name:string;variant_name:string;sku:string;unit_name:string|null;
    quantity_milli:number;received_quantity_milli:number;
  }>(
    `SELECT i.id,i.variant_id,p.name AS product_name,v.name AS variant_name,v.sku,u.name AS unit_name,
      i.quantity_milli,i.received_quantity_milli
     FROM stock_transfer_items i
     JOIN product_variants v ON v.tenant_id=i.tenant_id AND v.id=i.variant_id
     JOIN products p ON p.tenant_id=v.tenant_id AND p.id=v.product_id
     LEFT JOIN units u ON u.tenant_id=p.tenant_id AND u.id=p.unit_id
     WHERE i.tenant_id=? AND i.transfer_id=? ORDER BY p.name COLLATE NOCASE,v.sku;`,
    [tenantId,transferId],
  );
  return {
    id:head.id,status:head.status,sourceWarehouseId:head.source_warehouse_id,sourceWarehouseName:head.source_name,
    destinationWarehouseId:head.destination_warehouse_id,destinationWarehouseName:head.destination_name,
    note:head.note,createdAt:head.created_at,dispatchedAt:head.dispatched_at,completedAt:head.completed_at,
    items:items.map(i=>({id:i.id,variantId:i.variant_id,productName:i.product_name,variantName:i.variant_name,
      sku:i.sku,unitName:i.unit_name,quantityMilli:Number(i.quantity_milli),receivedQuantityMilli:Number(i.received_quantity_milli)})),
  };
}

export async function listLocalWarehouseInventory(
  database:SqliteMigrationAdapter,
  input:{userId:string;tenantId:string;branchId:string;warehouseId:string;search?:string},
):Promise<LocalWarehouseInventoryRow[]>{
  await assertLocalAuthorization(database,{userId:input.userId,tenantId:input.tenantId,permission:"inventory.view",branchId:input.branchId});
  const warehouse=await database.query<{id:string}>(
    "SELECT id FROM warehouses WHERE tenant_id=? AND branch_id=? AND id=? AND status='active' LIMIT 1;",
    [input.tenantId,input.branchId,input.warehouseId]);
  if(!warehouse[0])throw new Error("Gudang tidak ditemukan atau tidak aktif.");
  const term=(input.search??"").trim().slice(0,100);
  const rows=await database.query<{variant_id:string;product_name:string;variant_name:string;sku:string;unit_name:string|null;quantity_milli:number|null;track_stock:number}>(
    `SELECT v.id AS variant_id,p.name AS product_name,v.name AS variant_name,v.sku,u.name AS unit_name,
      b.quantity_milli,p.track_stock
     FROM product_variants v JOIN products p ON p.tenant_id=v.tenant_id AND p.id=v.product_id
     LEFT JOIN units u ON u.tenant_id=p.tenant_id AND u.id=p.unit_id
     LEFT JOIN stock_balances b ON b.tenant_id=v.tenant_id AND b.warehouse_id=? AND b.variant_id=v.id
     WHERE v.tenant_id=? AND v.status='active' AND v.deleted_at IS NULL
       AND p.status='active' AND p.deleted_at IS NULL AND p.track_stock=1
       AND (?='' OR p.name LIKE '%'||?||'%' OR v.sku LIKE '%'||?||'%')
     ORDER BY p.name COLLATE NOCASE,v.is_default DESC,v.sku LIMIT 2000;`,
    [input.warehouseId,input.tenantId,term,term,term]);
  return rows.map(r=>({variantId:r.variant_id,productName:r.product_name,variantName:r.variant_name,sku:r.sku,
    unitName:r.unit_name,quantityMilli:Number(r.quantity_milli??0),trackStock:r.track_stock===1}));
}

export async function createLocalStockTransfer(
  database:SqliteMigrationAdapter,
  input:{userId:string;tenantId:string;branchId:string;clientTxId:string;sourceWarehouseId:string;destinationWarehouseId:string;note?:string|null;items:Array<{variantId:string;quantityMilli:number}>},
):Promise<LocalStockTransfer>{
  if(!input.clientTxId||input.clientTxId.length>64)throw new Error("ID transaksi pembuatan transfer tidak valid.");
  if(input.sourceWarehouseId===input.destinationWarehouseId)throw new Error("Gudang asal dan tujuan harus berbeda.");
  if(!Array.isArray(input.items)||input.items.length<1||input.items.length>5000)throw new Error("Transfer harus memiliki 1–5.000 item.");
  const seen=new Set<string>();
  for(const item of input.items){
    if(!item.variantId||item.variantId.length>64||seen.has(item.variantId))throw new Error("Varian transfer kosong atau duplikat.");
    seen.add(item.variantId);validateQuantity(item.quantityMilli);
  }
  const note=(input.note??"").trim();if(note.length>500)throw new Error("Catatan transfer maksimal 500 karakter.");
  const normalizedItems=input.items.map(item=>({variantId:item.variantId,quantityMilli:item.quantityMilli})).sort((a,b)=>a.variantId.localeCompare(b.variantId));
  const requestHash=createHash("sha256").update(JSON.stringify({sourceWarehouseId:input.sourceWarehouseId,destinationWarehouseId:input.destinationWarehouseId,note,items:normalizedItems})).digest("hex");
  return database.transaction(async()=>{
    await assertLocalAuthorization(database,{userId:input.userId,tenantId:input.tenantId,permission:"inventory.manage",branchId:input.branchId});
    const duplicates=await database.query<{id:string;request_hash:string;branch_id:string}>(
      "SELECT id,request_hash,branch_id FROM stock_transfers WHERE tenant_id=? AND client_tx_id=? LIMIT 1;",
      [input.tenantId,input.clientTxId]);
    if(duplicates[0]){
      if(duplicates[0].branch_id!==input.branchId)throw new Error("ID transaksi transfer sudah digunakan pada cabang lain.");
      if(duplicates[0].request_hash!==requestHash)throw new Error("ID transaksi pembuatan transfer sudah digunakan untuk data yang berbeda.");
      const existing=await loadTransfer(database,input.tenantId,duplicates[0].id);
      if(!existing)throw new Error("Transfer duplikat tidak dapat dimuat.");
      return existing;
    }
    const warehouses=await database.query<{id:string}>(
      "SELECT id FROM warehouses WHERE tenant_id=? AND branch_id=? AND status='active' AND id IN (?,?) ORDER BY id;",
      [input.tenantId,input.branchId,input.sourceWarehouseId,input.destinationWarehouseId],
    );
    if(warehouses.length!==2)throw new Error("Gudang asal atau tujuan tidak ditemukan, tidak aktif, atau bukan milik cabang ini.");
    const id=randomUUID(),now=new Date().toISOString();
    await database.query(
      "INSERT INTO stock_transfers (id,tenant_id,branch_id,source_warehouse_id,destination_warehouse_id,status,note,client_tx_id,request_hash,created_by,created_at) VALUES (?,?,?,?,?,'draft',?,?,?,?,?) RETURNING id;",
      [id,input.tenantId,input.branchId,input.sourceWarehouseId,input.destinationWarehouseId,note||null,input.clientTxId,requestHash,input.userId,now],
    );
    for(const item of input.items){
      const variants=await database.query<{id:string}>(
        `SELECT v.id FROM product_variants v JOIN products p ON p.tenant_id=v.tenant_id AND p.id=v.product_id
         WHERE v.tenant_id=? AND v.id=? AND v.status='active' AND v.deleted_at IS NULL
           AND p.status='active' AND p.deleted_at IS NULL AND p.track_stock=1 LIMIT 1;`,
        [input.tenantId,item.variantId],
      );
      if(!variants[0])throw new Error("Barang transfer tidak ditemukan, tidak aktif, atau tidak melacak stok.");
      await database.query(
        "INSERT INTO stock_transfer_items (id,tenant_id,transfer_id,variant_id,quantity_milli,created_at) VALUES (?,?,?,?,?,?) RETURNING id;",
        [randomUUID(),input.tenantId,id,item.variantId,item.quantityMilli,now],
      );
    }
    const result=await loadTransfer(database,input.tenantId,id);
    if(!result)throw new Error("Transfer gagal dibuat.");
    return result;
  });
}

export async function getLocalStockTransfer(
  database:SqliteMigrationAdapter,input:{userId:string;tenantId:string;branchId:string;transferId:string},
):Promise<LocalStockTransfer|null>{
  await assertLocalAuthorization(database,{userId:input.userId,tenantId:input.tenantId,permission:"inventory.view",branchId:input.branchId});
  const rows=await database.query<{id:string}>("SELECT id FROM stock_transfers WHERE tenant_id=? AND branch_id=? AND id=? LIMIT 1;",[input.tenantId,input.branchId,input.transferId]);
  return rows[0]?loadTransfer(database,input.tenantId,input.transferId):null;
}

export async function listLocalStockTransfers(
  database:SqliteMigrationAdapter,input:{userId:string;tenantId:string;branchId:string;limit?:number},
):Promise<LocalStockTransferSummary[]>{
  await assertLocalAuthorization(database,{userId:input.userId,tenantId:input.tenantId,permission:"inventory.view",branchId:input.branchId});
  const limit=input.limit??50;if(!Number.isSafeInteger(limit)||limit<1||limit>200)throw new Error("Batas riwayat transfer tidak valid.");
  const rows=await database.query<{
    id:string;status:LocalStockTransferSummary["status"];source_name:string;destination_name:string;
    created_at:string;item_count:number;received_items:number;
  }>(
    `SELECT t.id,t.status,s.name AS source_name,d.name AS destination_name,t.created_at,
      COUNT(i.id) AS item_count,SUM(CASE WHEN i.received_quantity_milli=i.quantity_milli THEN 1 ELSE 0 END) AS received_items
     FROM stock_transfers t
     JOIN warehouses s ON s.tenant_id=t.tenant_id AND s.id=t.source_warehouse_id
     JOIN warehouses d ON d.tenant_id=t.tenant_id AND d.id=t.destination_warehouse_id
     LEFT JOIN stock_transfer_items i ON i.tenant_id=t.tenant_id AND i.transfer_id=t.id
     WHERE t.tenant_id=? AND t.branch_id=? GROUP BY t.id
     ORDER BY t.created_at DESC LIMIT ?;`,
    [input.tenantId,input.branchId,limit],
  );
  return rows.map(r=>({id:r.id,status:r.status,sourceWarehouseName:r.source_name,destinationWarehouseName:r.destination_name,
    createdAt:r.created_at,itemCount:Number(r.item_count),receivedItems:Number(r.received_items)}));
}

export async function dispatchLocalStockTransfer(
  database:SqliteMigrationAdapter,input:{userId:string;tenantId:string;branchId:string;transferId:string},
):Promise<{dispatched:true;movements:number;duplicate:boolean}>{
  return database.transaction(async()=>{
    await assertLocalAuthorization(database,{userId:input.userId,tenantId:input.tenantId,permission:"inventory.manage",branchId:input.branchId});
    const heads=await database.query<{status:string;source_warehouse_id:string;source_status:string|null;source_branch_id:string|null;destination_status:string|null;destination_branch_id:string|null}>(
      `SELECT t.status,t.source_warehouse_id,s.status AS source_status,s.branch_id AS source_branch_id,
        d.status AS destination_status,d.branch_id AS destination_branch_id
       FROM stock_transfers t
       LEFT JOIN warehouses s ON s.tenant_id=t.tenant_id AND s.id=t.source_warehouse_id
       LEFT JOIN warehouses d ON d.tenant_id=t.tenant_id AND d.id=t.destination_warehouse_id
       WHERE t.tenant_id=? AND t.branch_id=? AND t.id=? LIMIT 1;`,
      [input.tenantId,input.branchId,input.transferId]);
    const head=heads[0];if(!head)throw new Error("Transfer tidak ditemukan.");
    if(head.status==="in_transit"||head.status==="completed")return {dispatched:true as const,movements:0,duplicate:true};
    if(head.status!=="draft")throw new Error("Transfer yang dibatalkan tidak dapat dikirim.");
    if(head.source_status!=="active"||head.destination_status!=="active"||
       head.source_branch_id!==input.branchId||head.destination_branch_id!==input.branchId) {
      throw new Error("Gudang asal atau tujuan sudah tidak aktif atau bukan milik cabang transfer.");
    }
    const items=await database.query<{id:string;variant_id:string;quantity_milli:number;available:number}>(
      `SELECT i.id,i.variant_id,i.quantity_milli,COALESCE(b.quantity_milli,0) AS available
       FROM stock_transfer_items i LEFT JOIN stock_balances b ON b.tenant_id=i.tenant_id
         AND b.warehouse_id=? AND b.variant_id=i.variant_id
       WHERE i.tenant_id=? AND i.transfer_id=? ORDER BY i.id;`,
      [head.source_warehouse_id,input.tenantId,input.transferId]);
    if(!items.length)throw new Error("Transfer tidak memiliki item.");
    const shortage=items.find(i=>Number(i.available)<Number(i.quantity_milli));
    if(shortage)throw new Error("Stok gudang asal tidak cukup untuk mengirim seluruh transfer. Periksa stok barang dan coba lagi.");
    const now=new Date().toISOString();
    for(const item of items)await database.query(
      `INSERT INTO stock_movements (id,tenant_id,branch_id,warehouse_id,variant_id,movement_type,quantity_milli,reference_type,reference_id,note,created_by,created_at)
       VALUES (?,?,?,?,?,'transfer_out',?,'stock_transfer',?,'Pengiriman transfer antar-gudang',?,?) RETURNING id;`,
      [randomUUID(),input.tenantId,input.branchId,head.source_warehouse_id,item.variant_id,-Number(item.quantity_milli),input.transferId,input.userId,now]);
    await database.query("UPDATE stock_transfers SET status='in_transit',dispatched_at=? WHERE tenant_id=? AND id=? AND status='draft' RETURNING id;",[now,input.tenantId,input.transferId]);
    return {dispatched:true as const,movements:items.length,duplicate:false};
  });
}

export async function receiveLocalStockTransfer(
  database:SqliteMigrationAdapter,
  input:{userId:string;tenantId:string;branchId:string;transferId:string;clientTxId:string;items:Array<{transferItemId:string;quantityMilli:number}>},
):Promise<{received:true;completed:boolean;movements:number;duplicate:boolean}>{
  if(!input.clientTxId||input.clientTxId.length>64)throw new Error("ID transaksi penerimaan tidak valid.");
  if(!Array.isArray(input.items)||input.items.length<1||input.items.length>5000)throw new Error("Penerimaan harus memiliki 1–5.000 item.");
  const seen=new Set<string>();
  const normalized=input.items.map(i=>({transferItemId:i.transferItemId,quantityMilli:i.quantityMilli})).sort((a,b)=>a.transferItemId.localeCompare(b.transferItemId));
  for(const item of normalized){
    if(!item.transferItemId||item.transferItemId.length>64||seen.has(item.transferItemId))throw new Error("Item penerimaan kosong atau duplikat.");
    seen.add(item.transferItemId);validateQuantity(item.quantityMilli);
  }
  const requestHash=createHash("sha256").update(JSON.stringify(normalized)).digest("hex");
  return database.transaction(async()=>{
    await assertLocalAuthorization(database,{userId:input.userId,tenantId:input.tenantId,permission:"inventory.manage",branchId:input.branchId});
    const duplicates=await database.query<{id:string;request_hash:string;transfer_id:string;status:string;branch_id:string}>(
      "SELECT r.id,r.request_hash,r.transfer_id,t.status,t.branch_id FROM stock_transfer_receipts r JOIN stock_transfers t ON t.tenant_id=r.tenant_id AND t.id=r.transfer_id WHERE r.tenant_id=? AND r.client_tx_id=? LIMIT 1;",
      [input.tenantId,input.clientTxId]);
    if(duplicates[0]){
      if(duplicates[0].branch_id!==input.branchId)throw new Error("ID transaksi penerimaan sudah digunakan pada cabang lain.");
      if(duplicates[0].request_hash!==requestHash||duplicates[0].transfer_id!==input.transferId)throw new Error("ID transaksi penerimaan sudah digunakan untuk data yang berbeda.");
      return {received:true as const,completed:duplicates[0].status==="completed",movements:0,duplicate:true};
    }
    const heads=await database.query<{status:string;destination_warehouse_id:string;destination_status:string|null;destination_branch_id:string|null}>(
      `SELECT t.status,t.destination_warehouse_id,w.status AS destination_status,w.branch_id AS destination_branch_id
       FROM stock_transfers t
       LEFT JOIN warehouses w ON w.tenant_id=t.tenant_id AND w.id=t.destination_warehouse_id
       WHERE t.tenant_id=? AND t.branch_id=? AND t.id=? LIMIT 1;`,
      [input.tenantId,input.branchId,input.transferId]);
    const head=heads[0];if(!head)throw new Error("Transfer tidak ditemukan.");
    if(head.status!=="in_transit")throw new Error("Transfer belum dikirim atau sudah selesai.");
    if(head.destination_status!=="active"||head.destination_branch_id!==input.branchId) {
      throw new Error("Gudang tujuan sudah tidak aktif atau bukan milik cabang transfer.");
    }
    const now=new Date().toISOString(),receiptId=randomUUID();
    await database.query(
      "INSERT INTO stock_transfer_receipts (id,tenant_id,transfer_id,client_tx_id,request_hash,received_by,received_at) VALUES (?,?,?,?,?,?,?) RETURNING id;",
      [receiptId,input.tenantId,input.transferId,input.clientTxId,requestHash,input.userId,now]);
    for(const item of normalized){
      const rows=await database.query<{variant_id:string;quantity_milli:number;received_quantity_milli:number}>(
        "SELECT variant_id,quantity_milli,received_quantity_milli FROM stock_transfer_items WHERE tenant_id=? AND transfer_id=? AND id=? LIMIT 1;",
        [input.tenantId,input.transferId,item.transferItemId]);
      const line=rows[0];if(!line)throw new Error("Barang penerimaan tidak termasuk dalam transfer ini.");
      const outstanding=Number(line.quantity_milli)-Number(line.received_quantity_milli);
      if(item.quantityMilli>outstanding)throw new Error("Jumlah penerimaan melebihi sisa barang yang sedang dikirim.");
      await database.query(
        "INSERT INTO stock_transfer_receipt_items (id,tenant_id,receipt_id,transfer_item_id,quantity_milli) VALUES (?,?,?,?,?) RETURNING id;",
        [randomUUID(),input.tenantId,receiptId,item.transferItemId,item.quantityMilli]);
      await database.query(
        `UPDATE stock_transfer_items SET received_quantity_milli=received_quantity_milli+?
         WHERE tenant_id=? AND transfer_id=? AND id=? AND received_quantity_milli+?<=quantity_milli RETURNING id;`,
        [item.quantityMilli,input.tenantId,input.transferId,item.transferItemId,item.quantityMilli]);
      await database.query(
        `INSERT INTO stock_movements (id,tenant_id,branch_id,warehouse_id,variant_id,movement_type,quantity_milli,reference_type,reference_id,note,created_by,created_at)
         VALUES (?,?,?,?,?,'transfer_in',?,'stock_transfer_receipt',?,'Penerimaan transfer antar-gudang',?,?) RETURNING id;`,
        [randomUUID(),input.tenantId,input.branchId,head.destination_warehouse_id,line.variant_id,item.quantityMilli,receiptId,input.userId,now]);
    }
    const remaining=await database.query<{count:number}>(
      "SELECT COUNT(*) AS count FROM stock_transfer_items WHERE tenant_id=? AND transfer_id=? AND received_quantity_milli<quantity_milli;",
      [input.tenantId,input.transferId]);
    const completed=Number(remaining[0]?.count??0)===0;
    if(completed)await database.query(
      "UPDATE stock_transfers SET status='completed',completed_at=? WHERE tenant_id=? AND id=? AND status='in_transit' RETURNING id;",
      [now,input.tenantId,input.transferId]);
    return {received:true as const,completed,movements:normalized.length,duplicate:false};
  });
}

export async function cancelLocalStockTransfer(
  database:SqliteMigrationAdapter,input:{userId:string;tenantId:string;branchId:string;transferId:string},
):Promise<{cancelled:true;duplicate:boolean}>{
  return database.transaction(async()=>{
    await assertLocalAuthorization(database,{userId:input.userId,tenantId:input.tenantId,permission:"inventory.manage",branchId:input.branchId});
    const rows=await database.query<{status:string}>(
      "SELECT status FROM stock_transfers WHERE tenant_id=? AND branch_id=? AND id=? LIMIT 1;",
      [input.tenantId,input.branchId,input.transferId]);
    if(!rows[0])throw new Error("Transfer tidak ditemukan.");
    if(rows[0].status==="cancelled")return {cancelled:true as const,duplicate:true};
    if(rows[0].status!=="draft")throw new Error("Transfer yang sudah dikirim tidak dapat dibatalkan. Selesaikan penerimaan terlebih dahulu.");
    await database.query("UPDATE stock_transfers SET status='cancelled' WHERE tenant_id=? AND branch_id=? AND id=? AND status='draft' RETURNING id;",[input.tenantId,input.branchId,input.transferId]);
    return {cancelled:true as const,duplicate:false};
  });
}
