import { describe, expect, it } from "vitest";
import { addMonthsUtc, createBillingOperator, isPaymentApplied, nextPeriodEnd } from "./billing-core.mjs";

const NOW = new Date("2026-12-12T00:00:00.000Z");
const NOW_ISO = NOW.toISOString();
const PERIOD_END = "2027-01-12T00:00:00.000Z";
const PLAN_ID = "22222222-2222-4222-8222-222222222222";

// ===========================================================================
// Reference implementation of public.verify_manual_payment over an in-memory
// state. The SQL migration is the authority; this double mirrors its documented
// contract so the CLI client can be tested without PostgreSQL.
// ===========================================================================
function snapshot(raw) {
  const norm = (key) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const value = raw[key];
    if (value === null || value === undefined) return null;
    const text = typeof value === "object" ? JSON.stringify(value) : String(value).trim();
    if (!text || text.toLowerCase() === "null" || text.toLowerCase() === "undefined") return null;
    return text;
  };

  const ts = (text) => {
    if (!text) return null;
    if (!/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(\.\d{1,9})?(Z|[+-]\d{2}(:?\d{2})?)$/i.test(text)) return null;
    const ms = Date.parse(text);
    return Number.isNaN(ms) ? null : new Date(ms).toISOString();
  };
  const bigint = (text) => (text && /^\d{1,18}$/.test(text) ? Number(text) : null);
  const int = (text) => (text && /^\d{1,6}$/.test(text) ? Number(text) : null);
  const uuid = (text) =>
    text && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(text) ? text.toLowerCase() : null;

  const at = norm("applied_at");
  const end = norm("applied_period_end");
  const amount = norm("total_amount");
  const price = norm("price_monthly");
  const months = norm("months");
  const planId = norm("plan_id");
  const requestedBy = norm("requested_by");
  const planCode = norm("plan_code");
  const cycle = norm("billing_cycle");
  const source = norm("source");

  const state = (text, parsed) => (text === null ? "absent" : parsed === null ? "invalid" : "valid");
  const bad = [];
  let missing = 0;
  const track = (text, parsed, name) => {
    if (text === null) missing += 1;
    else if (parsed === null) bad.push(name);
  };

  const result = {
    is_object: Boolean(raw) && typeof raw === "object" && !Array.isArray(raw),
    at_state: state(at, ts(at)),
    at_ts: ts(at),
    end_state: state(end, ts(end)),
    end_ts: ts(end),
    amount_state: state(amount, bigint(amount)),
    amount: bigint(amount),
    price_state: state(price, bigint(price)),
    price: bigint(price),
    months_state: state(months, int(months)),
    months: int(months),
    plan_id_state: state(planId, uuid(planId)),
    plan_id: uuid(planId),
    req_by_state: state(requestedBy, uuid(requestedBy)),
    plan_code: planCode,
    cycle,
    source,
  };

  track(amount, result.amount, "total_amount");
  track(price, result.price, "price_monthly");
  track(months, result.months, "months");
  track(planId, result.plan_id, "plan_id");
  track(requestedBy, uuid(requestedBy), "requested_by");
  if (planCode === null) missing += 1;
  if (cycle === null) missing += 1;
  else if (cycle !== "monthly") bad.push("billing_cycle");
  if (source === null) missing += 1;
  else if (source !== "langganan") bad.push("source");

  result.tier2_missing = missing;
  result.tier2_invalid = bad.join(",");
  return result;
}

