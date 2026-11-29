"use client";
import { useMemo, useState } from "react";
import { Crown, Plus, UserRound } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { normaliseSearch } from "@/features/sync/catalog-sync";
import type { CachedCustomer, KasirProDB } from "@/features/sync/db";

export function CustomerPicker({
  open,
  onOpenChange,
  customers,
  onSelect,
  tenantId,
  canCreate,
  db,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  customers: CachedCustomer[];
  onSelect: (id: string | null) => void;
  tenantId: string;
  canCreate: boolean;
  db: KasirProDB;
}) {
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ name: "", whatsapp: "" });
  const [saving, setSaving] = useState(false);

  const results = useMemo(() => {
    const q = normaliseSearch(query.trim());
    return (q ? customers.filter((c) => c.searchText.includes(q)) : customers).slice(0, 50);
  }, [customers, query]);

  async function create() {
    const name = form.name.trim();
    const whatsapp = form.whatsapp.replace(/[^0-9+]/g, "") || null;
    if (name.length < 1) return toast.error("Nama pelanggan wajib diisi");
    if (whatsapp && !/^[0-9+]{6,20}$/.test(whatsapp)) return toast.error("Nomor WhatsApp tidak valid");
    if (navigator.onLine === false) return toast.error("Menambah pelanggan membutuhkan koneksi internet");
    setSaving(true);
    const { data, error } = await getSupabaseBrowserClient()
      .from("customers")
      .insert({ tenant_id: tenantId, name, whatsapp })
      .select("id, name, whatsapp, member_number, is_member")
      .single();
    setSaving(false);
    if (error || !data) return toast.error(error?.code === "23505" ? "Nomor WhatsApp sudah terdaftar" : "Gagal menambah pelanggan");
    await db.customers.put({
      id: data.id,
      tenantId,
      name: data.name,
      whatsapp: data.whatsapp,
      memberNumber: data.member_number,
      isMember: data.is_member,
      searchText: normaliseSearch(`${data.name} ${data.whatsapp ?? ""}`),
    });
    onSelect(data.id);
    setCreating(false);
    setForm({ name: "", whatsapp: "" });
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{creating ? "Pelanggan baru" : "Pilih pelanggan"}</DialogTitle>
        </DialogHeader>
        {creating ? (
          <div className="space-y-3">
            <Field label="Nama" htmlFor="cust-name" required>
              <Input id="cust-name" autoFocus value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} maxLength={120} />
            </Field>
            <Field label="WhatsApp" htmlFor="cust-wa">
              <Input id="cust-wa" inputMode="tel" value={form.whatsapp} onChange={(e) => setForm((f) => ({ ...f, whatsapp: e.target.value }))} placeholder="08xxxxxxxxxx" />
            </Field>
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1" onClick={() => setCreating(false)}>
                Batal
              </Button>
              <Button className="flex-1" loading={saving} onClick={() => void create()}>
                Simpan
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex gap-2">
              <Input autoFocus placeholder="Cari nama / WhatsApp / no. member" value={query} onChange={(e) => setQuery(e.target.value)} />
              {canCreate ? (
                <Button variant="outline" size="icon" onClick={() => setCreating(true)} aria-label="Pelanggan baru">
                  <Plus />
                </Button>
              ) : null}
            </div>
            <div className="max-h-80 space-y-1 overflow-y-auto">
              <button type="button" className="flex w-full items-center gap-2 rounded-md px-3 py-2.5 text-left text-sm hover:bg-secondary" onClick={() => { onSelect(null); onOpenChange(false); }}>
                <UserRound className="size-4 text-muted-foreground" aria-hidden /> Pelanggan umum
              </button>
              {results.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className="flex w-full items-center justify-between gap-2 rounded-md px-3 py-2.5 text-left text-sm hover:bg-secondary"
                  onClick={() => {
                    onSelect(c.id);
                    onOpenChange(false);
                  }}
                >
                  <span>
                    <span className="font-medium">{c.name}</span>
                    <span className="block text-xs text-muted-foreground">{[c.whatsapp, c.memberNumber].filter(Boolean).join(" · ")}</span>
                  </span>
                  {c.isMember ? <Crown className="size-4 text-amber-500" aria-label="Member" /> : null}
                </button>
              ))}
              {results.length === 0 ? <p className="px-3 py-6 text-center text-sm text-muted-foreground">Pelanggan tidak ditemukan</p> : null}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
