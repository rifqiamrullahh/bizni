// Run only on a disposable Windows runner with an isolated application profile.
import { _electron as electron } from "playwright";
import assert from "node:assert/strict";
import { join } from "node:path";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";

const dir = mkdtempSync(join(tmpdir(), "bizni-acceptance-"));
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
  page.setDefaultTimeout(15000);
  page.on("pageerror",error=>uiErrors.push(error.message));
  page.on("crash",()=>uiErrors.push("renderer crash"));
  await app.context().setOffline(true);
  await app.evaluate(({ dialog }, dir) => {
    // Only native file choosers are replaced. Use real recovery and SQLite files.
    dialog.showSaveDialog = async (_, options) => ({
      canceled: false,
      filePath: dir + "\\" + (options.filters[0].extensions[0]==="txt"?"diagnostic.txt":options.filters[0].extensions[0]==="json"?"pair.json":options.filters[0].extensions[0]),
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

await boot();
try {
  assert.equal((await run("getDatabaseStatus")).schemaVersion, 25);
  assert.equal((await run("getVersion")).version, "0.1.14");
  const login = { username: "smoketest", password: "Local-test-321!" };
  await run("createBusiness", {
    ...login,
    pin: "821374",
    businessName: "Toko Uji",
    ownerName: "Pemilik",
    branchName: "Pusat",
  });
  await run("login", login);
  const branchData = await run("branchDetails");
  await run("updateBranch", { ...branchData, address: "Jl. Uji 1" });
  assert.equal((await run("branchDetails")).address, "Jl. Uji 1");
  const profile = await run("getProfile");
  await assert.rejects(
    run("saveProfile", { ...profile, phone: "", password: "incorrect" }),
  );
  await run("saveProfile", {
    fullName: "Pemilik Toko",
    phone: "081222333444",
    password: login.password,
  });
  assert.equal((await run("getProfile")).fullName, "Pemilik Toko");
  const settings = await run("getBusinessSettings");
  await run("saveBusinessSettings", {
    settings: {
      ...settings,
      receiptHeader: "Toko lokal",
      receiptFooter: "Sampai jumpa",
      barcodePrefix: "24",
    },
  });
  assert.equal((await run("getPosTaxConfig")).receiptHeader, "Toko lokal");
  const category = await run("saveMaster", {
    kind: "categories",
    name: "Batik",
  });
  await run("saveMaster", { kind: "brands", name: "Lokal" });
  await run("saveMaster", { kind: "units", name: "Meter", allowDecimal: true });
  assert.equal((await run("getProductOptions")).barcodePrefix, "24");
  const branch = await run("createBranch", { code: "SOK", name: "Sokaraja" });
  await run("saveProduct", {
    product: {
      categoryId: category.id,
      name: "Kain",
      trackStock: true,
      variants: [
        {
          sku: "KA-1",
          barcode: "KAIN001",
          alternateBarcodes: ["ALT001"],
          name: "Hijau",
          sellPrice: 20000,
          costPrice: 10000,
          initialStockMilli: 5000,
        },
      ],
    },
  });
  const catalog = async () => (await run("getPosCatalog", {}))[0];
  const product = await catalog();
  assert.equal(
    (await run("getPosCatalog", { search: "ALT001" }))[0].barcode,
    "ALT001",
  );
  assert.deepEqual(
    (await run("listProducts", { search: "ALT001" }))[0].variants[0]
      .alternateBarcodes,
    ["ALT001"],
  );
  await assert.rejects(
    run("saveMaster", {
      kind: "categories",
      id: category.id,
      name: "Batik",
      remove: true,
    }),
  );
  assert.equal(product.quantityMilli, 5000);
  await run("openCashSession", { openingCash: 100000 });
  const cashSessionId = (await run("getCashSession")).id;
  const paymentMethodId = (await run("getPosPaymentMethods")).find(
    (p) => p.type === "cash",
  ).id;
  const clientTxId = crypto.randomUUID();
  const payload = {
    lines: [{ variantId: product.variantId, quantityMilli: 1000 }],
    tendered: 50000,
    cashSessionId,
    paymentMethodId,
    clientTxId,
  };
  const charges = {
    discounts: { [product.variantId]: "10%" },
    discount: "2000",
    shippingFee: 3000,
  };
  await run("saveSuspendedCart", {
    ...charges,
    label: "Diskon",
    lines: payload.lines,
  });
  const held = (await run("listSuspendedCarts"))[0];
  assert.equal(held.shippingFee, 3000);
  assert.equal(held.discounts[product.variantId], "10%");
  const discounted = await run("checkoutPos", {
    ...payload,
    ...charges,
    clientTxId: crypto.randomUUID(),
  });
  assert.equal(discounted.grandTotal, 19000);
  const detail = await run("getSale", { saleId: discounted.saleId });
  const refund = await run("returnSale", {
    id: crypto.randomUUID(),
    saleId: discounted.saleId,
    refundMethodId: paymentMethodId,
    reason: "Cacat",
    restock: true,
    createdAt: new Date().toISOString(),
    items: [{ saleItemId: detail.items[0].id, quantityMilli: 1000 }],
  });
  assert.equal(refund.refundAmount, 16000);
  assert.equal((await catalog()).quantityMilli, 5000);
  console.log(
    "profile, master data, barcode search, discounts, held cart and refund OK",
  );
  await run("savePendingCheckout", { clientTxId, payload });
  const sale = await run("checkoutPos", payload);
  assert.equal(sale.grandTotal, 20000);
  await app.close();
  await boot();
  await run("login", login);
  assert.equal((await run("getDashboardSummary")).week.days.length, 7);
  assert.equal((await run("listSuspendedCarts"))[0].discount, "2000");
  const pending = await run("getPendingCheckout");
  const again = await run("checkoutPos", pending.payload);
  assert.equal(again.saleId, sale.saleId);
  assert.equal((await catalog()).quantityMilli, 4000);
  await run("clearPendingCheckout", { clientTxId });
  console.log("setup/login/restart/replay/stock OK");
  await run("voidSale", { saleId: sale.saleId, reason: "Salah input" });
  assert.equal((await catalog()).quantityMilli, 5000);
  await run("closeCashSession", { cashSessionId, countedCash: 103000 });
  assert.equal((await run("listCashSessionHistory", {}))[0].difference, 0);
  assert.equal((await run("dailyBackup","status")).enabled,false);
  await run("backupDatabase");
  await run("adjustInventory", {
    variantId: product.variantId,
    unitCost: 10000,
    deltaMilli: 1000,
    reason: "Uji restore",
    clientTxId: crypto.randomUUID(),
  });
  assert.equal((await catalog()).quantityMilli, 6000);
  await run("switchBranch", branch);
  assert.equal((await catalog()).quantityMilli, 0);
  await run("restoreDatabase");
  await app.close();
  await boot();
  await run("login", login);
  assert.equal((await catalog()).quantityMilli, 5000);
  assert.equal((await run("dailyBackup","status")).safetyCount,1);
  console.log("branch isolation, backup/restore and safety snapshot OK");
  const supplier = await run("saveSupplier", {
    name: "Supplier Uji",
    paymentTermDays: 7,
  });
  async function twice(op, data) {
    const body = { clientTxId: crypto.randomUUID(), ...data };
    const one = await run(op + "Purchase", body),
      two = await run(op + "Purchase", body);
    assert.equal(one.duplicate, false);
    assert.equal(two.duplicate, true);
    assert.equal(one.id, two.id);
    console.log(op, "idempotent");
    return one.id;
  }
  const purchaseId = await twice("create", {
    supplierId: supplier.id,
    discountAmount: 0,
    taxAmount: 0,
    additionalCost: 0,
    items: [
      { variantId: product.variantId, quantityMilli: 2000, unitCost: 10000 },
    ],
  });
  const { items } = await run("getPurchase", { purchaseId });
  const purchaseItemId = items[0].id;
  await twice("receive", {
    purchaseId,
    items: [{ purchaseItemId, unitCost: 10000, quantityMilli: 2000 }],
  });
  assert.equal((await catalog()).quantityMilli, 7000);
  await twice("return", {
    purchaseId,
    reason: "Rusak",
    items: [{ purchaseItemId, quantityMilli: 1000 }],
  });
  assert.equal((await catalog()).quantityMilli, 6000);
  await twice("pay", {
    purchaseId,
    paymentMethodId: (await run("getPosPaymentMethods")).find(
      (x) => x.type === "transfer",
    ).id,
    amount: 10000,
  });
  await run("openCashSession", { openingCash: 0 });
  payload.cashSessionId = (await run("getCashSession")).id;
  const { id: customerId } = await run("saveCustomer", {
    customer: { name: "Rina", creditLimit: 20000 },
  });
  const credit = {
    ...payload,
    customerId,
    dueDate: "2099-12-31",
    dueAmount: 20000,
    tendered: 0,
    clientTxId: crypto.randomUUID(),
  };
  await run("checkoutPos", credit);
  await assert.rejects(
    run("checkoutPos", { ...credit, clientTxId: crypto.randomUUID() }),
  );
  assert.equal((await catalog()).quantityMilli, 5000);
  const ar = (await run("listReceivables", { status: "open" }))[0];
  assert.equal(ar.balance, 20000);
  await run("collectReceivable", {
    receivableId: ar.id,
    paymentMethodId,
    amount: 10000,
    clientTxId: crypto.randomUUID(),
  });
  await run("checkoutPos", {
    ...credit,
    dueAmount: 10000,
    tendered: 10000,
    clientTxId: crypto.randomUUID(),
  });
  assert.equal((await catalog()).quantityMilli, 4000);
  console.log("credit OK");
  const transfer = (await run("getPosPaymentMethods")).find(
    (x) => x.type === "transfer",
  ).id;
  await run("checkoutPos", {
    ...payload,
    paymentMethodId: transfer,
    tendered: 20000,
    clientTxId: crypto.randomUUID(),
  });
  await run("checkoutPos", {
    ...payload,
    payments: [
      { paymentMethodId, amount: 5000, tendered: 5000 },
      { paymentMethodId: transfer, amount: 15000, tendered: 15000 },
    ],
    clientTxId: crypto.randomUUID(),
  });
  await assert.rejects(
    run("checkoutPos", {
      ...payload,
      lines: [{ variantId: product.variantId, quantityMilli: 999000 }],
      clientTxId: crypto.randomUUID(),
    }),
  );
  assert.equal((await catalog()).quantityMilli, 2000);
  await run("closeCashSession", {
    cashSessionId: payload.cashSessionId,
    countedCash: 25000,
  });
  assert.equal((await run("listCashSessionHistory", {}))[0].difference, 0);
  console.log("split, transfer, insufficient stock, cash reconciliation OK");

  await run("logout");
  await run("recoverAccount", {
    username: login.username,
    pin: "821374",
    newPin: "984152",
    newPassword: "New-test-987!",
  });
  await run("login", { ...login, password: "New-test-987!" });
  assert.equal((await catalog()).quantityMilli, 2000);
  console.log("offline recovery OK");

  // Exercise the installed renderer, not just IPC: owner creates a cashier,
  // the new cashier scans two barcodes and completes F8 -> cash -> Enter.
  await run("saveProduct", { product: { name: "Tas Uji", trackStock: true,
    variants: [{ sku: "TAS-UI", barcode: "TAS001", name: "Biru",
      sellPrice: 12000, costPrice: 5000, initialStockMilli: 3000 }] } });
  await page.reload();

  await app.evaluate(({BrowserWindow})=>{
    const wc=BrowserWindow.getAllWindows()[0].webContents;
    globalThis.sampleJobs=[];
    wc.getPrintersAsync=async()=>[{name:"Thermal Test",displayName:"Thermal Test"}];
    wc.print=async(options,done)=>{
      try {
        const text=await wc.executeJavaScript('document.querySelector(".receipt-print").textContent');
        const pdf=await wc.printToPDF({pageSize:{width:options.pageSize.width/25400,height:8}});
        globalThis.sampleJobs.push([options.deviceName,options.pageSize.width,text,pdf.length]);
        done(true,"");
      }catch(err){done(false,err.message);}
    };
  });
  const beforeTest=(await run("listSales",{})).length;
  const beforeStock=await run("getPosCatalog",{});
  await page.locator("#nav-settings summary").click();
  await page.locator("#settings-button").click();
  const reader=page.locator("#scanner-test");
  await reader.click();
  await page.keyboard.type("TAS001");
  await page.keyboard.press("Enter");
  await page.locator("#scanner-status").filter({hasText:"Tas Uji"}).waitFor();
  await page.keyboard.type("00009991");
  await page.keyboard.press("Tab");
  await page.locator("#scanner-status").filter({hasText:"2 kali · 00009991"}).waitFor();
  assert.equal(await reader.evaluate(el=>el===document.activeElement),true);
  await page.locator("#scanner-reset").click();
  await reader.fill("KAIN001");
  await page.locator("#scanner-read").click();
  await page.locator("#scanner-status").filter({hasText:"1 kali · KAIN001"}).waitFor();
  await page.locator('[name="printerName"]').selectOption("Thermal Test");
  for(const width of [58,80]){
    await page.locator('[name="paperWidth"]').selectOption(String(width));
    await page.locator("#printer-test").click();
    await page.locator("#printer-status").filter({hasText:"Dikirim ke Thermal Test · "+width}).waitFor({timeout:15000});
  }
  const samples=await app.evaluate(()=>globalThis.sampleJobs);
  assert.equal(samples.length,2);
  for(const [index,[name,width,text,bytes]] of samples.entries()){
    assert.equal(name,"Thermal Test");
    assert.equal(width,index===0?58000:80000);
    assert.match(text,/BUKAN TRANSAKSI/);
    assert.ok(bytes>1000);
  }
  await app.evaluate(({BrowserWindow})=>{
    const win=BrowserWindow.getAllWindows()[0];
    win.webContents.getPrintersAsync=async()=>[];
    win.emit("unresponsive");
    win.emit("responsive");
  });
  await page.locator("#printer-test").click();
  await page.locator("#printer-status").filter({hasText:"belum mendeteksi"}).waitFor();
  assert.equal(await page.locator("#printer-test").isEnabled(),true);
  await assert.rejects(run("printReceipt",{paperWidth:58,printerName:"MissingDevice"}));
  assert.equal((await run("listSales",{})).length,beforeTest);
  assert.deepEqual(await run("getPosCatalog",{}),beforeStock);
  await page.locator("#export-diagnostics").click();
  await page.locator("#diagnostic-status").filter({hasText:"Log tersimpan"}).waitFor();
  const log=readFileSync(join(dir,"diagnostic.txt"),"utf8");
  assert.match(log,/UI_UNRESPONSIVE/);
  assert.match(log,/UI_RECOVERED/);
  assert.match(log,/PRINT pos:print-receipt/);
  assert.doesNotMatch(log,/MissingDevice|TAS001|00009991|KAIN001|821374|New-test-987|smoketest/);
  console.log("0.1.14 devices: scanner Enter Tab manual reset, 58/80 PDF, offline printer, hang events, log privacy, unchanged sales and stock OK");
  await page.locator("#daily-toggle").click();
  await page.locator("#daily-status").filter({hasText:"1 salinan harian"}).waitFor();
  assert.equal((await run("dailyBackup","enable")).count,1);
  assert.equal((await run("dailyBackup","status")).enabled,true);
  await page.locator("#daily-toggle").click();
  await page.locator("#daily-status").filter({hasText:"Nonaktif"}).waitFor();
  assert.equal((await run("dailyBackup","status")).count,1);
  console.log("0.1.14 installed UI: daily backup, deduplication and disable OK");
  await page.reload();
  assert.equal((await run("shopLicense","status")).commercial,false);
  await page.locator("#nav-settings summary").click();
  await page.locator("#network-btn").click();
  await page.locator("#license-info").filter({hasText:"ID"}).waitFor();
  await page.locator(".store-dialog [data-close]").click();
  await run("shopLan",{action:"start",host:"127.0.0.1"});
  await run("shopLan",{action:"export"});
  await run("shopLan",{action:"import"});
  const found=await run("shopLan",{action:"search",search:"TAS-UI"});
  const selected=found.products.find(x=>x.sku==="TAS-UI");
  assert.equal(selected.stock,3);
  const draft={action:"send",order:{id:crypto.randomUUID(),label:"Tamu",lines:[{variantId:selected.id,quantityMilli:2000}]}};
  const response=await run("shopLan",draft);
  assert.equal((await run("shopLan",draft)).saved,response.saved);
  const drafts=(await run("listSuspendedCarts")).filter(x=>x.label===response.saved);
  assert.equal(drafts.length,1);
  assert.equal((await run("shopLan",{action:"track",id:draft.order.id})).state,"Menunggu kasir");
  await run("shopLan",{action:"stop"});
  await run("shopLan",{action:"forget"});
  console.log("0.1.14 installed LAN HTTPS pairing, catalogue and idempotent draft OK");
  // Top navigation and branch management are exercised through the installed UI.
  await page.locator("#nav-settings summary").click();
  await page.locator("#branch-button").click();
  await page.locator("#add-branch").click();
  const branchForm=page.locator("#branch-form");
  await branchForm.locator('[name="code"]').fill("UI-2");
  await branchForm.locator('[name="name"]').fill("Cabang UI");
  await branchForm.locator('[name="address"]').fill("Jl Uji Cabang");
  await branchForm.locator('[name="phone"]').fill("081234567890");
  await branchForm.locator('button[type="submit"]').click();
  await page.locator("#branch-notice").filter({hasText:"Cabang UI berhasil ditambahkan sebagai cabang"}).waitFor();
  await page.locator(".branch-card").filter({hasText:"Cabang UI"}).locator("[data-switch-branch]").click();
  await page.locator("#branch-notice").filter({hasText:"Cabang aktif: Cabang UI"}).waitFor();
  assert.equal((await run("getSession")).branchName,"Cabang UI");
  assert.equal((await run("branchDetails")).address,"Jl Uji Cabang");
  const branchCatalog=await run("getPosCatalog",{});
  const testVariant=branchCatalog.find(row=>row.sku==="TAS-UI");
  assert.equal(testVariant.quantityMilli,0);

  await page.locator("#nav-operations summary").click();
  await page.locator("#purchases-button").click();
  const purchaseForm=page.locator("#purchase-form");
  await purchaseForm.locator("#purchase-supplier").selectOption(supplier.id);
  await purchaseForm.locator(".purchase-variant").selectOption(testVariant.variantId);
  await purchaseForm.locator(".purchase-quantity").fill("100");
  assert.equal(await purchaseForm.locator("#purchase-total-qty").textContent(),"100");
  assert.equal(await purchaseForm.locator('[name="receiptMode"][value="receive"]').isChecked(),true);
  await purchaseForm.locator("#purchase-save").click();
  await page.locator("#purchase-notice").filter({hasText:"Kuantitas 100 telah diterima"}).waitFor();
  let purchased=(await run("listPurchases"))[0];
  assert.equal(purchased.orderedQuantityMilli,100000);
  assert.equal(purchased.receivedQuantityMilli,100000);
  assert.equal(purchased.status,"received");
  assert.equal((await run("getPosCatalog",{})).find(row=>row.sku==="TAS-UI").quantityMilli,100000);

  // A 1,000-unit order is not received as 1 because the numeric input
  // is never filled using a localized thousands separator.
  await purchaseForm.locator("#purchase-supplier").selectOption(supplier.id);
  await purchaseForm.locator(".purchase-variant").selectOption(testVariant.variantId);
  await purchaseForm.locator(".purchase-quantity").fill("1000");
  await purchaseForm.locator('[name="receiptMode"][value="order"]').check();
  await purchaseForm.locator("#purchase-save").click();
  await page.locator("#purchase-notice").filter({hasText:"menunggu penerimaan"}).waitFor();
  purchased=(await run("listPurchases"))[0];
  assert.equal(purchased.orderedQuantityMilli,1000000);
  assert.equal(purchased.receivedQuantityMilli,0);
  await page.locator('[data-purchase-detail="'+purchased.id+'"]').click();
  const receiptForm=page.locator("#receive-purchase-form");
  const receiptQty=receiptForm.locator("[data-receive-item]");
  assert.equal(await receiptQty.inputValue(),"1000");
  await receiptQty.fill("100");
  await receiptForm.locator("#receive-purchase-save").click();
  await page.locator("#purchase-notice").filter({hasText:"Stok bertambah 100"}).waitFor();
  assert.equal((await run("getPosCatalog",{})).find(row=>row.sku==="TAS-UI").quantityMilli,200000);
  assert.equal((await run("getPurchase",{purchaseId:purchased.id})).receivedQuantityMilli,100000);

  // Pay a supplier directly from the active drawer and verify a single cash out.
  await run("openCashSession",{openingCash:20000});
  const supplierDrawer=(await run("getCashSession")).id;
  await page.locator('[data-pay-purchase="'+purchased.id+'"]').click();
  const payForm=page.locator("#supplier-payment-form");
  const cashMethod=(await run("getPosPaymentMethods")).find(row=>row.type==="cash");
  await payForm.locator('[name="paymentMethodId"]').selectOption(cashMethod.id);
  await payForm.locator("#supplier-payment-amount").fill("10000");
  await payForm.locator('[name="fromDrawer"]').check();
  await payForm.locator("#supplier-payment-save").click();
  await page.locator("#purchase-notice").filter({hasText:"berhasil dicatat"}).waitFor();
  assert.equal((await run("getPurchase",{purchaseId:purchased.id})).paidAmount,10000);
  const closeSupplierDrawer=await run("closeCashSession",{cashSessionId:supplierDrawer,countedCash:10000});
  assert.equal(closeSupplierDrawer.expectedCash,10000);
  const reportDate=new Date(Date.now()+7*3600000).toISOString().slice(0,10);
  const uiBranchId=(await run("getSession")).branchId;
  const uiReport=await run("getReports",{startDate:reportDate,endDate:reportDate});
  assert.equal(uiReport.branch.name,"Cabang UI");
  assert.equal(uiReport.purchasing.orders,2);
  assert.equal(uiReport.purchasing.orderedAmount,5500000);
  assert.equal(uiReport.purchasing.balance,5490000);
  assert.equal(uiReport.funds.supplierPayments,10000);
  assert.equal(uiReport.funds.manualCashOut,0);
  assert.equal(uiReport.funds.totalOut,10000);
  assert.equal(uiReport.profit.operatingProfit,0);
  assert.equal(uiReport.profit.operatingExpenses,0);
  assert.equal(uiReport.stock.knownValue,1000000);
  assert.equal(uiReport.stock.rows.find(row=>row.sku==="TAS-UI").quantityMilli,200000);
  await page.locator("#nav-finance summary").click();
  await page.locator("#reports-button").click();
  assert.equal(uiReport.journal.debit,1010000);
  assert.equal(uiReport.journal.credit,1010000);
  await page.locator('[data-report-tab="journal"]').click();
  await page.locator('[data-report-view="journal"]').getByText("Jurnal ringkas periode").waitFor();
  console.log("0.1.14 installed balanced supplier journal OK");
  await page.locator('[data-report-tab="profit"]').click();
  await page.locator('[data-report-view="profit"]').getByText("Estimasi laba operasional",{exact:true}).first().waitFor();
  await page.locator('[data-report-tab="funds"]').click();
  await page.locator('[data-report-view="funds"]').getByText("Pembayaran supplier",{exact:true}).waitFor();
  console.log("0.1.14 installed UI: atomic supplier payment and drawer reconciliation, cash flow deduplication, profit and funds reports OK");
  await page.locator('[data-report-tab="purchasing"]').click();
  await page.locator('[data-report-view="purchasing"]').getByText("Supplier Uji",{exact:true}).waitFor();
  await page.locator('[data-report-tab="stock"]').click();
  await page.locator("#stock-report-search").fill("TAS-UI");
  assert.equal(await page.locator("#stock-report-rows tr:visible").count(),1);
  const branchOptions=await run("listBranches");
  const pusatId=branchOptions.find(row=>row.name==="Pusat").id;
  await page.locator("#report-branch").selectOption(pusatId);
  await page.locator('#reports-filter button[type="submit"]').click();
  await page.locator("#report-branch-name").filter({hasText:"Pusat"}).waitFor();
  assert.equal(await page.locator('[data-report-tab="stock"]').getAttribute("aria-pressed"),"true");
  assert.equal((await run("getSession")).branchId,uiBranchId);
  assert.equal((await run("getReports",{startDate:reportDate,endDate:reportDate,branchId:pusatId})).stock.rows.find(row=>row.sku==="TAS-UI").quantityMilli,3000);
  console.log("0.1.14 installed UI: supplier report, stock valuation, branch filter without switching active branch OK");

  await page.locator("#nav-settings summary").click();
  await page.locator("#branch-button").click();
  await page.locator(".branch-card").filter({hasText:"Pusat"}).locator("[data-switch-branch]").click();
  await page.locator("#branch-notice").filter({hasText:"Cabang aktif: Pusat"}).waitFor();
  assert.equal((await run("getPosCatalog",{})).find(row=>row.sku==="TAS-UI").quantityMilli,3000);
  console.log("0.1.14 installed UI: top dropdowns, create/switch branch, actual 100-unit purchase, 1000-unit order and partial receipt, stock isolation OK");

  const menu = async (group, button, target) => {
    await page.locator("#nav-"+group+" summary").click();
    await page.locator("#"+button+"-button").click();
    await page.locator(target).waitFor({timeout:8000});
    console.log("0.1.14 menu",button,"OK");
  };
  await menu("operations","products","#product-search");
  await page.locator("#product-list").filter({hasText:"Tas Uji"}).waitFor();
  await menu("operations","customers","#customer-add");
  await page.locator("#customer-add").click();
  await page.locator('#customer-form [name="name"]').fill("Member Uji Windows");
  await page.locator('#customer-form [name="isMember"]').check();
  await page.locator('#customer-form [name="memberNumber"]').fill("UI-1001");
  await page.locator('#customer-form button[type="submit"]').click();
  await page.locator(".sales-list").filter({hasText:"UI-1001"}).waitFor();
  await menu("operations","loyalty","#loyalty-rules");
  await menu("operations","sales","#sales-history");
  await menu("finance","cash-history","#cash-history-content");
  await menu("finance","receivables","#receivables-filter");
  await menu("operations","inventory","#start-stocktake");
  await page.locator("#open-stock-transfers").click();
  await page.locator("#warehouse-list").waitFor({state:"attached"});
  await page.locator("#transfer-back-stock").click();
  await page.locator("#start-stocktake").click();
  await page.locator("[data-stocktake-item]").first().waitFor();
  for(const count of await page.locator("[data-stocktake-item]").all()) await count.fill("1000");
  await page.locator("#stocktake-save").click();
  await page.locator("#stocktake-message").filter({hasText:"hitungan tersimpan"}).waitFor();
  await page.locator("#stocktake-back").click();
  const resumeDraft=page.locator("[data-stocktake-resume]").first();
  await resumeDraft.waitFor();
  const draftId=await resumeDraft.getAttribute("data-stocktake-resume");
  await resumeDraft.click();
  assert.equal(await page.locator("[data-stocktake-item]").first().inputValue(),"1000");
  await run("cancelStocktake",{stocktakeId:draftId});
  assert.equal((await run("getPosCatalog",{})).find(row=>row.sku==="TAS-UI").quantityMilli,3000);
  await page.locator("#stocktake-back").click();
  await page.locator("#inventory-search").waitFor();
  console.log("0.1.14 member, warehouses, 1000-unit draft stocktake reopen and cancellation OK");

  await page.locator("#nav-settings summary").click();
  await page.locator("#team-button").click();
  await page.locator("#new-staff").click();
  const staffForm = page.locator("#team-staff-form");
  const cashierOption = staffForm.locator('select[name="roleId"] option').filter({ hasText: /^Kasir$/ });
  assert.equal(await cashierOption.count(), 1);
  await staffForm.locator('[name="fullName"]').fill("Kasir UI");
  await staffForm.locator('[name="username"]').fill("kasir.ui");
  await staffForm.locator('[name="password"]').fill("Kasir-test-123!");
  await staffForm.locator('[name="roleId"]').selectOption({ label: "Kasir" });
  await staffForm.getByLabel("Pusat", { exact: true }).check();
  await staffForm.locator('button[type="submit"]').click();
  await page.locator("#team-staff-list").getByText("Kasir UI", { exact: true }).waitFor();
  await page.locator("#team-back").click();
  await page.locator("#nav-settings summary").click();
  await page.locator("#logout-button").click();
  await page.locator('#login-form [name="username"]').fill("kasir.ui");
  await page.locator('#login-form [name="password"]').fill("Kasir-test-123!");
  await page.locator('#login-form button[type="submit"]').click();
  await page.locator("#pos-button").click();
  await page.locator('#cash-open-form [name="openingCash"]').fill("0");
  await page.locator('#cash-open-form button[type="submit"]').click();

  // Replace only the physical printer boundary on the runner. The actual
  // installed UI, Electron IPC, pricing and SQLite commit are exercised.
  await app.evaluate(({ BrowserWindow }) => {
    const contents = BrowserWindow.getAllWindows()[0].webContents;
    globalThis.__bizniPrintJobs = [];
    contents.getPrintersAsync = async () => [];
    contents.print = (options, callback) => {
      contents.executeJavaScript('document.querySelector(".receipt-print")?.textContent').then(receipt => {
        globalThis.__bizniPrintJobs.push({ options, receipt });
        callback(true, "");
      }, error => callback(false, String(error)));
    };
  });
  const search = page.locator('#pos-search input[name="search"]');
  await page.waitForFunction(() => document.activeElement?.matches('#pos-search input'));
  await search.fill("KAIN001");
  await search.press("Enter");
  const qty=page.locator("[data-qty]").first();
  await qty.fill("1000");await qty.press("Tab");
  assert.equal(await qty.inputValue(),"1000");
  await page.keyboard.press("F8");
  await page.locator("#pos-stock-notice").filter({hasText:"tidak cukup"}).waitFor();
  assert.equal(await page.locator("#pos-payment-modal").isVisible(),false);
  assert.equal(await run("getPendingCheckout"),null);
  await qty.fill("1");await qty.press("Tab");
  assert.equal(await qty.inputValue(),"1");
  await search.fill("TAS001");
  await search.press("Enter");
  await page.keyboard.press("F8");
  const tender = page.locator("#pos-tendered");
  await page.waitForFunction(() => document.activeElement?.id === "pos-tendered");
  assert.equal(await tender.inputValue(), "");
  assert.match(await page.locator("#pos-payment-total").textContent(), /32[.\s]?000/);
  await tender.pressSequentially("10000");
  assert.equal(await tender.inputValue(), "10000");
  await tender.press("Enter");
  await page.waitForFunction(() => document.querySelector("#pos-payment-message")?.textContent?.includes("belum mencukupi"));
  await tender.fill("");
  await tender.pressSequentially("50000");
  assert.equal(await tender.inputValue(), "50000");
  assert.match(await page.locator("#pos-change").textContent(), /18[.\s]?000/);
  await tender.press("Enter");
  await page.waitForFunction(() => document.activeElement?.matches('#pos-search input'), undefined, { timeout: 20000 });
  const printed = await app.evaluate(() => globalThis.__bizniPrintJobs);
  assert.equal(printed.length, 1);
  assert.equal(printed[0].options.silent, true);
  assert.match(printed[0].receipt, /Kain/);
  assert.match(printed[0].receipt, /Tas Uji/);
  assert.match(printed[0].receipt, /18[.\s]?000/);
  const remaining = await run("getPosCatalog", {});
  assert.equal(remaining.find(row => row.sku === "KA-1").quantityMilli, 1000);
  assert.equal(remaining.find(row => row.sku === "TAS-UI").quantityMilli, 2000);
  assert.equal((await run("listSales", {})).filter(row => row.grandTotal === 32000).length, 1);
  assert.equal(await run("getPendingCheckout"), null);
  const queue=await run("listSuspendedCarts");
  const chosen=queue.findIndex(row=>row.id===drafts[0].id);
  assert.ok(chosen>=0);
  await page.locator("#pos-resume").click();
  await page.locator("dialog[open] input").fill(String(chosen+1));
  await page.locator('dialog[open] button[value="ok"]').click();
  await page.locator("#pos-origin").filter({hasText:"Tamu"}).waitFor();
  await page.keyboard.press("F8");
  await tender.fill("25000");
  await tender.press("Enter");
  await page.waitForFunction(() => document.activeElement?.matches('#pos-search input'), undefined, { timeout: 20000 });
  assert.equal((await run("listSuspendedCarts")).some(row=>row.id===drafts[0].id),false);
  assert.equal((await run("getPosCatalog",{})).find(row=>row.sku==="TAS-UI").quantityMilli,0);
  const emptyItem = page.locator("#pos-items [data-add]").filter({hasText:"TAS-UI"});
  const notice = page.locator("#pos-stock-notice");
  assert.equal((await run("getPosTaxConfig")).allowNegativeStock,false);
  await emptyItem.filter({hasText:"Habis"}).click();
  await notice.filter({hasText:"Stok habis"}).waitFor();
  await emptyItem.click();
  assert.equal(await qty.count(),0);
  assert.equal(await search.evaluate(el=>document.activeElement===el && !el.disabled),true);
  await search.fill("KAIN001");
  await search.press("Enter");
  await qty.waitFor();
  await search.fill("TAS001");
  await search.press("Enter");
  await notice.filter({hasText:"Stok habis"}).waitFor();
  assert.equal(await page.locator("[data-qty]").count(),1);
  assert.equal(await qty.inputValue(),"1");
  assert.equal(await run("getPendingCheckout"),null);
  await page.locator("[data-minus]").click();
  await page.locator("#pos-back").click();
  await page.locator("#pos-button").waitFor();
  await run("logout");
  await run("login",{...login,password:"New-test-987!"});
  await run("saveBusinessSettings",{settings:{...await run("getBusinessSettings"),allowNegativeStock:true}});
  await run("logout");
  await run("login",{username:"kasir.ui",password:"Kasir-test-123!"});
  await page.reload();
  await page.locator("#pos-button").click();
  await page.waitForFunction(() => document.activeElement?.matches('#pos-search input'));
  await emptyItem.click();
  await page.locator("#pos-cart .stock-negative").filter({hasText:"minus"}).waitFor();
  assert.equal(await qty.inputValue(),"1");
  await page.keyboard.press("F8");
  await page.waitForFunction(() => document.activeElement?.id==="pos-tendered");
  await tender.fill("12000");
  await tender.press("Enter");
  await page.waitForFunction(() => document.activeElement?.matches('#pos-search input'), undefined, {timeout:20000});
  assert.equal((await run("getPosCatalog",{})).find(row=>row.sku==="TAS-UI").quantityMilli,-1000);
  assert.equal(await run("getPendingCheckout"),null);
  assert.equal(await app.evaluate(()=>globalThis.__bizniPrintJobs.length),3);
  console.log("0.1.14 empty stock: repeated clicks, scanner, retained cart, negative stock sale, print and refocus OK");
  const salesCount=(await run("listSales",{})).length;
  const scanTas=async()=>{await search.fill("TAS001");await search.press("Enter");};
  const waitScanner=()=>page.waitForFunction(()=>document.activeElement?.matches("#pos-search input"),undefined,{timeout:5000});
  await page.evaluate(()=>{
    const form=document.querySelector("#pos-search"), input=form.elements.namedItem("search");
    for(let i=0;i<40;i++){input.value="TAS001";form.requestSubmit();}
  });
  await page.keyboard.press("F8");
  await page.waitForFunction(()=>document.activeElement?.id==="pos-tendered",undefined,{timeout:10000});
  assert.equal(await qty.inputValue(),"40");
  assert.match(await page.locator("#pos-payment-total").textContent(),/480[.\s]?000/);
  await page.locator(".payment-options summary").click();
  await page.locator("#pos-discount").fill("100%");
  await page.locator("#pos-payment-message").filter({hasText:"Rp0"}).waitFor();
  assert.equal(await page.locator("#pos-checkout").isDisabled(),true);
  await page.locator("#pos-discount").fill("10%");
  await page.locator("#pos-payment-second").selectOption(transfer);
  await page.locator("#pos-second-amount").fill("5000");
  await page.locator("#pos-note").fill("Jangan terbawa");
  await page.keyboard.press("Escape");
  await page.locator("#pos-clear").click();
  await scanTas();
  await qty.fill("2");
  await qty.press("F8");
  await page.waitForFunction(()=>document.activeElement?.id==="pos-tendered");
  assert.equal(await page.locator("#pos-note").inputValue(),"");
  assert.equal(await page.locator("#pos-payment-second").inputValue(),"");
  assert.match(await page.locator("#pos-payment-total").textContent(),/24[.\s]?000/);
  await app.evaluate(({BrowserWindow})=>{
    const wc=BrowserWindow.getAllWindows()[0].webContents;
    wc.print=(_,done)=>{globalThis.finishPrint=done;};
  });
  await tender.fill("24000");
  await tender.press("Enter");
  await page.locator("#receipt-return").waitFor();
  assert.equal(await page.locator("#receipt-reprint").isDisabled(),true);
  await page.locator("#receipt-return").click();
  await waitScanner();
  await scanTas();
  await qty.waitFor();
  await app.evaluate(()=>globalThis.finishPrint(true,""));
  await page.waitForFunction(()=>document.querySelector("[data-qty]")?.value==="1");
  await page.keyboard.press("F8");
  await tender.fill("12000");
  await tender.press("Enter");
  await page.locator(".receipt-actions .error").filter({hasText:"belum merespons"}).waitFor({timeout:20000});
  assert.equal(await page.locator("#receipt-reprint").isEnabled(),true);
  await page.locator("#receipt-return").click();
  await waitScanner();
  assert.equal((await run("listSales",{})).length,salesCount+2);
  assert.equal((await run("getPosCatalog",{})).find(row=>row.sku==="TAS-UI").quantityMilli,-4000);
  assert.equal(await run("getPendingCheckout"),null);
  const drawerResult=await run("closeCashSession",{cashSessionId:(await run("getCashSession")).id,countedCash:104000});
  assert.equal(drawerResult.expectedCash,104000);
  console.log("0.1.14 40 scans, F8 quantity, clear split, delayed and stalled printer, next cart, cash close OK");
  await app.close();
  await boot();
  await run("login",{...login,password:"New-test-987!"});
  await run("shopLan",{action:"start",host:"127.0.0.1"});
  await app.evaluate(({dialog},dir)=>{
    dialog.showSaveDialog=async()=>({canceled:false,filePath:dir+"/second.json"});
    dialog.showOpenDialog=async()=>({canceled:false,filePaths:[dir+"/second.json"]});
  },dir);
  await run("shopLan",{action:"export"});
  await run("shopLan",{action:"import"});
  assert.equal((await run("shopLan",{action:"track",id:draft.order.id})).state,"Lunas");
  assert.equal((await run("shopLan",draft)).state,"Lunas");
  assert.equal((await run("listSuspendedCarts")).some(row=>row.id===drafts[0].id),false);
  await run("shopLan",{action:"stop"});
  await run("openCashSession",{openingCash:0});
  const restartAfterKill=async()=>{
    console.log("Recovery test stopping Windows process");
    const proc=app.process();
    const stopped=new Promise(resolve=>proc.once("exit",resolve));
    assert.ok(proc.kill("SIGKILL"));
    await stopped;
    console.log("Restarting with original SQLite profile");
    await boot();
    await page.locator('#login-form [name="username"]').fill(login.username);
    await page.locator('#login-form [name="password"]').fill("New-test-987!");
    await page.locator('#login-form button[type="submit"]').click();
  };
  const orderCount=(await run("listSales",{})).length;
  const balance=async()=>(await run("getPosCatalog",{})).find(row=>row.sku==="TAS-UI").quantityMilli;
  const stockStart=await balance();
  await page.reload();
  await page.locator("#pos-button").click();
  await waitScanner();
  for(let i=0;i<2;i++){
    await page.keyboard.type("TAS001");
    await page.keyboard.press("Enter");
  }
  await page.keyboard.press("F8");
  await page.locator(".payment-options summary").click();
  await page.locator("#pos-discount").fill("1000");
  await page.locator("#pos-note").fill("Pulih");
  await page.keyboard.press("Escape");
  await page.locator("#cart-saved").filter({hasText:"tersimpan otomatis"}).waitFor();
  await restartAfterKill();
  await waitScanner();
  assert.equal(await page.locator("[data-qty]").inputValue(),"2");
  assert.equal(await page.locator("#pos-note").inputValue(),"Pulih");
  assert.equal(await page.locator("#pos-discount").inputValue(),"1000");
  assert.equal(await balance(),stockStart);
  assert.equal((await run("listSales",{})).length,orderCount);
  console.log("0.1.14 force kill before payment: cart, note, discount and quantity restored");
  const live=await run("activeCart",{action:"read"});
  const interruptedId=crypto.randomUUID();
  await run("savePendingCheckout",{clientTxId:interruptedId,payload:{
    clientTxId:interruptedId,cashSessionId:(await run("getCashSession")).id,
    paymentMethodId:(await run("getPosPaymentMethods")).find(m=>m.type==="cash").id,
    lines:live.lines,discount:live.discount,tendered:25000
  }});
  await restartAfterKill();
  await page.locator("#pos-cancel-recovery").waitFor();
  assert.equal((await run("listSales",{})).length,orderCount);
  assert.equal(await balance(),stockStart);
  await run("cancelPendingCheckout",{clientTxId:interruptedId});
  await page.reload();
  await waitScanner();
  await app.evaluate(({BrowserWindow})=>{BrowserWindow.getAllWindows()[0].webContents.print=()=>{};});
  await page.keyboard.press("F8");
  await page.locator("#pos-tendered").fill("25000");
  await page.locator("#pos-tendered").press("Enter");
  await page.locator("#receipt-return").waitFor();
  const confirmed=await run("getPendingCheckout");
  assert.equal(confirmed.receipt.total,23000);
  await restartAfterKill();
  await page.locator("#recovery-copy").waitFor();
  assert.ok((await page.locator("#app").textContent()).includes(confirmed.receipt.invoice));
  assert.equal((await run("checkoutPos",confirmed.payload)).saleId,confirmed.receipt.id);
  assert.equal(await run("activeCart",{action:"read"}),null);
  await page.locator("#receipt-return").click();
  await waitScanner();
  assert.equal(await page.locator("[data-qty]").count(),0);
  assert.equal(await run("getPendingCheckout"),null);
  assert.equal((await run("listSales",{})).length,orderCount+1);
  assert.equal(await balance(),stockStart-2000);
  assert.equal((await run("closeCashSession",{cashSessionId:(await run("getCashSession")).id,countedCash:23000})).expectedCash,23000);
  console.log("0.1.14 force kill before commit and during print: no automatic charge, one invoice, cash and stock OK");
  assert.deepEqual(uiErrors,[]);
  console.log("0.1.14 LAN cart checkout, restart, paid status and duplicate protection OK");
  console.log("0.1.14 installed UI: role, staff login, sequential scans, F8 focus, insufficient cash, Enter, print and stock OK");
} catch (error) {
  console.error("Installed UI failure",uiErrors,await page.locator("h1,#pos-payment-message,#cart-saved,#pos-message,#cash-message").allTextContents().catch(()=>[]));
  throw error;
} finally {
  if(app.process().exitCode===null && !app.process().killed)await app.close();
}
// SIGKILL skips Electron's normal Playwright transport teardown. After the
// final clean shutdown, stop the disposable test harness and its orphaned
// transport handles so the separate full-day simulation can start.
await new Promise(resolve=>process.stdout.write("Recovery harness finished after clean shutdown\n",resolve));
process.exit(process.exitCode ?? 0);
