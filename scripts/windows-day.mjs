// Run only on a disposable Windows runner with an isolated application profile.
import { DatabaseSync } from "node:sqlite";
import { _electron as electron } from "playwright";
import assert from "node:assert/strict";
import { join } from "node:path";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";

const dir = mkdtempSync(join(tmpdir(), "bizni-day-"));
const profile = join(dir, "profile");
let app, page;
const uiErrors=[];
async function boot() {
  app = await electron.launch({
    executablePath: process.argv[2],
    args: ["--user-data-dir=" + profile, "--disable-background-networking"],
    timeout: 60000,
  });
  page = await app.firstWindow();
  page.on("pageerror",error=>uiErrors.push(error.message));
  page.on("crash",()=>uiErrors.push("renderer crash"));
  await app.context().setOffline(true);
  await app.evaluate(({ dialog }, dir) => {
    // Keep recovery files inside the test profile.
    dialog.showSaveDialog = async (_, options) => ({
      canceled: false,
      filePath: dir + "\\" + (options.filters[0].extensions[0]==="json"?"pair.json":options.filters[0].extensions[0]),
    });
    dialog.showOpenDialog = async (_, options) => ({
      canceled: false,
      filePaths: [dir + "\\" + (options.filters[0].extensions[0]==="json"?"pair.json":options.filters[0].extensions[0])],
    });
  }, dir);
  await page.waitForFunction(() => !!window.bizni);
  await page
    .locator("#setup-form, #login-form")
    .first()
    .waitFor({ timeout: 15000 });
}
const run = (method, input) =>
  page.evaluate(
    ([method, input]) => window.bizni[method](input),
    [method, input],
  );

