"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Copy, ShieldCheck, UserCog, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, NativeSelect } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { PageHeader } from "@/components/ui/states";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { apiFetch } from "@/lib/api/client";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { useTenant } from "@/features/tenants/tenant-context";

export interface TeamMember {
  id: string;
  userId: string;
  name: string;
  username: string | null;
  roleId: string;
  roleName: string;
  isOwner: boolean;
  status: "active" | "invited" | "disabled";
  allBranches: boolean;
  branchIds: string[];
}
export interface TeamRole {
  id: string;
  name: string;
  code: string;
  isOwner: boolean;
  isSystem: boolean;
  permissions: string[];
}
export interface PermissionDef {
  code: string;
  module: string;
  description: string;
}

function BranchChooser({ allBranches, branchIds, onChange }: { allBranches: boolean; branchIds: string[]; onChange: (v: { allBranches: boolean; branchIds: string[] }) => void }) {
  const tenant = useTenant();
  return (
    <div className="space-y-2">
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" className="size-4 accent-emerald-600" checked={allBranches} onChange={(e) => onChange({ allBranches: e.target.checked, branchIds })} />
        Semua cabang
      </label>
      {!allBranches ? (
        <div className="grid gap-1.5 rounded-md border p-2">
          {tenant.branches.map((b) => (
            <label key={b.id} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="size-4 accent-emerald-600"
                checked={branchIds.includes(b.id)}
                onChange={(e) => onChange({ allBranches, branchIds: e.target.checked ? [...branchIds, b.id] : branchIds.filter((x) => x !== b.id) })}
              />
              {b.name}
            </label>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function TeamView({ members, roles, permissions }: { members: TeamMember[]; roles: TeamRole[]; permissions: PermissionDef[] }) {
  const tenant = useTenant();
  const router = useRouter();
  const [pending, start] = useTransition();
  const assignable = roles.filter((r) => !r.isOwner);

  const [staffOpen, setStaffOpen] = useState(false);
  const [staff, setStaff] = useState({ name: "", username: "", pin: "", roleId: assignable.find((r) => r.code === "cashier")?.id ?? assignable[0]?.id ?? "", allBranches: false, branchIds: tenant.activeBranchId ? [tenant.activeBranchId] : [] });
  const [editing, setEditing] = useState<TeamMember | null>(null);
  const [resetPin, setResetPin] = useState("");
  const [roleView, setRoleView] = useState<string>(assignable[0]?.id ?? "");
  const [newRole, setNewRole] = useState("");

  async function createStaff() {
    try {
      await apiFetch("/api/team/staff", { method: "POST", json: staff });
      toast.success("Akun karyawan berhasil dibuat");
      setStaffOpen(false);
      setStaff({ name: "", username: "", pin: "", roleId: assignable.find((r) => r.code === "cashier")?.id ?? assignable[0]?.id ?? "", allBranches: false, branchIds: tenant.activeBranchId ? [tenant.activeBranchId] : [] });
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal membuat akun karyawan");
    }
  }

  async function saveMember() {
    if (!editing) return;
    try {
      await apiFetch(`/api/team/members/${editing.id}`, {
        method: "PATCH",
        json: { roleId: editing.roleId, status: editing.status === "disabled" ? "disabled" : "active", allBranches: editing.allBranches, branchIds: editing.branchIds },
      });
      toast.success("Akses karyawan diperbarui");
      setEditing(null);
      setResetPin("");
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal menyimpan");
    }
  }

  async function updatePin() {
    if (!editing || resetPin.length !== 6) return;
    try {
      await apiFetch(`/api/team/staff/${editing.id}/pin`, { method: "PATCH", json: { pin: resetPin } });
      toast.success("PIN karyawan berhasil diperbarui");
      setResetPin("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal mengganti PIN");
    }
  }

  async function togglePermission(role: TeamRole, code: string, on: boolean) {
    const supabase = getSupabaseBrowserClient();
    const { error } = on
      ? await supabase.from("role_permissions").insert({ tenant_id: tenant.tenantId, role_id: role.id, permission_code: code })
      : await supabase.from("role_permissions").delete().eq("role_id", role.id).eq("permission_code", code);
    if (error) toast.error("Gagal mengubah hak akses");
    router.refresh();
  }

  const selectedRole = roles.find((r) => r.id === roleView);
  const modules = [...new Set(permissions.map((p) => p.module))];

  return (
    <div>
      <PageHeader
        title="Karyawan & hak akses"
        description={`Kode usaha untuk login karyawan: ${tenant.tenantSlug}`}
        actions={
          <>
          <Button variant="outline" onClick={() => void navigator.clipboard.writeText(tenant.tenantSlug).then(() => toast.success("Kode usaha disalin"))}>
            <Copy /> Salin kode usaha
          </Button>
          <Button onClick={() => setStaffOpen(true)}>
            <UserPlus /> Tambah karyawan
          </Button>
          </>
        }
      />
      <Tabs defaultValue="members">
        <TabsList>
          <TabsTrigger value="members">Karyawan</TabsTrigger>
          {tenant.can("roles.manage") ? <TabsTrigger value="roles">Role & izin</TabsTrigger> : null}
        </TabsList>

        <TabsContent value="members">
          <Card>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nama</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead className="hidden sm:table-cell">Cabang</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="w-12" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {members.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell><div className="font-medium">{m.name || "—"}</div>{m.username ? <div className="text-xs text-muted-foreground">@{m.username}</div> : null}</TableCell>
                    <TableCell>{m.isOwner ? <Badge><ShieldCheck className="size-3" /> Owner</Badge> : m.roleName}</TableCell>
                    <TableCell className="hidden text-sm text-muted-foreground sm:table-cell">
                      {m.isOwner || m.allBranches ? "Semua" : tenant.branches.filter((b) => m.branchIds.includes(b.id)).map((b) => b.name).join(", ") || "—"}
                    </TableCell>
                    <TableCell>
                      <Badge variant={m.status === "active" ? "success" : "secondary"}>{m.status === "active" ? "Aktif" : "Nonaktif"}</Badge>
                    </TableCell>
                    <TableCell>
                      {!m.isOwner && m.userId !== tenant.userId ? (
                        <Button variant="ghost" size="icon-sm" onClick={() => { setEditing(m); setResetPin(""); }} aria-label={`Ubah akses ${m.name}`}>
                          <UserCog />
                        </Button>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </TabsContent>

        {tenant.can("roles.manage") ? (
          <TabsContent value="roles">
            <div className="grid gap-4 lg:grid-cols-[240px_1fr]">
              <Card>
                <CardContent className="space-y-1 p-3">
                  {assignable.map((r) => (
                    <button key={r.id} type="button" onClick={() => setRoleView(r.id)} className={`w-full rounded-md px-3 py-2 text-left text-sm ${roleView === r.id ? "bg-accent font-medium text-accent-foreground" : "hover:bg-secondary"}`}>
                      {r.name}
                      {!r.isSystem ? <span className="ml-1 text-xs text-muted-foreground">(kustom)</span> : null}
                    </button>
                  ))}
                  <div className="flex gap-1 pt-2">
                    <Input placeholder="Role baru" value={newRole} maxLength={40} onChange={(e) => setNewRole(e.target.value)} className="h-9" />
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!newRole.trim()}
                      onClick={() =>
                        start(async () => {
                          const code = newRole.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40) || "role";
                          const { error } = await getSupabaseBrowserClient().from("roles").insert({ tenant_id: tenant.tenantId, code, name: newRole.trim() });
                          if (error) toast.error(error.code === "23505" ? "Role sudah ada" : "Gagal membuat role");
                          else setNewRole("");
                          router.refresh();
                        })
                      }
                    >
                      Tambah
                    </Button>
                  </div>
                </CardContent>
              </Card>
              {selectedRole ? (
                <Card>
                  <CardHeader>
                    <CardTitle>Izin role: {selectedRole.name}</CardTitle>
                    <CardDescription>Perubahan berlaku segera untuk semua karyawan dengan role ini.</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {modules.map((mod) => (
                      <div key={mod}>
                        <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{mod}</p>
                        <div className="grid gap-1.5 sm:grid-cols-2">
                          {permissions.filter((p) => p.module === mod).map((p) => (
                            <label key={p.code} className="flex items-start gap-2 rounded-md border p-2 text-sm">
                              <input
                                type="checkbox"
                                className="mt-0.5 size-4 accent-emerald-600"
                                disabled={pending}
                                checked={selectedRole.permissions.includes(p.code)}
                                onChange={(e) => start(() => togglePermission(selectedRole, p.code, e.target.checked))}
                              />
                              <span>
                                {p.description}
                                <span className="block font-mono text-[11px] text-muted-foreground">{p.code}</span>
                              </span>
                            </label>
                          ))}
                        </div>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              ) : null}
            </div>
          </TabsContent>
        ) : null}
      </Tabs>

      <Dialog open={staffOpen} onOpenChange={setStaffOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tambah karyawan</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <Field label="Nama karyawan" htmlFor="staff-name" required>
              <Input id="staff-name" value={staff.name} maxLength={120} onChange={(e) => setStaff((v) => ({ ...v, name: e.target.value }))} placeholder="Nama lengkap" />
            </Field>
            <Field label="Username" htmlFor="staff-username" required>
              <Input id="staff-username" value={staff.username} maxLength={30} onChange={(e) => setStaff((v) => ({ ...v, username: e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, "") }))} placeholder="contoh: kasir01" autoComplete="off" />
              <p className="text-xs text-muted-foreground">3–30 karakter: huruf kecil, angka, titik, garis bawah, atau strip.</p>
            </Field>
            <Field label="PIN login (6 angka)" htmlFor="staff-pin" required>
              <Input id="staff-pin" inputMode="numeric" type="password" maxLength={6} value={staff.pin} onChange={(e) => setStaff((v) => ({ ...v, pin: e.target.value.replace(/\D/g, "").slice(0, 6) }))} autoComplete="new-password" />
            </Field>
            <Field label="Role" htmlFor="staff-role" required>
              <NativeSelect id="staff-role" value={staff.roleId} onChange={(e) => setStaff((v) => ({ ...v, roleId: e.target.value }))}>
                {assignable.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </NativeSelect>
            </Field>
            <Field label="Akses cabang">
              <BranchChooser allBranches={staff.allBranches} branchIds={staff.branchIds} onChange={(b) => setStaff((v) => ({ ...v, ...b }))} />
            </Field>
            <DialogFooter>
              <Button variant="outline" onClick={() => setStaffOpen(false)}>Batal</Button>
              <Button loading={pending} disabled={!staff.name.trim() || staff.username.length < 3 || staff.pin.length !== 6 || !staff.roleId} onClick={() => start(createStaff)}>Buat akun</Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Akses: {editing?.name}</DialogTitle>
          </DialogHeader>
          {editing ? (
            <div className="space-y-3">
              <Field label="Role" htmlFor="ed-role">
                <NativeSelect id="ed-role" value={editing.roleId} onChange={(e) => setEditing({ ...editing, roleId: e.target.value })}>
                  {assignable.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </NativeSelect>
              </Field>
              <Field label="Status" htmlFor="ed-status">
                <NativeSelect id="ed-status" value={editing.status === "disabled" ? "disabled" : "active"} onChange={(e) => setEditing({ ...editing, status: e.target.value as "active" | "disabled" })}>
                  <option value="active">Aktif</option>
                  <option value="disabled">Nonaktif (tidak bisa login ke toko)</option>
                </NativeSelect>
              </Field>
              <Field label="Akses cabang">
                <BranchChooser allBranches={editing.allBranches} branchIds={editing.branchIds} onChange={(b) => setEditing({ ...editing, ...b })} />
              </Field>
              {editing.username ? (
                <div className="space-y-2 rounded-md border p-3">
                  <Field label="PIN baru (6 angka)" htmlFor="reset-staff-pin">
                    <Input id="reset-staff-pin" type="password" inputMode="numeric" maxLength={6} value={resetPin} onChange={(e) => setResetPin(e.target.value.replace(/\D/g, "").slice(0, 6))} autoComplete="new-password" />
                  </Field>
                  <Button type="button" variant="outline" size="sm" disabled={resetPin.length !== 6} loading={pending} onClick={() => start(updatePin)}>Ganti PIN</Button>
                </div>
              ) : null}
              <DialogFooter>
                <Button variant="outline" onClick={() => setEditing(null)}>Batal</Button>
                <Button loading={pending} onClick={() => start(saveMember)}>Simpan</Button>
              </DialogFooter>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
