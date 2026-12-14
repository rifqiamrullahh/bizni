#!/usr/bin/env node
/**
 * Manual subscription billing operator tool.
 *
 * This is the ONLY supported way to verify a manual transfer and extend a
 * subscription. It talks to Supabase with the service-role key, so run it from
 * a trusted machine and never ship the key to the browser.
 *
 * Usage (the env file must contain NEXT_PUBLIC_SUPABASE_URL and
 * SUPABASE_SERVICE_ROLE_KEY):
 *
 *   node --env-file=.env.local scripts/billing.mjs list
 *   node --env-file=.env.local scripts/billing.mjs list all
 *   node --env-file=.env.local scripts/billing.mjs mark-paid <payment-id>
 *   node --env-file=.env.local scripts/billing.mjs mark-paid <payment-id> --force
 *   node --env-file=.env.local scripts/billing.mjs reconcile
 *   node --env-file=.env.local scripts/billing.mjs reconcile --force
 *
 * Since B3.3 the script never writes tables directly: every decision is sent
 * to `public.verify_manual_payment`, which locks the subscription row and
 * applies the period atomically. `mark-paid` refuses to run twice for the same
 * payment (an already-applied row is a no-op). If the process dies mid-run,
 * run `reconcile`, which is idempotent because it only fills `applied_at`.
 *
 * `--force` is required to reactivate a tenant that is deliberately
 * `suspended` or `canceled`; without it, reconcile and mark-paid skip those
 * tenants and leave their plan/cancel_at untouched.
 */
import { createClient } from "@supabase/supabase-js";
import { createBillingOperator, isPaymentApplied } from "./billing-core.mjs";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey) {
  console.error("Set NEXT_PUBLIC_SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY (lihat .env.example).");
  console.error("Contoh: node --env-file=.env.local scripts/billing.mjs list");
  process.exit(1);
}

const supabase = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
const rupiah = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });
const operatorName = process.env.BILLING_OPERATOR || process.env.USERNAME || process.env.USER || "operator";
const billing = createBillingOperator({ client: supabase, operator: operatorName });

function planName(value) {
  const row = Array.isArray(value) ? value[0] : value;
  return row?.name ?? "—";
}

function tenantName(value) {
  const row = Array.isArray(value) ? value[0] : value;
  return row?.name ?? "—";
}

function statusLabel(status) {
  if (status === "canceled") return "dibatalkan";
  if (status === "suspended") return "ditangguhkan";
  return status ?? "tidak diketahui";
}

async function commandList(statusArg = "pending") {
  let query = supabase
    .from("subscription_payments")
    .select("id, provider_reference, amount, status, period_months, created_at, paid_at, raw_payload, tenants(name), plans(name)")
    .eq("provider", "manual")
    .order("created_at", { ascending: true })
    .limit(100);
  if (statusArg !== "all") query = query.eq("status", statusArg);

  const { data, error } = await query;
  if (error) throw error;
  if (!data || data.length === 0) {
    console.log(`Tidak ada permintaan pembayaran berstatus "${statusArg}".`);
    return;
  }
  console.log(`\n${data.length} permintaan manual (status: ${statusArg})\n`);
  for (const row of data) {
    const applied = isPaymentApplied(row.raw_payload);
    const needsAction = row.status === "pending" || (row.status === "paid" && !applied);
    const statusText = row.status === "paid" && !applied ? "Dibayar — menunggu aktivasi" : row.status;
    console.log(
      [
        row.provider_reference,
        `[${statusText}]`,
        tenantName(row.tenants),
        planName(row.plans),
        `${row.period_months} bln`,
        rupiah.format(row.amount),
        `dibuat ${row.created_at.slice(0, 16).replace("T", " ")}`,
        needsAction ? `id: ${row.id}` : "",
      ]
        .filter(Boolean)
        .join(" · "),
    );
  }
  console.log("\nVerifikasi: node --env-file=.env.local scripts/billing.mjs mark-paid <id>\n");
}