// Twelve accelerated business hours. Watchdogs use real monotonic time.
const volumes=[30,40,60,80,50,40,30,40,60,80,60,30];
const dayStart=Date.parse(new Date(Date.now()+86400000).toISOString().slice(0,10)+"T08:00:00+07:00");
const catalog=[3500,5000,7500,10000,12000,15000,22000,24000].map((price,i)=>({
  sku:"DAY-"+i,barcode:String(89910001+i),name:"Produk "+i,price,sold:0
}));
const expected=[], latencies=[], paymentTimes=[];
let scans=0, sales=0, rejections=0, doubles=0;
const opening=250000;
const watch = async selector=>page.waitForFunction(css=>document.activeElement?.matches(css),selector,{timeout:5000});
const scanner=()=>watch("#pos-search input");
const clock=async time=>{
  await app.evaluate((_,t)=>{globalThis.dayTime=t;},time);
  await page.evaluate(t=>{globalThis.dayTime=t;},time);
};
const stats=values=>{
  const sorted=[...values].sort((a,b)=>a-b);
  return [0.5,0.95,1].map(p=>Math.ceil(sorted[Math.ceil(sorted.length*p)-1]));
};
await boot();
let prints, maxGap, sessionId;
try {
  const version=(await run("getVersion")).version;
  assert.equal(version,"0.1.12");
  console.log("DAY version",version);
  const login={username:"daytest",password:"Day-test-321!"};
  await run("createBusiness",{...login,pin:"821374",businessName:"Simulasi Toko",ownerName:"Pemilik",branchName:"Pusat"});
  await run("login",login);
  for(const p of catalog) await run("saveProduct",{product:{name:p.name,trackStock:true,variants:[
    {sku:p.sku,name:"Reguler",barcode:p.barcode,sellPrice:p.price,costPrice:1000,initialStockMilli:1000000}
  ]}});
  await page.reload();
  await page.locator("#pos-button").waitFor();
  await app.evaluate(({BrowserWindow},start)=>{
    const main=BrowserWindow.getAllWindows()[0], wc=main.webContents;
    globalThis.jobs=[];
    globalThis.hangs=0;
    main.on("unresponsive",()=>globalThis.hangs++);
    const RealDate=Date;
    globalThis.dayTime=start;
    globalThis.Date=class extends RealDate {
      constructor(...args){super(...(args.length?args:[globalThis.dayTime]));}
      static now(){return globalThis.dayTime;}
    };
    wc.print=async(options,done)=>{
      try {
        // The preview is hidden outside print media, so innerText merges adjacent
        // paragraphs. Read the actual fields rather than guessing their boundaries.
        const receipt=await wc.executeJavaScript(`(() => {
          const root=document.querySelector(".receipt-print");
          const paragraphs=[...root.querySelectorAll("p")].map(el=>el.textContent.trim());
          const lines=[...root.querySelectorAll(".receipt-line")];
          const value=label=>Number(lines.find(line=>line.firstElementChild.textContent===label)
            .lastElementChild.textContent.replace(/[^0-9]/g,""));
          return {
            number:paragraphs.find(line=>line.startsWith("No. ")).slice(4),
            total:value("Total"),change:value("Kembalian"),
            items:lines.filter(line=>line.querySelector("br")).map(line=>({
              name:line.firstElementChild.firstChild.textContent.trim(),
              qty:parseInt(line.firstElementChild.lastChild.textContent,10),
              amount:Number(line.lastElementChild.textContent.replace(/[^0-9]/g,""))
            }))
          };
        })()`);
        const pdf=await wc.printToPDF({pageSize:{width:options.pageSize.width/25400,height:12},printBackground:true});
        if(!options.silent || pdf.subarray(0,5).toString()!=="%PDF-" || pdf.length<1000) throw Error("Bad print job");
        globalThis.jobs.push({receipt,bytes:pdf.length});
        done(true,"");
      } catch(e){console.error("DAY print failed",e.message);done(false,e.message);}
    };
  },dayStart);
  await page.evaluate(start=>{
    const RealDate=Date;
    globalThis.dayTime=start;
    globalThis.Date=class extends RealDate {
      constructor(...args){super(...(args.length?args:[globalThis.dayTime]));}
      static now(){return globalThis.dayTime;}
    };
    let last=performance.now();
    globalThis.maxGap=0;
    setInterval(()=>{const now=performance.now();globalThis.maxGap=Math.max(globalThis.maxGap,now-last);last=now;},100);
  },dayStart);
  await page.locator("#pos-button").click();
  await page.locator('#cash-open-form [name="openingCash"]').fill(String(opening));
  await page.locator('#cash-open-form button[type="submit"]').click();
  await scanner();
  sessionId=(await run("getCashSession")).id;
  const started=performance.now();
  for(const [hour,volume] of volumes.entries()){
    for(let i=0;i<volume;i++){
      const n=expected.length, time=dayStart+hour*3600000+Math.floor((i+1)*3600000/(volume+1));
      await clock(time);
      const begin=performance.now(), items=new Map();
      let total=0;
      for(let k=0;k<1+n%5;k++){
        const product=catalog[(n*3+(k===3?0:k)+Math.floor(n/5))%catalog.length];
        items.set(product.sku,(items.get(product.sku)||0)+1);
        total+=product.price;
        product.sold++;
        if(n%20===0) await page.keyboard.type(product.barcode);
        else await page.keyboard.insertText(product.barcode);
        await page.keyboard.press("Enter");
        scans++;
      }
      await page.keyboard.press("F8");
      await watch("#pos-tendered");
      const shown=await page.locator("#pos-payment-total").innerText();
      assert.equal(Number(shown.replace(/\D/g,"")),total,"cart "+n);
      if(n%25===0){
        await page.keyboard.insertText("1000");
        await page.keyboard.press("Enter");
        await page.locator("#pos-payment-message").filter({hasText:"belum mencukupi"}).waitFor({timeout:3000});
        await page.keyboard.press("Control+a");
        rejections++;
      }
      const paid=n%3===0?total:Math.ceil(total/50000)*50000;
      await page.keyboard.insertText(String(paid));
      const pay=performance.now();
      await page.keyboard.press("Enter");
      if(n%10===0){await page.keyboard.press("Enter");doubles++;}
      await scanner();
      const elapsed=performance.now();
      latencies.push(elapsed-begin);
      paymentTimes.push(elapsed-pay);
      expected.push({total,paid,items,time});
      sales+=total;
    }
    const jobs=await app.evaluate(()=>globalThis.jobs.length);
    assert.equal(jobs,expected.length);
    assert.equal(await run("getPendingCheckout"),null);
    assert.deepEqual(uiErrors,[]);
    console.log("DAY hour",hour+9,"orders",expected.length,"scans",scans,"printed",jobs,"revenue",sales);
  }
  await clock(dayStart+12*3600000);
  const closed=await run("closeCashSession",{cashSessionId:sessionId,countedCash:opening+sales});
  assert.equal(closed.expectedCash,opening+sales);
  prints=await app.evaluate(()=>globalThis.jobs);
  maxGap=await page.evaluate(()=>globalThis.maxGap);
  const hangs=await app.evaluate(()=>globalThis.hangs);
  console.log("DAY timing ms median p95 max",JSON.stringify({cycle:stats(latencies),paymentToReady:stats(paymentTimes),maxGap,hangs,elapsed:Math.ceil(performance.now()-started)}));
  assert.equal(hangs,0);
  assert.ok(maxGap<3000,"UI heartbeat stalled");
  assert.ok(Math.max(...paymentTimes)<5000);
} catch(error) {
  console.error("DAY stopped after",expected.length,"transactions",uiErrors);
  console.error(await page.locator("#pos-payment-message,.receipt-actions .message,#pos-message,#pos-stock-notice").allTextContents().catch(()=>[]));
  throw error;
} finally { await app.close(); }

