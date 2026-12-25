import { createServer, request, type Server } from "node:https";
import { randomBytes, timingSafeEqual, X509Certificate } from "node:crypto";
import { networkInterfaces } from "node:os";
import { isIPv4 } from "node:net";
import { generate } from "selfsigned";
import { getLocalPosCatalog } from "./pos";
import { saveLocalSuspendedCart } from "./suspended-carts";
import type { SqliteMigrationAdapter } from "./migrations";
import { assertLocalAuthorization } from "./authorization";

type Scope={userId:string;tenantId:string;branchId:string;branchName:string};
export type Pair={version:1;host:string;port:number;cert:string;token:string;expires:number};
export type Order={id:string;label:string;lines:{variantId:string;quantityMilli:number}[]};
export type Product={id:string;name:string;sku:string;price:number;stock:number|null};
export type LanAction={action:"status"|"stop"|"export"|"import"|"forget"}|{action:"start";host:string}|{action:"search";search:string}|{action:"track";id:string}|{action:"send";order:Order};
export type LanResult={addresses?:string[];host?:string;expires?:number;client?:boolean;branch?:string;products?:Product[];saved?:string;state?:string};
function local(ip:string) {
 return isIPv4(ip)&&/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|127\.0\.0\.1$)/.test(ip);
}
export function addresses(){
 return [...new Set(Object.values(networkInterfaces()).flatMap(rows=>(rows??[]).filter(r=>!r.internal&&local(r.address)).map(r=>r.address)))];
}
export function parsePair(p:Pair):Pair {
 if(!p||p.version!==1||typeof p.host!=="string"||!local(p.host)||!Number.isInteger(p.port)||p.port<1024||p.port>65535||
 typeof p.token!=="string"||!/^([a-f0-9]{64})$/.test(p.token)||typeof p.cert!=="string"||p.cert.length>8192||
 !Number.isSafeInteger(p.expires)||p.expires<=Date.now()||!new X509Certificate(p.cert).checkIP(p.host))throw Error("File koneksi tidak valid atau kedaluwarsa.");
 return p;
}
export async function lanCall(pair:Pair,body:unknown):Promise<LanResult>{
 const p=parsePair(pair);
 return new Promise((ok,fail)=>{
  const req=request({host:p.host,port:p.port,path:"/v1",method:"POST",ca:p.cert,agent:false,minVersion:"TLSv1.2",
   headers:{authorization:"Bearer "+p.token,"content-type":"application/json"}},res=>{
   let data="";res.setEncoding("utf8");
   res.on("error",fail);res.on("data",part=>{data+=part;if(data.length>500000)res.destroy(Error("Respons terlalu besar."));});
   res.on("end",()=>{try{if(res.statusCode!==200)throw Error("Permintaan LAN ditolak. Periksa koneksi dan data pesanan.");ok(JSON.parse(data));}catch(e){fail(e);}});
  });
  req.on("error",fail);req.setTimeout(8000,()=>req.destroy(Error("Pusat tidak merespons. Periksa keranjang di pusat sebelum mengulang.")));
  req.end(JSON.stringify(body));
 });
}