function sqlError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function createBillingServer(state, now = () => NOW) {
  const at = (value) => (value ? Date.parse(value) : Number.NaN);

  function verify(paymentId, operator, force) {
    const nowIso = new Date(now()).toISOString();
    const payment = state.payments.find((row) => row.id === paymentId);
    if (!payment) throw sqlError("22023", "Pembayaran tidak ditemukan");

    const tenantId = payment.tenant_id;
    const sub = state.subscriptions.find((row) => row.tenant_id === tenantId);
    if (!sub) throw sqlError("22023", "Langganan tenant tidak ada");
    if (payment.provider !== "manual") throw sqlError("22023", "Bukan pembayaran manual");
    if (payment.subscription_id !== sub.id) throw sqlError("22023", "Bukan milik subscription tenant ini");
    if (!["pending", "paid"].includes(payment.status)) throw sqlError("22023", "Status tidak dapat diverifikasi");

    const before = sub.current_period_end;
    let run = before;
    const ids = [];
    const ends = [];
    let forced = false;
    let processed = false;
    let done = false;

    const paidRows = state.payments
      .filter((row) => row.tenant_id === tenantId && row.provider === "manual" && row.status === "paid")
      .sort((a, b) => at(a.paid_at) - at(b.paid_at) || at(a.created_at) - at(b.created_at) || (a.id < b.id ? -1 : 1));

    for (const row of paidRows) {
      if (!row.paid_at) throw sqlError("22023", "paid tanpa paid_at");
      const fields = snapshot(row.raw_payload);
      if (!fields.is_object) throw sqlError("22023", "tanpa raw_payload object");
      if (fields.end_state === "absent") throw sqlError("22023", "tanpa applied_period_end");
      if (fields.end_state === "invalid") throw sqlError("22023", "applied_period_end tidak valid");
      if (fields.at_state === "invalid") throw sqlError("22023", "applied_at tidak valid");
      if (at(fields.end_ts) <= at(row.paid_at)) throw sqlError("22023", "end <= paid_at");

      const plan = state.plans.find((p) => p.id === row.plan_id);
      if (!plan) throw sqlError("22023", "Plan tidak ditemukan");

      if (at(fields.end_ts) > at(run)) run = fields.end_ts;

      if (fields.at_state === "valid") {
        if (row.id === paymentId) done = true;
        continue;
      }

      if (fields.tier2_invalid !== "") throw sqlError("22023", `Snapshot tidak valid: ${fields.tier2_invalid}`);
      if (fields.tier2_missing > 0) throw sqlError("22023", `Snapshot tidak lengkap (${fields.tier2_missing} dari 8)`);
      if (fields.amount === null || fields.price === null || fields.months === null || fields.plan_id === null) {
        throw sqlError("22023", "Snapshot tidak lengkap");
      }
      if (fields.amount <= 0 || fields.amount !== row.amount) throw sqlError("22023", "amount mismatch");
      if (fields.price <= 0) throw sqlError("22023", "price tidak positif");
      if (fields.months < 1 || fields.months > 12 || fields.months !== row.period_months) {
        throw sqlError("22023", "months mismatch");
      }
      if (fields.amount !== fields.price * fields.months) throw sqlError("22023", "amount bukan price x months");
      if (fields.plan_id !== row.plan_id) throw sqlError("22023", "plan_id mismatch");
      if (fields.plan_code !== plan.code) throw sqlError("22023", "plan_code mismatch");
      if (fields.cycle !== "monthly") throw sqlError("22023", "cycle invalid");
      if (fields.source !== "langganan") throw sqlError("22023", "source invalid");

      ids.push(row.id);
      ends.push(fields.end_ts);
      if (row.id === paymentId) processed = true;
    }

    if ((ids.length > 0 || payment.status === "pending") && ["suspended", "canceled"].includes(sub.status)) {
      if (force !== true) throw sqlError("P0004", `Tenant berstatus ${sub.status}`);
      forced = true;
    }

    const final = run;
    if (ids.length > 0 && (at(final) > at(before) || forced)) {
      sub.current_period_end = final;
      if (forced) {
        sub.status = "active";
        sub.cancel_at = null;
      }
    }

    ids.forEach((id, index) => {
      const row = state.payments.find((p) => p.id === id);
      const payload = {
        ...(row.raw_payload ?? {}),
        applied_at: nowIso,
        recovered_at: nowIso,
        recovered_by: operator,
        recovered_status: "recovered",
        recovered_prior_subscription_end: before,
        ...(at(ends[index]) < at(before) ? { recovered_below_current_period_end: true } : {}),
        ...(forced ? { force_reactivated: true, force_reactivated_at: nowIso, force_by: operator } : {}),
      };
      row.raw_payload = payload;
    });

    const left = state.payments.filter(
      (row) => row.tenant_id === tenantId && row.provider === "manual" && row.status === "paid" && !isPaymentApplied(row.raw_payload),
    );
    if (left.length > 0) throw sqlError("40001", "paid belum applied");

    const seen = new Map();
    for (const row of state.payments) {
      if (row.tenant_id !== tenantId || row.provider !== "manual" || row.status !== "paid") continue;
      const fields = snapshot(row.raw_payload);
      if (fields.end_state !== "valid") continue;
      seen.set(fields.end_ts, (seen.get(fields.end_ts) ?? 0) + 1);
    }
    const identical = [...seen.values()].reduce((sum, count) => sum + (count - 1), 0);

    const base = {
      provider_reference: payment.provider_reference,
      forced,
      recovered_payment_count: ids.length,
      has_pending_prior_recoveries: false,
      identical_applied_end_pairs: identical,
    };
    if (processed) return { status: "recovered", final_end: final, ...base };
    if (done) return { status: "already_applied", final_end: final, ...base };

    if (payment.status === "pending") {
      const fields = snapshot(payment.raw_payload);
      if (!fields.is_object) throw sqlError("22023", "tanpa object");
      if (fields.at_state !== "absent" || fields.end_state !== "absent") {
        throw sqlError("22023", "pending sudah punya penanda applied");
      }
      if (fields.tier2_missing > 0 || fields.tier2_invalid !== "") {
        throw sqlError("22023", "Snapshot pending tidak lengkap/invalid");
      }
      const plan = state.plans.find((p) => p.id === payment.plan_id);
      if (!plan) throw sqlError("22023", "Plan tidak ditemukan");
      if (!payment.period_months || payment.period_months < 1 || payment.period_months > 12) {
        throw sqlError("22023", "period_months tidak valid");
      }
      if (
        fields.amount === null ||
        fields.price === null ||
        fields.months === null ||
        fields.plan_id === null
      ) {
        throw sqlError("22023", "Snapshot tidak lengkap");
      }
      if (
        fields.amount <= 0 ||
        fields.price <= 0 ||
        fields.months < 1 ||
        fields.months > 12 ||
        fields.amount !== fields.price * fields.months ||
        fields.amount !== payment.amount ||
        fields.months !== payment.period_months ||
        fields.plan_id !== payment.plan_id ||
        fields.plan_code !== plan.code ||
        fields.cycle !== "monthly" ||
        fields.source !== "langganan"
      ) {
        throw sqlError("22023", "Snapshot pending tidak konsisten");
      }

      const target = nextPeriodEnd(final, payment.period_months, now());
      sub.plan_id = payment.plan_id;
      sub.status = "active";
      sub.billing_cycle = "monthly";
      sub.current_period_start = at(final) < at(nowIso) ? nowIso : sub.current_period_start;
      sub.current_period_end = target;
      sub.cancel_at = null;

      payment.status = "paid";
      payment.paid_at = payment.paid_at ?? nowIso;
      payment.raw_payload = {
        ...(payment.raw_payload ?? {}),
        verified_at: nowIso,
        verified_by: operator,
        previous_period_end: final,
        applied_period_end: target,
        applied_at: nowIso,
        ...(forced ? { force_reactivated: true, force_reactivated_at: nowIso, force_by: operator } : {}),
      };
      return { status: "applied", final_end: target, ...base };
    }

    throw sqlError("22023", "Kondisi pembayaran tidak dikenal");
  }

  return { verify };
}

