"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/hooks/use-toast";
import { timeAgo } from "@/lib/format";
import { AdminListControls, useAdminSelection } from "@/components/admin/admin-list-controls";
import { AdminRecordDialog, type AdminRecordField } from "@/components/admin/admin-record-dialog";

export type UserRow = { id: string; name: string; email: string; phone: string | null; role: string; active: boolean; createdAt: string; reports: number; products: number; countries: string[] };
type UserDraft = { name: string; email: string; phone: string; role: string; active: boolean };
const blank: UserDraft = { name: "", email: "", phone: "", role: "USER", active: true };
const fields: AdminRecordField<UserDraft>[] = [
  { key: "name", label: "Name" }, { key: "email", label: "Email", type: "email" }, { key: "phone", label: "Phone" },
  { key: "role", label: "Role", type: "select", options: ["USER", "MODERATOR", "ADMIN", "SUPER_ADMIN"].map((value) => ({ value, label: value.replaceAll("_", " ") })) },
  { key: "active", label: "Account enabled", type: "checkbox" },
];

export function UsersTable({ users, meId }: { users: UserRow[]; meId: string }) {
  const { toast } = useToast(); const router = useRouter();
  const selection = useAdminSelection(users.map((user) => user.id));
  const [busy, setBusy] = useState(false); const [editing, setEditing] = useState<UserRow | null | "new">(null); const [draft, setDraft] = useState<UserDraft>(blank);
  const open = (user: UserRow) => { setEditing(user); setDraft({ name: user.name, email: user.email, phone: user.phone ?? "", role: user.role, active: user.active }); };
  const request = async (id: string, data: Record<string, unknown>) => { const res = await fetch(`/api/admin/users/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(data) }); const json = await res.json(); if (!res.ok) throw new Error(json.error ?? "Update failed"); };
  const save = async () => { setBusy(true); try { const target = editing === "new" ? "/api/admin/users" : `/api/admin/users/${editing && typeof editing !== "string" ? editing.id : ""}`; const res = await fetch(target, { method: editing === "new" ? "POST" : "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(draft) }); const json = await res.json(); if (!res.ok) throw new Error(json.error ?? "Save failed"); toast({ title: editing === "new" ? "User added" : "User updated" }); setEditing(null); router.refresh(); } catch (error) { toast({ title: "Could not save user", description: (error as Error).message, variant: "destructive" }); } finally { setBusy(false); } };
  const bulk = async (action: string) => { setBusy(true); let failed = 0; const data = action === "enable" ? { active: true } : action === "disable" ? { active: false } : { role: action }; for (const id of selection.selectedIds) { try { await request(id, data); } catch { failed++; } } toast({ title: failed ? `Updated with ${failed} failures` : `${selection.selectedCount} users updated`, variant: failed ? "destructive" : "default" }); selection.clear(); setBusy(false); router.refresh(); };

  return <div className="space-y-2">
    <AdminListControls selectedCount={selection.selectedCount} totalCount={users.length} allSelected={selection.allSelected} partiallySelected={selection.partiallySelected} onToggleAll={selection.toggleAll} onClear={selection.clear} busy={busy} actions={[{ value: "USER", label: "Set role: User" }, { value: "MODERATOR", label: "Set role: Moderator" }, { value: "ADMIN", label: "Set role: Admin" }, { value: "enable", label: "Enable" }, { value: "disable", label: "Disable" }]} onBulkAction={bulk} addLabel="Add user" onAdd={() => { setEditing("new"); setDraft(blank); }} />
    <div className="overflow-x-auto rounded-xl border bg-card"><table className="w-full min-w-[780px] text-sm"><thead><tr className="border-b bg-muted/50 text-left text-[11px] uppercase tracking-wide text-muted-foreground">
      <th className="w-10 px-3 py-2"><Checkbox checked={selection.partiallySelected ? "indeterminate" : selection.allSelected} onCheckedChange={selection.toggleAll} aria-label="Select all users" /></th><th className="px-3 py-2 font-medium">User</th><th className="px-3 py-2 font-medium">Role</th><th className="px-3 py-2 font-medium">Country scope</th><th className="px-3 py-2 text-right font-medium">Reports</th><th className="px-3 py-2 text-right font-medium">Listings</th><th className="px-3 py-2 font-medium">Joined</th><th className="px-3 py-2 font-medium">Status</th>
    </tr></thead><tbody>{users.map((user) => <tr key={user.id} onClick={() => open(user)} className="cursor-pointer border-b last:border-0 hover:bg-accent/40">
      <td className="px-3 py-2.5" onClick={(event) => event.stopPropagation()}><Checkbox checked={selection.isSelected(user.id)} onCheckedChange={() => selection.toggle(user.id)} aria-label={`Select ${user.name}`} /></td>
      <td className="px-3 py-2.5"><span className="flex items-center gap-2.5"><span className={`flex size-8 items-center justify-center rounded-full text-xs font-bold ${user.role !== "USER" ? "bg-primary text-primary-foreground" : "bg-muted"}`}>{user.name.slice(0, 1).toUpperCase()}</span><span><span className="block font-medium">{user.name}{user.id === meId ? <span className="ml-1.5 rounded bg-primary/10 px-1.5 py-0.5 text-[9px] font-bold uppercase text-primary">you</span> : null}</span><span className="block text-[11px] text-muted-foreground">{user.email}{user.phone ? ` · ${user.phone}` : ""}</span></span></span></td>
      <td className="px-3 py-2.5"><span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-bold uppercase">{user.role}</span></td><td className="px-3 py-2.5 text-[11px] text-muted-foreground">{user.role === "SUPER_ADMIN" ? "All countries" : user.countries.length ? user.countries.join(", ") : "Unassigned"}</td><td className="px-3 py-2.5 text-right tabular-nums text-amber-600">{user.reports}</td><td className="px-3 py-2.5 text-right tabular-nums">{user.products}</td><td className="px-3 py-2.5 text-[11px] text-muted-foreground">{timeAgo(user.createdAt)}</td>
      <td className="px-3 py-2.5" onClick={(event) => event.stopPropagation()}><select value={user.active ? "ACTIVE" : "DISABLED"} disabled={busy || user.id === meId} onChange={(event) => void request(user.id, { active: event.target.value === "ACTIVE" }).then(() => router.refresh())} className="h-8 rounded-md border bg-background px-2 text-xs"><option value="ACTIVE">Active</option><option value="DISABLED">Disabled</option></select></td>
    </tr>)}</tbody></table></div>
    <AdminRecordDialog open={editing !== null} onOpenChange={(value) => !value && setEditing(null)} title={editing === "new" ? "Add user" : `Edit ${editing ? editing.name : "user"}`} description="Edit the account fields, role, and status." value={draft} fields={fields} onChange={(key, value) => setDraft((current) => ({ ...current, [key]: value }))} onSubmit={save} busy={busy} submitLabel={editing === "new" ? "Add user" : "Save changes"} />
  </div>;
}
