"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { createBranchAction, setBranchActiveAction, updateBranchAction } from "@/features/tenants/actions";

export interface BranchSettingsRow {
  id: string;
  code: string;
  name: string;
  address: string | null;
  phone: string | null;
  active: boolean;
}

export function BranchSettings({ branches }: { branches: BranchSettingsRow[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [newBranch, setNewBranch] = useState({ code: "", name: "", address: "", phone: "" });
  const [editing, setEditing] = useState<string | null>(null);
  const [editValue, setEditValue] = useState({ code: "", name: "", address: "", phone: "" });

  function beginEdit(branch: BranchSettingsRow) {
    setEditing(branch.id);
    setEditValue({ code: branch.code, name: branch.name, address: branch.address ?? "", phone: branch.phone ?? "" });
  }

  function create() {
    start(async () => {
      const result = await createBranchAction(newBranch);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Cabang berhasil ditambahkan");
      setNewBranch({ code: "", name: "", address: "", phone: "" });
      router.refresh();
    });
  }

  function saveEdit(id: string) {
    start(async () => {
      const result = await updateBranchAction(id, editValue);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Data cabang disimpan");
      setEditing(null);
      router.refresh();
    });
  }

  function toggle(branch: BranchSettingsRow) {
    start(async () => {
      const result = await setBranchActiveAction(branch.id, !branch.active);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(branch.active ? "Cabang dinonaktifkan" : "Cabang diaktifkan");
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Tambah cabang</CardTitle>
          <CardDescription>Setiap cabang baru otomatis dibuatkan gudang sendiri.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          <Field label="Kode cabang" hint="2-8 huruf/angka, contoh CB2">
            <Input value={newBranch.code} maxLength={8} placeholder="CB2" onChange={(e) => setNewBranch((v) => ({ ...v, code: e.target.value.toUpperCase() }))} />
          </Field>
          <Field label="Nama cabang">
            <Input value={newBranch.name} maxLength={100} placeholder="Contoh: Cabang Purwokerto" onChange={(e) => setNewBranch((v) => ({ ...v, name: e.target.value }))} />
          </Field>
          <Field label="Alamat">
            <Input value={newBranch.address} maxLength={300} placeholder="Alamat cabang" onChange={(e) => setNewBranch((v) => ({ ...v, address: e.target.value }))} />
          </Field>
          <Field label="Nomor telepon">
            <Input value={newBranch.phone} maxLength={30} placeholder="08xxxxxxxxxx" onChange={(e) => setNewBranch((v) => ({ ...v, phone: e.target.value }))} />
          </Field>
          <div className="sm:col-span-2">
            <Button disabled={pending || !newBranch.code.trim() || !newBranch.name.trim()} loading={pending} onClick={create}>Tambah cabang</Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Daftar cabang</CardTitle>
          <CardDescription>Kelola informasi dan status cabang usaha.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {branches.length === 0 ? <p className="text-sm text-muted-foreground">Belum ada cabang.</p> : null}
          {branches.map((branch) => (
            <div key={branch.id} className="rounded-xl border p-3">
              {editing === branch.id ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Kode cabang"><Input value={editValue.code} maxLength={8} onChange={(e) => setEditValue((v) => ({ ...v, code: e.target.value.toUpperCase() }))} /></Field>
                  <Field label="Nama cabang"><Input value={editValue.name} maxLength={100} onChange={(e) => setEditValue((v) => ({ ...v, name: e.target.value }))} /></Field>
                  <Field label="Alamat"><Input value={editValue.address} maxLength={300} onChange={(e) => setEditValue((v) => ({ ...v, address: e.target.value }))} /></Field>
                  <Field label="Nomor telepon"><Input value={editValue.phone} maxLength={30} onChange={(e) => setEditValue((v) => ({ ...v, phone: e.target.value }))} /></Field>
                  <div className="flex gap-2 sm:col-span-2">
                    <Button size="sm" disabled={pending} loading={pending} onClick={() => saveEdit(branch.id)}>Simpan</Button>
                    <Button size="sm" variant="outline" disabled={pending} onClick={() => setEditing(null)}>Batal</Button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium">{branch.name}</p>
                      <span className="rounded-md bg-secondary px-2 py-0.5 text-xs">{branch.code}</span>
                      <span className={branch.active ? "text-xs text-emerald-700" : "text-xs text-muted-foreground"}>{branch.active ? "Aktif" : "Nonaktif"}</span>
                    </div>
                    {branch.address ? <p className="mt-1 text-xs text-muted-foreground">{branch.address}</p> : null}
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" disabled={pending} onClick={() => beginEdit(branch)}>Edit</Button>
                    <Button size="sm" variant="outline" disabled={pending} onClick={() => toggle(branch)}>{branch.active ? "Nonaktifkan" : "Aktifkan"}</Button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