function createFakeClient(state, server) {
  const tables = { subscriptions: state.subscriptions, subscription_payments: state.payments };

  class Query {
    constructor(table) {
      this.table = table;
      this.filters = [];
      this.orderColumn = null;
      this.ascending = true;
    }
    select() {
      return this;
    }
    eq(column, value) {
      this.filters.push([column, value]);
      return this;
    }
    order(column, options = {}) {
      this.orderColumn = column;
      this.ascending = options.ascending !== false;
      return this;
    }
    limit() {
      return this;
    }
    update() {
      state.tableWrites += 1;
      throw new Error("billing operator tidak boleh menulis tabel langsung");
    }
    insert() {
      state.tableWrites += 1;
      throw new Error("billing operator tidak boleh menulis tabel langsung");
    }
    rows() {
      let rows = tables[this.table].filter((row) => this.filters.every(([column, value]) => (row[column] ?? null) === value));
      if (this.orderColumn) {
        const sign = this.ascending ? 1 : -1;
        rows = [...rows].sort((a, b) => sign * (Date.parse(a[this.orderColumn]) - Date.parse(b[this.orderColumn])));
      }
      return rows;
    }
    maybeSingle() {
      return Promise.resolve({ data: structuredClone(this.rows()[0] ?? null), error: null });
    }
    single() {
      const row = this.rows()[0];
      return Promise.resolve(
        row ? { data: structuredClone(row), error: null } : { data: null, error: { message: "row not found", code: "PGRST116" } },
      );
    }
    then(resolve, reject) {
      return Promise.resolve({ data: structuredClone(this.rows()), error: null }).then(resolve, reject);
    }
  }

  return {
    from: (table) => new Query(table),
    rpc: async (name, args) => {
      expect(name).toBe("verify_manual_payment");
      try {
        return { data: server.verify(args.p_payment_id, args.p_operator, args.p_force), error: null };
      } catch (error) {
        return { data: null, error: { code: error.code ?? "XX000", message: error.message } };
      }
    },
  };
}

