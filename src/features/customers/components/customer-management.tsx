"use client";

import { useMemo, useState } from "react";
import { Plus, Search, Users } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

type Customer = {
  id: string;
  name: string;
  whatsapp: string | null;
  email: string | null;
  address: string | null;
  member_number: string | null;
  is_member: boolean;
  total_spent: number;
  created_at: string;
};

export function CustomerManagement({ tenantId, initialCustomers, canCreate }: {
  tenantId: string;
  initialCustomers: Customer[];
  canCreate: boolean;
}) {
  const [customers, setCustomers] = useState(initialCustomers);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ name: "", whatsapp: "", email: "", address: "" });

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("id-ID");
    return customers.filter((c) => !q || [c.name, c.whatsapp, c.email, c.member_number].some((v) => v?.toLocaleLowerCase("id-ID").includes(q)));
  }, [customers, query]);

  async function save() {
    const name = form.name.trim();
    const whatsapp = form.whatsapp.replace(/[^0-9+]/g, "") || null;
    const email = form.email.trim() || null;
    const address = form.address.trim() || null;
    if (!name) return toast.error("Nama pelanggan wajib diisi");
    if (name.length > 120) return toast.error("Nama maksimal 120 karakter");
    if (whatsapp && !/^[0-9+]{6,20}$/.test(whatsapp)) return toast.error("Nomor WhatsApp tidak valid");
    if (navigator.onLine === false) return toast.error("Menambah pelanggan membutuhkan koneksi internet");
    setSaving(true);
    const { data, error } = await getSupabaseBrowserClient()
      .from("customers")
      .insert({ tenant_id: tenantId, name, whatsapp, email, address })
      .select("id, name, whatsapp, email, address, member_number, is_member, total_spent, created_at")
      .single();
    setSaving(false);
    if (error || !data) {
      toast.error(error?.code === "23505" ? "Nomor WhatsApp sudah terdaftar" : error?.message ?? "Gagal menambah pelanggan");
      return;
    }
    setCustomers((rows) => [data, ...rows].sort((a, b) => a.name.localeCompare(b.name, "id")));
    setForm({ name: "", whatsapp: "", email: "", address: "" });
    setOpen(false);
    toast.success("Pelanggan berhasil ditambahkan");
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cari nama, WhatsApp, atau no. member" className="pl-9" />
        </div>
        {canCreate ? <Button onClick={() => setOpen(true)}><Plus /> Tambah pelanggan</Button> : null}
      </div>

      <div className="overflow-hidden rounded-xl border">
        <div className="grid grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_auto] gap-3 border-b bg-muted/40 px-4 py-3 text-xs font-medium text-muted-foreground">
          <span>Nama pelanggan</span><span>Kontak</span><span className="text-right">Total belanja</span>
        </div>
        {filtered.length ? filtered.map((c) => (
          <div key={c.id} className="grid grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_auto] items-center gap-3 border-b px-4 py-3 last:border-0">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{c.name}</p>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {c.is_member ? <Badge variant="success">Member</Badge> : null}
                {c.member_number ? <span className="text-xs text-muted-foreground">#{c.member_number}</span> : null}
              </div>
            </div>
            <div className="min-w-0 text-xs text-muted-foreground">
              <p className="truncate">{c.whatsapp || "—"}</p>
              <p className="truncate">{c.email || c.address || ""}</p>
            </div>
            <p className="whitespace-nowrap text-right text-sm tabular-nums">Rp {Number(c.total_spent).toLocaleString("id-ID")}</p>
          </div>
        )) : (
          <div className="px-4 py-12 text-center">
            <Users className="mx-auto size-8 text-muted-foreground" />
            <p className="mt-2 text-sm font-medium">{query ? "Pelanggan tidak ditemukan" : "Belum ada pelanggan"}</p>
            <p className="mt-1 text-xs text-muted-foreground">{query ? "Coba kata kunci lain." : "Pelanggan yang ditambahkan dari Kasir akan muncul di sini."}</p>
          </div>
        )}
      </div>
      <p className="text-xs text-muted-foreground">{filtered.length} dari {customers.length} pelanggan</p>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Tambah pelanggan</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <Field label="Nama pelanggan" htmlFor="customer-name" required>
              <Input id="customer-name" autoFocus maxLength={120} value={form.name} onChange={(e) => setForm((v) => ({ ...v, name: e.target.value }))} placeholder="Nama lengkap" />
            </Field>
            <Field label="WhatsApp" htmlFor="customer-whatsapp">
              <Input id="customer-whatsapp" inputMode="tel" value={form.whatsapp} onChange={(e) => setForm((v) => ({ ...v, whatsapp: e.target.value }))} placeholder="08xxxxxxxxxx" />
            </Field>
            <Field label="Email" htmlFor="customer-email">
              <Input id="customer-email" type="email" value={form.email} onChange={(e) => setForm((v) => ({ ...v, email: e.target.value }))} placeholder="email@contoh.com" />
            </Field>
            <Field label="Alamat" htmlFor="customer-address">
              <Input id="customer-address" value={form.address} onChange={(e) => setForm((v) => ({ ...v, address: e.target.value }))} placeholder="Alamat pelanggan" />
            </Field>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Batal</Button>
            <Button loading={saving} onClick={() => void save()}>Simpan pelanggan</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
