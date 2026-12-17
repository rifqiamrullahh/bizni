export {};

interface BizniAppVersion { version: string; platform: string }
interface BizniDatabaseStatus { ready: boolean; schemaVersion: number }
interface BizniDashboardSummary {
  todaySales: number; todayTransactions: number; activeProducts: number;
  lowStockVariants: number;
  recentSales: Array<{ invoiceNumber: string; grandTotal: number; createdAt: string; status: string }>;
}
interface BizniUser { id: string; username: string; fullName: string }
type BizniSession =
  | { authenticated: false }
  | { authenticated: true; user: BizniUser; businessName: string; branchName: string };

declare global {
  interface Window {
    bizni: {
      getVersion(): Promise<BizniAppVersion>;
      getDatabaseStatus(): Promise<BizniDatabaseStatus>;
      getSetupStatus(): Promise<{ initialized: boolean }>;
      getDashboardSummary(): Promise<BizniDashboardSummary>;
      createBusiness(input: { businessName: string; ownerName: string; username: string; password: string; branchName: string }): Promise<{ success: true }>;
      login(input: { username: string; password: string }): Promise<{ success: true; user: BizniUser; businessName: string; branchName: string }>;
      logout(): Promise<{ success: true }>;
      getSession(): Promise<BizniSession>;
    };
  }
}

const appRoot = document.querySelector<HTMLElement>("#app");
const version = document.querySelector<HTMLElement>("#version");

