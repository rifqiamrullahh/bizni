"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Copy, MailPlus, ShieldCheck, UserCog, XCircle } from "lucide-react";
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
import { formatDateTime } from "@/lib/utils/dates";
import { useTenant } from "@/features/tenants/tenant-context";

export interface TeamMember {
  id: string;
  userId: string;
  name: string;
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
export interface TeamInvitation {
  id: string;
  email: string;
  roleName: string;
  expiresAt: string;
  createdAt: string;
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

export function TeamView({ members, roles, invitations, permissions }: { members: TeamMember[]; roles: TeamRole[]; invitations: TeamInvitation[]; permissions: PermissionDef[] }) {
  const tenant = useTenant();
  const router = useRouter();
  const [pending, start] = useTransition();
  const assignable = roles.filter((r) => !r.isOwner);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [invite, setInvite] = useState({ email: "", roleId: assignable.find((r) => r.code === "cashier")?.id ?? assignable[0]?.id ?? "", allBranches: false, branchIds: tenant.activeBranchId ? [tenant.activeBranchId] : [] });
  const [inviteLink, setInviteLink] = useState<{ url: string; emailSent: boolean } | null>(null);
  const [editing, setEditing] = useState<TeamMember | null>(null);
  const [roleView, setRoleView] = useState<string>(assignable[0]?.id ?? "");
  const [newRole, setNewRole] = useState("");

  async function sendInvite() {
    try {
      const r = await apiFetch<{ inviteUrl: string; emailSent: boolean }>("/api/team/invitations", { method: "POST", json: invite });
      setInviteLink({ url: r.inviteUrl, emailSent: r.emailSent });
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal mengundang");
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
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal menyimpan");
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
        actions={
          <Button onClick={() => { setInviteLink(null); setInviteOpen(true); }}>
            <MailPlus /> Undang karyawan
          </Button>
        }
      />
      <Tabs defaultValue="members">
        <TabsList>
          <TabsTrigger value="members">Karyawan</TabsTrigger>
          <TabsTrigger value="invites">Undangan ({invitations.length})</TabsTrigger>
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
                    <TableCell className="font-medium">{m.name || "—"}</TableCell>
                    <TableCell>{m.isOwner ? <Badge><ShieldCheck className="size-3" /> Owner</Badge> : m.roleName}</TableCell>
                    <TableCell className="hidden text-sm text-muted-foreground sm:table-cell">
                      {m.isOwner || m.allBranches ? "Semua" : tenant.branches.filter((b) => m.branchIds.includes(b.id)).map((b) => b.name).join(", ") || "—"}
                    </TableCell>
                    <TableCell>
                      <Badge variant={m.status === "active" ? "success" : "secondary"}>{m.status === "active" ? "Aktif" : "Nonaktif"}</Badge>
                    </TableCell>
                    <TableCell>
                      {!m.isOwner && m.userId !== tenant.userId ? (
                        <Button variant="ghost" size="icon-sm" onClick={() => setEditing(m)} aria-label={`Ubah akses ${m.name}`}>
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

        <TabsContent value="invites">
          <Card>
            <CardContent className="space-y-2 p-4">
              {invitations.length === 0 ? <p className="py-6 text-center text-sm text-muted-foreground">Tidak ada undangan aktif</p> : null}
              {invitations.map((i) => (
                <div key={i.id} className="flex items-center justify-between gap-2 rounded-lg border p-3 text-sm">
                  <div>
                    <p className="font-medium">{i.email}</p>
                    <p className="text-xs text-muted-foreground">
                      {i.roleName} · kedaluwarsa {formatDateTime(i.expiresAt)}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      start(async () => {
                        try {
                          await apiFetch(`/api/team/invitations/${i.id}`, { method: "DELETE" });
                          toast.success("Undangan dibatalkan");
                          router.refresh();
                        } catch (e) {
                          toast.error(e instanceof Error ? e.message : "Gagal");
                        }
                      })
                    }
                  >
                    <XCircle /> Batalkan
                  </Button>
                </div>
              ))}
            </CardContent>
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

      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Undang karyawan</DialogTitle>
          </DialogHeader>
          {inviteLink ? (
            <div className="space-y-3 text-sm">
              <p>
                {inviteLink.emailSent ? "Email undangan telah dikirim. " : "Email ini sudah terdaftar, kirimkan tautan berikut secara manual (mis. via WhatsApp). "}
                Tautan berlaku 7 hari dan hanya untuk email tersebut.
              </p>
              <div className="flex gap-2">
                <Input readOnly value={inviteLink.url} className="font-mono text-xs" />
                <Button variant="outline" size="icon" onClick={() => void navigator.clipboard.writeText(inviteLink.url).then(() => toast.success("Tautan disalin"))} aria-label="Salin tautan">
                  <Copy />
                </Button>
              </div>
              <DialogFooter>
                <Button onClick={() => setInviteOpen(false)}>Selesai</Button>
              </DialogFooter>
            </div>
          ) : (
            <div className="space-y-3">
              <Field label="Email" htmlFor="inv-email" required>
                <Input id="inv-email" type="email" value={invite.email} onChange={(e) => setInvite((v) => ({ ...v, email: e.target.value }))} />
              </Field>
              <Field label="Role" htmlFor="inv-role" required>
                <NativeSelect id="inv-role" value={invite.roleId} onChange={(e) => setInvite((v) => ({ ...v, roleId: e.target.value }))}>
                  {assignable.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </NativeSelect>
              </Field>
              <Field label="Akses cabang">
                <BranchChooser allBranches={invite.allBranches} branchIds={invite.branchIds} onChange={(b) => setInvite((v) => ({ ...v, ...b }))} />
              </Field>
              <DialogFooter>
                <Button variant="outline" onClick={() => setInviteOpen(false)}>Batal</Button>
                <Button loading={pending} onClick={() => start(sendInvite)}>Kirim undangan</Button>
              </DialogFooter>
            </div>
          )}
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
