import { expect, test, type Page } from "@playwright/test";

const email = process.env.E2E_OWNER_EMAIL;
const password = process.env.E2E_OWNER_PASSWORD;

test.skip(!email || !password, "Set E2E_OWNER_EMAIL and E2E_OWNER_PASSWORD to run the sales E2E flow");

async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email!);
  await page.getByLabel("Password").fill(password!);
  await page.getByRole("button", { name: "Masuk" }).click();
  await page.waitForURL(/\/(dashboard|pos|products)/);
}

test("owner creates a product, sells it in POS with cash and sees it in history", async ({ page }) => {
  const sku = `E2E-${Date.now()}`;
  const name = `Produk E2E ${sku}`;
  await login(page);

  // 1. Create product with initial stock
  await page.goto("/products/new");
  await page.getByLabel("Nama produk").fill(name);
  await page.getByLabel("SKU").fill(sku);
  await page.getByLabel("Harga modal").fill("6000");
  await page.getByLabel("Harga jual").fill("10000");
  await page.getByLabel("Stok awal").fill("5");
  await page.getByRole("button", { name: "Simpan" }).click();
  await page.waitForURL("**/products");

  // 2. Sell 2 pcs in POS
  await page.goto("/pos");
  await page.getByRole("button", { name: /Sinkron katalog/ }).click();
  await page.getByPlaceholder(/Cari produk/).fill(sku);
  await page.getByRole("button", { name: new RegExp(name) }).first().click();
  await page.getByRole("button", { name: "Tambah" }).first().click();

  const payButton = page.getByRole("button", { name: /Bayar/ });
  await expect(payButton).toContainText("20.000");
  await payButton.click();

  // cash 50.000 -> change 30.000
  await page.getByLabel(/Nominal Tunai/).fill("50000");
  await expect(page.getByText("Kembalian").first()).toBeVisible();
  await page.getByRole("button", { name: "Selesaikan transaksi" }).click();

  await expect(page.getByText("Transaksi berhasil")).toBeVisible();
  await expect(page.getByText("30.000").first()).toBeVisible();
  const invoice = await page.locator(".print-area").innerText();
  const match = /INV-[A-Z0-9-]+/.exec(invoice);
  expect(match).not.toBeNull();
  await page.getByRole("button", { name: "Transaksi baru" }).click();

  // 3. Sale is visible in history and stock decreased to 3
  await page.goto("/sales");
  await page.getByPlaceholder("Cari nomor nota").fill(match![0]);
  await expect(page.getByRole("link", { name: match![0] })).toBeVisible();

  await page.goto("/inventory");
  await page.getByPlaceholder("Cari produk / SKU").fill(sku);
  await expect(page.getByRole("row", { name: new RegExp(sku) })).toContainText("3");
});

test("unauthenticated users are redirected to login", async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("/pos");
  await expect(page).toHaveURL(/\/login\?next=%2Fpos/);
  await context.close();
});
