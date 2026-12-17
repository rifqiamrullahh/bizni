export {};

interface BizniAppVersion { version: string; platform: string }
interface BizniDatabaseStatus { ready: boolean; schemaVersion: number }
interface BizniDashboardSummary {
  todaySales: number; todayTransactions: number; activeProducts: number; lowStockVariants: number;
  recentSales: Array<{ invoiceNumber: string; grandTotal: number; createdAt: string; status: string }>;
}
interface BizniUser { id: string; username: string; fullName: string }
type BizniSession =
  | { authenticated: false }
  | { authenticated: true; user: BizniUser; businessName: string; branchName: string };
interface ProductVariant {
  id?: string | null; sku: string; name: string; costPrice: number; sellPrice: number;
  wholesalePrice: number | null; wholesaleMinQtyMilli: number | null; memberPrice: number | null;
  minStockMilli: number; barcode: string | null; barcodeFormat: string | null;
  stockMilli: number; status: "active" | "inactive";
}
interface ProductRow {
  id: string; name: string; description: string | null; categoryId: string | null; categoryName: string | null;
  brandId: string | null; unitId: string | null; trackStock: boolean; status: "active" | "inactive";
  variants: ProductVariant[];
}
interface ProductOptions {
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
    minStockMilli: number; barcode: string | null; barcodeFormat: string;
    initialStockMilli: number | null; status: "active" | "inactive";
  }>;
}
declare global {
  interface Window {
    bizni: {
      getVersion(): Promise<BizniAppVersion>;
      getDatabaseStatus(): Promise<BizniDatabaseStatus>;
      getSetupStatus(): Promise<{ initialized: boolean }>;
      getDashboardSummary(): Promise<BizniDashboardSummary>;
      listProducts(input: { search?: string; status?: "active" | "inactive" | "all" }): Promise<ProductRow[]>;
      getProduct(input: { productId: string }): Promise<ProductRow | null>;
      getProductOptions(): Promise<ProductOptions>;
      saveProduct(input: { product: ProductSaveInput }): Promise<{ id: string; created: boolean; variantsSaved: number }>;
      archiveProduct(input: { productId: string }): Promise<{ success: true }>;
      createBusiness(input: { businessName: string; ownerName: string; username: string; password: string; branchName: string }): Promise<{ success: true }>;
      login(input: { username: string; password: string }): Promise<{ success: true; user: BizniUser; businessName: string; branchName: string }>;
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
function moneyFormat(value: number): string {
  return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value);
}
function quantityFormat(valueMilli: number): string {
  return new Intl.NumberFormat("id-ID", { maximumFractionDigits: 3 }).format(valueMilli / 1000);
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
function renderSetup(): void {
  if (!appRoot) return;
  appRoot.innerHTML = `
    <p class="eyebrow">PERSIAPAN AWAL</p><h1>Mulai kelola usaha dengan Bizni.</h1>
    <p class="description">Buat profil usaha dan akun pemilik. Data disimpan di perangkat ini, tanpa perlu internet.</p>
    <form id="setup-form" class="panel">
      <label>Nama usaha<input name="businessName" required minlength="2" maxlength="120" autocomplete="organization" placeholder="Contoh: Toko Berkah" /></label>
      <label>Nama pemilik<input name="ownerName" required minlength="2" maxlength="120" autocomplete="name" /></label>
      <label>Username<input name="username" required minlength="3" maxlength="60" autocomplete="username" /></label>
      <label>Kata sandi<input name="password" type="password" required minlength="8" maxlength="256" autocomplete="new-password" /></label>
      <label>Nama cabang utama<input name="branchName" required minlength="2" maxlength="120" value="Toko Utama" /></label>
      <p id="form-message" class="message" role="alert"></p><button type="submit">Buat usaha</button>
    </form>`;
  document.querySelector<HTMLFormElement>("#setup-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement; const data = new FormData(form);
    const button = form.querySelector<HTMLButtonElement>("button");
    if (button) { button.disabled = true; button.textContent = "Menyiapkan…"; }
    try {
      await window.bizni.createBusiness({
        businessName: String(data.get("businessName") ?? ""), ownerName: String(data.get("ownerName") ?? ""),
        username: String(data.get("username") ?? ""), password: String(data.get("password") ?? ""),
        branchName: String(data.get("branchName") ?? ""),
      });
      renderLogin("Usaha berhasil dibuat. Silakan masuk menggunakan akun pemilik.");
    } catch (error) {
      showMessage(error instanceof Error ? error.message : "Setup usaha gagal.");
      if (button) { button.disabled = false; button.textContent = "Buat usaha"; }
    }
  });
}
function renderLogin(info = ""): void {
  if (!appRoot) return;
  appRoot.innerHTML = `
    <p class="eyebrow">MASUK KE BIZNI</p><h1>Selamat datang kembali.</h1>
    <p class="description">Masuk menggunakan akun lokal yang terdaftar di perangkat ini.</p>
    <form id="login-form" class="panel">
      <label>Username<input name="username" required minlength="3" maxlength="60" autocomplete="username" /></label>
      <label>Kata sandi<input name="password" type="password" required maxlength="256" autocomplete="current-password" /></label>
      <p id="form-message" class="message ${info ? "success" : ""}" role="status">${escapeHtml(info)}</p><button type="submit">Masuk</button>
    </form>`;
  document.querySelector<HTMLFormElement>("#login-form")?.addEventListener("submit", async (event) => {
    event.preventDefault(); const form = event.currentTarget as HTMLFormElement; const data = new FormData(form);
    const button = form.querySelector<HTMLButtonElement>("button");
    if (button) { button.disabled = true; button.textContent = "Memeriksa…"; }
    try {
      const result = await window.bizni.login({ username: String(data.get("username") ?? ""), password: String(data.get("password") ?? "") });
      await renderHome({ authenticated: true, user: result.user, businessName: result.businessName, branchName: result.branchName });
    } catch (error) {
      showMessage(error instanceof Error ? error.message : "Login gagal.");
      if (button) { button.disabled = false; button.textContent = "Masuk"; }
    }
  });
}
async function renderHome(session: Extract<BizniSession, { authenticated: true }>): Promise<void> {
  if (!appRoot) return;
  appRoot.innerHTML = `
    <div class="page-heading"><div><p class="eyebrow">DASHBOARD USAHA</p><h1>Halo, ${escapeHtml(session.user.fullName)}.</h1>
    <p class="description">${escapeHtml(session.businessName)} · ${escapeHtml(session.branchName)}</p></div>
    <div class="heading-actions"><button id="products-button" type="button">Kelola produk</button><button id="logout-button" class="secondary" type="button">Keluar</button></div></div>
    <section class="stats-grid" aria-label="Ringkasan usaha">
      <article class="stat-card"><span>Penjualan hari ini</span><strong id="today-sales">Memuat…</strong></article>
      <article class="stat-card"><span>Transaksi hari ini</span><strong id="today-transactions">—</strong></article>
      <article class="stat-card"><span>Produk aktif</span><strong id="active-products">—</strong></article>
      <article class="stat-card"><span>Varian stok menipis</span><strong id="low-stock">—</strong></article>
    </section>
    <section class="panel recent-panel"><div class="section-heading"><div><p class="eyebrow">AKTIVITAS</p><h2>Transaksi terbaru</h2></div></div><div id="recent-sales"><p class="muted">Memuat transaksi…</p></div></section>
    <div class="dashboard-footer"><span>Data tersimpan di perangkat ini.</span></div>`;
  document.querySelector<HTMLButtonElement>("#products-button")?.addEventListener("click", () => void renderProducts(session));
  document.querySelector<HTMLButtonElement>("#logout-button")?.addEventListener("click", async () => { await window.bizni.logout(); renderLogin(); });
  try {
    const summary = await window.bizni.getDashboardSummary(); const number = new Intl.NumberFormat("id-ID");
    const setText = (id: string, value: string) => { const el = document.getElementById(id); if (el) el.textContent = value; };
    setText("today-sales", moneyFormat(summary.todaySales)); setText("today-transactions", number.format(summary.todayTransactions));
    setText("active-products", number.format(summary.activeProducts)); setText("low-stock", number.format(summary.lowStockVariants));
    const recent = document.getElementById("recent-sales");
    if (recent) recent.innerHTML = summary.recentSales.length
      ? `<div class="sales-list">${summary.recentSales.map(sale => `<div class="sale-row"><div><strong>${escapeHtml(sale.invoiceNumber)}</strong><span>${escapeHtml(new Date(sale.createdAt).toLocaleString("id-ID"))}</span></div><strong>${moneyFormat(sale.grandTotal)}</strong></div>`).join("")}</div>`
      : '<p class="muted">Belum ada transaksi. Penjualan yang tercatat akan muncul di sini.</p>';
  } catch (error) {
    const recent = document.getElementById("recent-sales");
    if (recent) recent.textContent = error instanceof Error ? error.message : "Ringkasan belum dapat dimuat.";
  }
}
async function renderProducts(session: Extract<BizniSession, { authenticated: true }>, search = ""): Promise<void> {
  if (!appRoot) return;
  appRoot.innerHTML = `
    <div class="page-heading"><div><p class="eyebrow">KATALOG</p><h1>Produk</h1><p class="description">Kelola produk, varian, harga, barcode, dan stok awal.</p></div>
    <div class="heading-actions"><button id="new-product" type="button">+ Tambah produk</button><button id="back-dashboard" class="secondary" type="button">Dashboard</button></div></div>
    <form id="product-search" class="search-bar"><input name="search" value="${escapeHtml(search)}" placeholder="Cari nama produk atau SKU…" /><button type="submit">Cari</button></form>
    <div id="product-list" class="product-list"><p class="muted">Memuat produk…</p></div>`;
  document.querySelector<HTMLButtonElement>("#back-dashboard")?.addEventListener("click", () => void renderHome(session));
  document.querySelector<HTMLButtonElement>("#new-product")?.addEventListener("click", () => void renderProductForm(session));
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
        <div class="row-actions"><button class="secondary small" data-edit="${product.id}" type="button">Edit</button><button class="danger small" data-archive="${product.id}" type="button">Arsipkan</button></div></article>`;
    }).join("");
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
      <label>Minimal grosir (qty)<input data-field="wholesaleMinQty" type="number" min="0" step="0.001" value="${variant.wholesaleMinQtyMilli == null ? "" : quantityFormat(variant.wholesaleMinQtyMilli)}" /></label>
      <label>Harga member (Rp)<input data-field="memberPrice" type="number" min="0" step="1" value="${val(variant.memberPrice)}" /></label>
      <label>Minimal stok (qty)<input data-field="minStock" type="number" min="0" step="0.001" value="${quantityFormat(variant.minStockMilli ?? 0)}" /></label>
      <label>Barcode<input data-field="barcode" maxlength="64" value="${escapeHtml(val(variant.barcode))}" /></label>
      <label>Format barcode<select data-field="barcodeFormat">${["CODE128","CODE39","EAN13","EAN8","UPC"].map(format => `<option value="${format}" ${(variant.barcodeFormat ?? "CODE128") === format ? "selected" : ""}>${format}</option>`).join("")}</select></label>
      <label>Stok awal (qty)<input data-field="initialStock" type="number" min="0" step="0.001" value="${variant.initialStockMilli == null ? "" : quantityFormat(variant.initialStockMilli)}" /></label>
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
      variantList?.insertAdjacentHTML("beforeend", variantCard({ sku: "SKU-" + Date.now().toString(36).toUpperCase(), costPrice: 0, sellPrice: 0 }, count));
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
            barcode: field("barcode") || null, barcodeFormat: field("barcodeFormat"),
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
async function initialize(): Promise<void> {
  try {
    const [appVersion, database] = await Promise.all([window.bizni.getVersion(), window.bizni.getDatabaseStatus()]);
    if (version) version.textContent = `Versi ${appVersion.version} · ${appVersion.platform} · SQLite ${database.schemaVersion}`;
    if (!database.ready) { if (appRoot) appRoot.innerHTML = '<h1>Database belum siap.</h1><p class="description">Periksa log aplikasi sebelum melanjutkan.</p>'; return; }
    const setup = await window.bizni.getSetupStatus();
    if (!setup.initialized) { renderSetup(); return; }
    const session = await window.bizni.getSession();
    if (session.authenticated) await renderHome(session); else renderLogin();
  } catch {
    if (appRoot) appRoot.innerHTML = '<h1>Tidak dapat memulai Bizni.</h1><p class="description">Jembatan aplikasi atau database lokal gagal diinisialisasi.</p>';
  }
}
void initialize();