function payment(overrides = {}) {
  return {
    id: "pay-a",
    tenant_id: "tenant-1",
    subscription_id: "sub-1",
    plan_id: PLAN_ID,
    amount: 249_000,
    status: "pending",
    provider: "manual",
    provider_reference: "BYN-261212-AAAAA",
    period_months: 1,
    paid_at: null,
    created_at: "2026-12-12T00:00:00.000Z",
    raw_payload: {
      source: "langganan",
      requested_by: "11111111-1111-4111-8111-111111111111",
      plan_id: PLAN_ID,
      plan_code: "pro",
      price_monthly: 249_000,
      total_amount: 249_000,
      months: 1,
      billing_cycle: "monthly",
    },
    tenants: { name: "Toko Sari" },
    plans: { name: "Pro", code: "pro" },
    ...overrides,
  };
}

function setup({ subscription = {}, payments = [], plans = null } = {}) {
  const state = {
    subscriptions: [
      {
        id: "sub-1",
        tenant_id: "tenant-1",
        plan_id: PLAN_ID,
        status: "active",
        current_period_start: "2026-12-12T00:00:00.000Z",
        current_period_end: PERIOD_END,
        cancel_at: null,
        billing_cycle: "monthly",
        ...subscription,
      },
    ],
    payments,
    plans: plans ?? [{ id: PLAN_ID, code: "pro", name: "Pro" }],
    tableWrites: 0,
  };
  const server = createBillingServer(state, () => NOW);
  const client = createFakeClient(state, server);
  const operator = createBillingOperator({ client, operator: "tester" });
  return { state, operator };
}