export class ShopLan {
 private server?:Server;
 private timer?:ReturnType<typeof setTimeout>;
 private generation=0;
 private connection?:Pair;
 get pair(){return this.connection;}
 stop(){
  this.generation++;
  clearTimeout(this.timer);
  this.server?.close();this.server?.closeAllConnections();
  this.server=undefined;this.connection=undefined;
 }
 async start(host:string,db:SqliteMigrationAdapter,scope:Scope,active:()=>boolean){
  if(!local(host))throw Error("Pilih alamat IP lokal.");
  this.stop();
  const gen=this.generation;
  await assertLocalAuthorization(db,{...scope,permission:"settings.manage"});
  const expires=Date.now()+12*3600000;
  const keys=await generate([{name:"commonName",value:"Bizni LAN"}],{keySize:2048,algorithm:"sha256",notAfterDate:new Date(expires),
   extensions:[{name:"subjectAltName",altNames:[{type:7,ip:host}]}]});
  const token=randomBytes(32).toString("hex"),expected=Buffer.from("Bearer "+token);
  const valid=()=>active()&&gen===this.generation&&Date.now()<expires;
  if(!valid())throw Error("Sesi berubah.");
  const lookup=async(id:string)=>(await db.query<{payload:string;saved:string;state:string}>(`
   SELECT o.request_json AS payload,o.label AS saved,
    CASE WHEN s.status='voided' THEN 'Transaksi dibatalkan'
         WHEN s.payment_status='paid' THEN 'Lunas'
         WHEN s.id IS NOT NULL THEN 'Transaksi tersimpan · cek piutang'
         WHEN c.id IS NULL THEN 'Keranjang dihapus' ELSE 'Menunggu kasir' END AS state
   FROM lan_orders o LEFT JOIN sales s ON s.tenant_id=o.tenant_id AND s.branch_id=o.branch_id AND s.id=o.sale_id
   LEFT JOIN suspended_carts c ON c.tenant_id=o.tenant_id AND c.branch_id=o.branch_id AND c.id=o.cart_id
   WHERE o.tenant_id=? AND o.branch_id=? AND o.order_id=?`,[scope.tenantId,scope.branchId,id]))[0];
  let busy=false;
  const server=createServer({key:keys.private,cert:keys.cert,minVersion:"TLSv1.2",requestTimeout:10000,headersTimeout:8000},async(req,res)=>{
   res.setHeader("Content-Type","application/json");res.setHeader("Cache-Control","no-store");res.setHeader("Connection","close");
   const deny=(code:number)=>{res.statusCode=code;res.end("{}");};
   const auth=Buffer.from(req.headers.authorization??"");
   if(!valid()||req.method!=="POST"||req.url!=="/v1"||req.headers.origin||req.headers["content-type"]!=="application/json"||
    auth.length!==expected.length||!timingSafeEqual(auth,expected))return deny(403);
   let locked=false;
   try{
    let data="";req.setEncoding("utf8");
    for await(const part of req){data+=part;if(data.length>16384)return deny(413);}
    const input=JSON.parse(data);
    if(busy||!valid())return deny(409);
    busy=locked=true;
    await assertLocalAuthorization(db,{...scope,permission:"settings.manage"});
    const search=async(term:string)=>getLocalPosCatalog(db,{...scope,search:term});
    if(input.action==="search"&&typeof input.search==="string"&&input.search.length<=100){
     const products=(await search(input.search)).slice(0,40).map(r=>({id:r.variantId,name:r.productName+" · "+r.variantName,
       sku:r.sku,price:r.branchPrice??r.sellPrice,stock:r.trackStock?r.quantityMilli/1000:null}));
     if(!valid())return deny(403);
     res.end(JSON.stringify({branch:scope.branchName,products}));return;
    }
    if(input.action==="track"&&typeof input.id==="string"&&input.id.length===36){
     const row=await lookup(input.id);
     if(!valid())return deny(403);
     if(!row){res.end(JSON.stringify({state:"Pesanan tidak ditemukan di cabang ini"}));return;}
     res.end(JSON.stringify({saved:row.saved,state:row.state}));return;
    }
    if(input.action!=="send")return deny(400);
    const o:Order=input.order;
    if(!o||typeof o.id!=="string"||!/^[-a-f0-9]{36}$/.test(o.id)||typeof o.label!=="string"||!o.label.trim()||o.label.length>50||
      !Array.isArray(o.lines)||o.lines.length<1||o.lines.length>30)return deny(400);
    const payload=JSON.stringify({label:o.label.trim(),lines:o.lines.map(({variantId,quantityMilli})=>({variantId,quantityMilli}))});
    const prior=await lookup(o.id);
    if(prior){if(!valid()||prior.payload!==payload)return deny(409);res.end(JSON.stringify({saved:prior.saved,state:prior.state}));return;}
    const lines:Order["lines"]=[];
    for(const {variantId,quantityMilli} of o.lines){
     if(typeof variantId!=="string"||!variantId||variantId.length>64||!Number.isSafeInteger(quantityMilli)||quantityMilli<1||quantityMilli>1e9)return deny(400);
     const item=(await search(variantId)).find(row=>row.variantId===variantId);
     if(!item||(!item.allowDecimal&&quantityMilli%1000))return deny(400);
     lines.push({variantId,quantityMilli});
    }
    if(!valid())return deny(403);
    const saved=await db.transaction(async()=>{
     const cart=await saveLocalSuspendedCart(db,{...scope,label:"LAN · "+o.label.trim()+" · "+o.id.slice(0,6),lines});
     await db.query("INSERT INTO lan_orders(tenant_id,branch_id,order_id,cart_id,request_json,label) VALUES(?,?,?,?,?,?)",
       [scope.tenantId,scope.branchId,o.id,cart.id,payload,cart.label]);
     if(!valid())throw Error("Sesi berakhir.");
     return cart.label;
    });
    res.end(JSON.stringify({saved,state:"Menunggu kasir"}));
   }catch{deny(400);}finally{if(locked)busy=false;}
  });
  server.maxConnections=16;server.setTimeout(12000);
  this.server=server;
  await new Promise<void>((ok,fail)=>{server.once("error",fail);server.listen(0,host,ok);});
  const bound=server.address();if(!bound||typeof bound==="string"||!valid()){server.close();throw Error("LAN tidak tersedia.");}
  this.connection={version:1,host,port:bound.port,cert:keys.cert,token,expires};
  this.timer=setTimeout(()=>this.stop(),expires-Date.now());
  return this.connection;
 }
}
