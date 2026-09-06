"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, ShieldCheck, ShieldOff, UserCheck, UserX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { timeAgo } from "@/lib/format";

export type UserRow = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: string;
  active: boolean;
  createdAt: string;
  reports: number;
  products: number;
  countries: string[];
};

export function UsersTable({ users, meId }: { users: UserRow[]; meId: string }) {
  const { toast } = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);

  const act = async (id: string, action: string) => {
    setBusy(id);
    try {
      const res = await fetch(`/api/admin/users/${id}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      toast({ title: "User updated" });
      router.refresh();
    } catch (e) {
      toast({ title: "Action failed", description: (e as Error).message, variant: "destructive" });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="overflow-x-auto rounded-xl border bg-card">
      <table className="w-full min-w-[720px] text-sm">
        <thead>
          <tr className="border-b bg-muted/50 text-left text-[11px] uppercase tracking-wide text-muted-foreground">
            <th className="px-3 py-2 font-medium">User</th>
            <th className="px-3 py-2 font-medium">Role</th>
            <th className="px-3 py-2 font-medium">Country scope</th>
            <th className="px-3 py-2 font-medium text-right">Reports</th>
            <th className="px-3 py-2 font-medium text-right">Listings</th>
            <th className="px-3 py-2 font-medium">Joined</th>
            <th className="px-3 py-2 text-right font-medium">Actions</th>
          </tr>
        </thead>
        <tbody>
          {users.map((u) => (
            <tr key={u.id} className="border-b last:border-0 hover:bg-accent/40">
              <td className="px-3 py-2.5">
                <span className="flex items-center gap-2.5">
                  <span className={`flex size-8 items-center justify-center rounded-full text-xs font-bold ${u.role === "ADMIN" || u.role === "SUPER_ADMIN" || u.role === "MODERATOR" ? "bg-primary text-primary-foreground" : "bg-muted"}`}>
                    {u.name.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="min-w-0">
                    <span className="block font-medium">
                      {u.name}
                      {u.id === meId ? <span className="ml-1.5 rounded bg-primary/10 px-1.5 py-0.5 text-[9px] font-bold uppercase text-primary">you</span> : null}
                      {!u.active ? <span className="ml-1.5 text-[10px] font-bold uppercase text-rose-500">disabled</span> : null}
                    </span>
                    <span className="block truncate text-[11px] text-muted-foreground">{u.email}{u.phone ? ` · ${u.phone}` : ""}</span>
                  </span>
                </span>
              </td>
              <td className="px-3 py-2.5 text-[11px] text-muted-foreground">{u.role === "SUPER_ADMIN" ? "All countries" : u.countries.length ? u.countries.join(", ") : "Unassigned"}</td>
              <td className="px-3 py-2.5">
                <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${u.role !== "USER" ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"}`}>
                  {u.role}
                </span>
              </td>
              <td className="px-3 py-2.5 text-right tabular-nums text-amber-600 dark:text-amber-400">{u.reports}</td>
              <td className="px-3 py-2.5 text-right tabular-nums">{u.products}</td>
              <td className="px-3 py-2.5 text-[11px] text-muted-foreground">{timeAgo(u.createdAt)}</td>
              <td className="px-3 py-2.5">
                <div className="flex justify-end gap-1">
                  {u.id !== meId ? (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        className="rounded-full"
                        disabled={busy === u.id}
                        onClick={() => act(u.id, u.role === "ADMIN" ? "demote" : u.role === "MODERATOR" ? "promote" : "promote_moderator")}
                      >
                        {busy === u.id ? <Loader2 className="size-3.5 animate-spin" /> : u.role === "ADMIN" ? <ShieldOff className="size-3.5" /> : <ShieldCheck className="size-3.5" />}
                        {u.role === "ADMIN" ? "Demote" : u.role === "MODERATOR" ? "Make admin" : "Make moderator"}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="rounded-full"
                        disabled={busy === u.id}
                        onClick={() => act(u.id, u.active ? "disable" : "enable")}
                      >
                        <UserX className={`size-3.5 ${u.active ? "text-rose-500" : ""}`} />
                        <UserCheck className={`hidden size-3.5 ${u.active ? "hidden" : ""}`} />
                        {u.active ? "Disable" : "Enable"}
                      </Button>
                    </>
                  ) : (
                    <span className="text-[11px] text-muted-foreground">—</span>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