describe("billing operator (RPC client)", () => {
  it("applies a pending payment atomically and extends the period once", async () => {
    const { state, operator } = setup({ payments: [payment()] });

    const result = await operator.markPaid("pay-a");

    expect(result.kind).toBe("applied");
    expect(result.finalEnd).toBe("2027-02-12T00:00:00.000Z");
    expect(state.subscriptions[0].current_period_end).toBe("2027-02-12T00:00:00.000Z");
    expect(state.payments[0].status).toBe("paid");
    expect(state.payments[0].paid_at).toBe(NOW_ISO);
    expect(state.tableWrites).toBe(0);
  });

  it("is idempotent: a second mark-paid does not extend twice", async () => {
    const { state, operator } = setup({ payments: [payment()] });

    const first = await operator.markPaid("pay-a");
    const second = await operator.markPaid("pay-a");

    expect(first.kind).toBe("applied");
    expect(second.kind).toBe("already_applied");
    expect(state.subscriptions[0].current_period_end).toBe("2027-02-12T00:00:00.000Z");
  });

  it("preserves the verification trail in raw_payload", async () => {
    const { state, operator } = setup({ payments: [payment()] });

    await operator.markPaid("pay-a");

    const raw = state.payments[0].raw_payload;
    expect(raw.verified_at).toBe(NOW_ISO);
    expect(raw.verified_by).toBe("tester");
    expect(raw.previous_period_end).toBe(PERIOD_END);
    expect(raw.applied_period_end).toBe("2027-02-12T00:00:00.000Z");
    expect(raw.applied_at).toBe(NOW_ISO);
  });

  it("recovers a paid-but-not-applied payment without adding a period again", async () => {
    const { state, operator } = setup({
      subscription: { current_period_end: "2027-02-12T00:00:00.000Z" },
      payments: [
        payment({
          status: "paid",
          paid_at: "2026-12-12T00:00:00.000Z",
          raw_payload: {
            ...payment().raw_payload,
            applied_period_end: "2027-02-12T00:00:00.000Z",
          },
        }),
      ],
    });

    const result = await operator.markPaid("pay-a");

    expect(result.kind).toBe("recovered");
    expect(state.subscriptions[0].current_period_end).toBe("2027-02-12T00:00:00.000Z");
    expect(state.payments[0].raw_payload.applied_at).toBe(NOW_ISO);
  });

  it("applies two different payments without losing either period", async () => {
    const { state, operator } = setup({
      payments: [payment(), payment({ id: "pay-b", provider_reference: "BYN-261212-BBBBB" })],
    });

    const first = await operator.markPaid("pay-a");
    const second = await operator.markPaid("pay-b");

    expect(first.kind).toBe("applied");
    expect(second.kind).toBe("applied");
    expect(state.subscriptions[0].current_period_end).toBe("2027-03-12T00:00:00.000Z");
    expect(state.payments.every((row) => isPaymentApplied(row.raw_payload))).toBe(true);
  });

  it("never extends from a base below the greatest applied end", async () => {
    const { state, operator } = setup({
      subscription: { current_period_end: "2027-01-01T00:00:00.000Z" },
      payments: [
        payment({
          id: "pay-old",
          status: "paid",
          paid_at: "2026-12-12T00:00:00.000Z",
          raw_payload: {
            ...payment().raw_payload,
            applied_period_end: "2027-03-01T00:00:00.000Z",
            applied_at: "2026-12-12T00:00:00.000Z",
          },
        }),
        payment({ id: "pay-b", provider_reference: "BYN-261212-BBBBB" }),
      ],
    });

    await operator.markPaid("pay-b");

    expect(state.subscriptions[0].current_period_end).toBe("2027-04-01T00:00:00.000Z");
  });

  it("refuses a suspended tenant without force and keeps state untouched", async () => {
    const { state, operator } = setup({
      subscription: { status: "suspended", cancel_at: "2026-12-01T00:00:00.000Z" },
      payments: [payment()],
    });

    const refused = await operator.markPaid("pay-a");

    expect(refused.kind).toBe("inactive_tenant");
    expect(state.subscriptions[0].status).toBe("suspended");
    expect(state.subscriptions[0].current_period_end).toBe(PERIOD_END);
    expect(state.payments[0].status).toBe("pending");

    const allowed = await operator.markPaid("pay-a", { force: true });

    expect(allowed.kind).toBe("applied");
    expect(allowed.forced).toBe(true);
    expect(state.subscriptions[0].status).toBe("active");
    expect(state.subscriptions[0].cancel_at).toBeNull();
    expect(state.payments[0].raw_payload.force_reactivated).toBe(true);
    expect(state.payments[0].raw_payload.force_by).toBe("tester");
  });

  it("surfaces an incomplete pending snapshot instead of writing", async () => {
    const { state, operator } = setup({
      payments: [payment({ raw_payload: { source: "langganan" } })],
    });

    const result = await operator.markPaid("pay-a");

    expect(result.kind).toBe("invalid_snapshot");
    expect(state.payments[0].status).toBe("pending");
    expect(state.subscriptions[0].current_period_end).toBe(PERIOD_END);
  });

  it("reconcile is idempotent and skips legacy rows", async () => {
    const { state, operator } = setup({
      payments: [
        payment({
          id: "pay-legacy",
          tenant_id: "tenant-2",
          status: "paid",
          paid_at: "2026-12-12T00:00:00.000Z",
          raw_payload: {},
        }),
        payment({
          id: "pay-ok",
          provider_reference: "BYN-261212-CCCCC",
          status: "paid",
          paid_at: "2026-12-12T00:00:00.000Z",
          raw_payload: { ...payment().raw_payload, applied_period_end: "2027-02-12T00:00:00.000Z" },
        }),
      ],
    });

    const first = await operator.reconcile();
    const second = await operator.reconcile();

    expect(first.applied).toHaveLength(1);
    expect(first.skipped[0].reason).toBe("legacy");
    expect(second.applied).toHaveLength(0);
    expect(state.subscriptions[0].current_period_end).toBe("2027-02-12T00:00:00.000Z");
  });

  it("recovers an earlier interrupted payment before applying the next one", async () => {
    const { state, operator } = setup({
      payments: [
        payment({
          id: "pay-a",
          status: "paid",
          paid_at: "2026-12-12T00:00:00.000Z",
          raw_payload: { ...payment().raw_payload, applied_period_end: "2027-02-12T00:00:00.000Z" },
        }),
        payment({ id: "pay-b", provider_reference: "BYN-261212-BBBBB" }),
      ],
    });

    const result = await operator.markPaid("pay-b");

    expect(result.kind).toBe("applied");
    expect(state.payments[0].raw_payload.applied_at).toBe(NOW_ISO);
    expect(state.subscriptions[0].current_period_end).toBe("2027-03-12T00:00:00.000Z");
  });

  it("reports unknown payments and wrong providers without calling the RPC", async () => {
    const { operator } = setup({
      payments: [payment({ id: "pay-x", provider: "midtrans" })],
    });

    expect((await operator.markPaid("missing")).kind).toBe("not_found");
    expect((await operator.markPaid("pay-x")).kind).toBe("wrong_provider");
  });

  it("computes calendar-month targets with day clamping", () => {
    expect(nextPeriodEnd("2027-01-31T00:00:00.000Z", 1, NOW)).toBe("2027-02-28T00:00:00.000Z");
    expect(addMonthsUtc("2028-01-31T00:00:00.000Z", 1)).toBe("2028-02-29T00:00:00.000Z");
  });

  it("detects applied markers only when both are present", () => {
    expect(isPaymentApplied({ applied_at: NOW_ISO })).toBe(false);
    expect(isPaymentApplied({ applied_period_end: PERIOD_END })).toBe(false);
    expect(isPaymentApplied({ applied_at: NOW_ISO, applied_period_end: PERIOD_END })).toBe(true);
  });
});