function showMessage(message: string, kind: "error" | "success" = "error"): void {
  const element = document.querySelector<HTMLElement>("#form-message");
  if (element) {
    element.textContent = message;
    element.className = `message ${kind}`;
  }
}
function renderSetup(): void {
  if (!appRoot) return;
  appRoot.innerHTML = `
    <p class="eyebrow">PERSIAPAN AWAL</p>
    <h1>Mulai kelola usaha dengan Bizni.</h1>
    <p class="description">Buat profil usaha dan akun pemilik. Data disimpan di perangkat ini, tanpa perlu internet.</p>
    <form id="setup-form" class="panel">
      <label>Nama usaha<input name="businessName" required minlength="2" maxlength="120" autocomplete="organization" placeholder="Contoh: Toko Berkah" /></label>
      <label>Nama pemilik<input name="ownerName" required minlength="2" maxlength="120" autocomplete="name" /></label>
      <label>Username<input name="username" required minlength="3" maxlength="60" autocomplete="username" /></label>
      <label>Kata sandi<input name="password" type="password" required minlength="8" maxlength="256" autocomplete="new-password" /></label>
      <label>Nama cabang utama<input name="branchName" required minlength="2" maxlength="120" value="Toko Utama" /></label>
      <p id="form-message" class="message" role="alert"></p>
      <button type="submit">Buat usaha</button>
    </form>`;
  document.querySelector<HTMLFormElement>("#setup-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const data = new FormData(form);
    const button = form.querySelector<HTMLButtonElement>("button");
    if (button) { button.disabled = true; button.textContent = "Menyiapkan…"; }
    try {
      await window.bizni.createBusiness({
        businessName: String(data.get("businessName") ?? ""),
        ownerName: String(data.get("ownerName") ?? ""),
        username: String(data.get("username") ?? ""),
        password: String(data.get("password") ?? ""),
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
    <p class="eyebrow">MASUK KE BIZNI</p>
    <h1>Selamat datang kembali.</h1>
    <p class="description">Masuk menggunakan akun lokal yang terdaftar di perangkat ini.</p>
    <form id="login-form" class="panel">
      <label>Username<input name="username" required minlength="3" maxlength="60" autocomplete="username" /></label>
      <label>Kata sandi<input name="password" type="password" required maxlength="256" autocomplete="current-password" /></label>
      <p id="form-message" class="message ${info ? "success" : ""}" role="status">${info}</p>
      <button type="submit">Masuk</button>
    </form>`;
  document.querySelector<HTMLFormElement>("#login-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const data = new FormData(form);
    const button = form.querySelector<HTMLButtonElement>("button");
    if (button) { button.disabled = true; button.textContent = "Memeriksa…"; }
    try {
      const result = await window.bizni.login({
        username: String(data.get("username") ?? ""),
        password: String(data.get("password") ?? ""),
      });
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
    <p class="eyebrow">DASHBOARD USAHA</p>
    <h1>Halo, ${escapeHtml(session.user.fullName)}.</h1>
    <p class="description">${escapeHtml(session.businessName)} · ${escapeHtml(session.branchName)}</p>
    <section class="stats-grid" aria-label="Ringkasan usaha">
      <article class="stat-card"><span>Penjualan hari ini</span><strong id="today-sales">Memuat…</strong></article>
      <article class="stat-card"><span>Transaksi hari ini</span><strong id="today-transactions">—</strong></article>
      <article class="stat-card"><span>Produk aktif</span><strong id="active-products">—</strong></article>
      <article class="stat-card"><span>Varian stok menipis</span><strong id="low-stock">—</strong></article>
    </section>
    <section class="panel recent-panel">
      <div class="section-heading"><div><p class="eyebrow">AKTIVITAS</p><h2>Transaksi terbaru</h2></div></div>
      <div id="recent-sales"><p class="muted">Memuat transaksi…</p></div>
    </section>
    <div class="dashboard-footer"><span>Data tersimpan di perangkat ini.</span><button id="logout-button" class="secondary" type="button">Keluar</button></div>`;
  document.querySelector<HTMLButtonElement>("#logout-button")?.addEventListener("click", async () => {
    await window.bizni.logout();
    renderLogin();
  });
  try {
    const summary = await window.bizni.getDashboardSummary();
    const money = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });
    const number = new Intl.NumberFormat("id-ID");
    const setText = (id: string, value: string) => {
      const element = document.getElementById(id);
      if (element) element.textContent = value;
    };
    setText("today-sales", money.format(summary.todaySales));
    setText("today-transactions", number.format(summary.todayTransactions));
    setText("active-products", number.format(summary.activeProducts));
    setText("low-stock", number.format(summary.lowStockVariants));
    const recent = document.getElementById("recent-sales");
    if (recent) {
      recent.innerHTML = summary.recentSales.length
        ? `<div class="sales-list">${summary.recentSales.map(sale => `
          <div class="sale-row">
            <div><strong>${escapeHtml(sale.invoiceNumber)}</strong><span>${escapeHtml(new Date(sale.createdAt).toLocaleString("id-ID"))}</span></div>
            <strong>${money.format(sale.grandTotal)}</strong>
          </div>`).join("")}</div>`
        : '<p class="muted">Belum ada transaksi. Penjualan yang tercatat akan muncul di sini.</p>';
    }
  } catch (error) {
    const recent = document.getElementById("recent-sales");
    if (recent) recent.textContent = error instanceof Error ? error.message : "Ringkasan belum dapat dimuat.";
  }
}
function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character] ?? character);
}
async function initialize(): Promise<void> {
  try {
    const [appVersion, database] = await Promise.all([
      window.bizni.getVersion(), window.bizni.getDatabaseStatus(),
    ]);
    if (version) version.textContent = `Versi ${appVersion.version} · ${appVersion.platform} · SQLite ${database.schemaVersion}`;
    if (!database.ready) {
      if (appRoot) appRoot.innerHTML = '<h1>Database belum siap.</h1><p class="description">Periksa log aplikasi sebelum melanjutkan.</p>';
      return;
    }
    const setup = await window.bizni.getSetupStatus();
    if (!setup.initialized) { renderSetup(); return; }
    const session = await window.bizni.getSession();
    if (session.authenticated) await renderHome(session);
    else renderLogin();
  } catch {
    if (appRoot) appRoot.innerHTML = '<h1>Tidak dapat memulai Bizni.</h1><p class="description">Jembatan aplikasi atau database lokal gagal diinisialisasi.</p>';
  }
}
void initialize();