// Reopen the on-disk store independently and match each print to its exact basket.
const db=new DatabaseSync(join(profile,"bizni.sqlite"),{readOnly:true});
try {
  const all=(sql,...params)=>db.prepare(sql).all(...params);
  const count=table=>all("SELECT COUNT(*) AS n FROM "+table)[0].n;
  assert.equal(all("PRAGMA integrity_check")[0].integrity_check,"ok");
  assert.equal(all("PRAGMA foreign_key_check").length,0);
  assert.equal(count("pos_checkout_intents"),0);
  assert.equal(count("sales"),600);
  assert.equal(count("sale_payments"),600);
  assert.equal(prints.length,600);
  const rows=all("SELECT * FROM sales ORDER BY created_at");
  assert.equal(new Set(rows.map(r=>r.client_tx_id)).size,600);
  assert.equal(new Set(rows.map(r=>r.invoice_number)).size,600);
  for(const [n,row] of rows.entries()){
    const {total,paid,items,time}=expected[n];
    assert.equal(Date.parse(row.created_at),time);
    assert.equal(row.status,"completed");
    assert.equal(row.cash_session_id,sessionId);
    assert.equal(row.grand_total,total);
    assert.equal(row.change_amount,paid-total);
    const payment=all("SELECT * FROM sale_payments WHERE sale_id=?",row.id);
    assert.equal(payment.length,1);
    assert.equal(payment[0].type,"cash");
    assert.equal(payment[0].amount,total);
    assert.equal(payment[0].tendered,paid);
    const lines=all("SELECT * FROM sale_items WHERE sale_id=?",row.id);
    assert.deepEqual(new Map(lines.map(l=>[l.sku,l.quantity_milli/1000])),items);
    assert.equal(lines.length,items.size);
    const receipt=prints[n].receipt;
    assert.equal(receipt.number,row.invoice_number);
    assert.equal(receipt.total,total);
    assert.equal(receipt.change,paid-total);
    assert.equal(receipt.items.length,items.size);
    for(const l of lines){
      const p=catalog.find(p=>p.sku===l.sku);
      assert.equal(l.line_total,items.get(l.sku)*p.price);
      const printed=receipt.items.find(item=>item.name===p.name || item.name===p.name+" · Reguler");
      assert.equal(printed?.qty,items.get(l.sku));
      assert.equal(printed?.amount,l.line_total);
    }
  }
  for(const p of catalog){
    const row=all("SELECT b.quantity_milli FROM stock_balances b JOIN product_variants v ON v.id=b.variant_id WHERE v.sku=?",p.sku);
    assert.equal(row.length,1);
    assert.equal(row[0].quantity_milli,1000000-1000*p.sold);
  }
  const cash=all("SELECT * FROM cash_sessions WHERE id=?",sessionId)[0];
  assert.equal(cash.expected_cash,opening+sales);
  assert.equal(cash.counted_cash,cash.expected_cash);
  assert.ok(cash.closed_at);
  console.log("DAY PASS",JSON.stringify({orders:rows.length,scans,sales,opening,end:cash.expected_cash,rejections,doubles,prints:prints.length,missing:0,duplicates:0,integrity:"ok"}));
} finally {db.close();}