async function markPaid(id, { force = false } = {}) {
  if (!id) {
    console.error("Sebutkan id permintaan. Lihat daftar: node --env-file=.env.local scripts/billing.mjs list");
    process.exit(1);
  }
  const result = await billing.markPaid(id, { force });

  if (result.kind === "not_found") {
    console.error(`Permintaan ${id} tidak ditemukan.`);
    process.exit(1);
  }
  if (result.kind === "wrong_provider") {
    console.error(`Permintaan ini berasal dari ${result.payment.provider}, bukan transfer manual.`);
    process.exit(1);
  }
  if (result.kind === "already_applied") {
    if (result.recoveredCount > 0) {
      console.log(
        `Permintaan ${result.payment.provider_reference} sudah diterapkan. ${result.recoveredCount} pembayaran tertunda lain ikut diterapkan.`,
      );
    } else {
      console.log(`Permintaan ${result.payment.provider_reference} sudah dibayar dan sudah diterapkan. Tidak ada perubahan.`);
    }
    return;
  }
  if (result.kind === "invalid_snapshot") {
    console.error(
      `Permintaan ${result.payment.provider_reference} tidak dapat diverifikasi: ${result.message ?? "snapshot tidak lengkap"}.\n` +
        `Perbaiki data permintaan terlebih dahulu; tidak ada perubahan yang dilakukan.`,
    );
    process.exit(1);
  }
  if (result.kind === "inactive_tenant") {
    console.error(
      `Langganan toko berstatus ${statusLabel(result.subscription.status)}. Perpanjangan otomatis tidak dijalankan.\n` +
        `Gunakan --force hanya jika operator memang bermaksud mengaktifkan kembali tenant ini secara sadar.`,
    );
    process.exit(1);
  }

  const payment = result.payment;
  console.log(result.kind === "recovered" ? "\nPembayaran yang tertunda dilanjutkan." : "\nPembayaran diverifikasi.");
  console.log(`  Toko      : ${tenantName(payment.tenants)}`);
  console.log(`  Kode      : ${payment.provider_reference}`);
  console.log(`  Paket     : ${planName(payment.plans)} · ${payment.period_months} bulan`);
  console.log(`  Jumlah    : ${rupiah.format(payment.amount)}`);
  console.log(`  Aktif s/d : ${result.finalEnd}`);
  console.log(`  Operator  : ${operatorName}`);
  if (result.recoveredCount > 0) {
    console.log(`  Recovery  : ${result.recoveredCount} pembayaran tertunda ikut diterapkan`);
  }
  if (result.forced) {
    console.log(`  Catatan   : DIAKTIFKAN DENGAN --force (tenant sebelumnya berstatus nonaktif)`);
  }
  console.log("");
}

async function reconcile({ force = false } = {}) {
  const { applied, skipped } = await billing.reconcile({ force });

  if (applied.length === 0 && skipped.length === 0) {
    console.log("Semua pembayaran lunas sudah diterapkan.");
    return;
  }
  for (const item of applied) {
    const forcedTag = item.forced ? " [FORCE REACTIVATED]" : "";
    console.log(`Diterapkan: ${item.payment.provider_reference} (${tenantName(item.payment.tenants)}) s/d ${item.finalEnd}${forcedTag}`);
  }
  for (const item of skipped) {
    if (item.reason === "legacy") {
      console.log(
        `Dilewati: ${item.payment.provider_reference} (${tenantName(item.payment.tenants)}) — bukan permintaan dari halaman Langganan; periksa manual.`,
      );
    } else if (item.reason === "already_applied") {
      console.log(
        `Dilewati: ${item.payment.provider_reference} (${tenantName(item.payment.tenants)}) — sudah diterapkan oleh proses lain.`,
      );
    } else if (item.reason === "invalid") {
      console.log(
        `Dilewati: ${item.payment.provider_reference} (${tenantName(item.payment.tenants)}) — data tidak valid: ${item.message ?? "snapshot tidak lengkap"}.`,
      );
    } else {
      console.log(
        `Dilewati: ${item.payment.provider_reference} (${tenantName(item.payment.tenants)}) — langganan ${statusLabel(item.subscription?.status)}. ` +
          `Paket/status tidak diubah. Gunakan --force hanya jika operator memang ingin mengaktifkan kembali.`,
      );
    }
  }
  console.log(`\n${applied.length} pembayaran diterapkan, ${skipped.length} dilewati.\n`);
}

const [command, arg, ...flags] = process.argv.slice(2);
const force = flags.includes("--force");

try {
  if (command === "list") await commandList(arg ?? "pending");
  else if (command === "mark-paid") await markPaid(arg, { force });
  else if (command === "reconcile") await reconcile({ force });
  else {
    console.log("Perintah: list [status|all] | mark-paid <id> [--force] | reconcile [--force]");
    process.exitCode = command ? 1 : 0;
  }
} catch (error) {
  console.error("Gagal:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
