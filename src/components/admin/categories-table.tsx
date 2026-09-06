"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Users } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { Checkbox } from "@/components/ui/checkbox";
import { AdminListControls, useAdminSelection } from "@/components/admin/admin-list-controls";
import { AdminRecordDialog, type AdminRecordField } from "@/components/admin/admin-record-dialog";

type CategoryRow = {
  id: string;
  countryId: string;
  name: string;
  emoji: string;
  slug: string;
  countryFlag: string;
  origin: string;
  status: string;
  products: number;
};

// Category moderation — community-expandable categories arrive PENDING
// (from product / source submission forms) and are activated or hidden here.
export function CategoriesTable({ categories }: { categories: CategoryRow[] }) {
  const { toast } = useToast();
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const selection = useAdminSelection(categories.map((category) => category.id));
  const [editing, setEditing] = useState<CategoryRow | "new" | null>(null);
  const [draft, setDraft] = useState<Record<string, unknown>>({});

  const setStatus = async (id: string, status: string) => {
    setBusyId(id);
    try {
      const res = await fetch(`/api/admin/categories/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed");
      toast({
        title: status === "ACTIVE" ? "Category activated" : status === "HIDDEN" ? "Category hidden" : "Category pending",
        description:
          status === "ACTIVE"
            ? "Its pending community products are now live."
            : undefined,
      });
      router.refresh();
    } catch (e) {
      toast({ title: "Could not update", description: (e as Error).message, variant: "destructive" });
    } finally {
      setBusyId(null);
    }
  };
  const bulk = async (status: string) => { for (const id of selection.selectedIds) await setStatus(id, status); selection.clear(); };
  const fields: AdminRecordField<Record<string, unknown>>[] = [
    { key: "name", label: "Name" }, { key: "slug", label: "Slug" }, { key: "emoji", label: "Emoji" },
    { key: "origin", label: "Origin", type: "select", options: [{ value: "STANDARD", label: "Standard" }, { value: "COMMUNITY", label: "Community" }] },
    { key: "status", label: "Status", type: "select", options: ["ACTIVE", "PENDING", "HIDDEN"].map((value) => ({ value, label: value })) },
  ];
  const save = async () => { setBusyId("dialog"); try { const target = editing === "new" ? "/api/admin/categories" : `/api/admin/categories/${editing?.id}`; const res = await fetch(target, { method: editing === "new" ? "POST" : "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(draft) }); const json = await res.json(); if (!res.ok) throw new Error(json.error ?? "Save failed"); toast({ title: editing === "new" ? "Category added" : "Category updated" }); setEditing(null); router.refresh(); } catch (error) { toast({ title: "Could not save category", description: (error as Error).message, variant: "destructive" }); } finally { setBusyId(null); } };

  return (
    <div className="space-y-2"><AdminListControls selectedCount={selection.selectedCount} totalCount={categories.length} allSelected={selection.allSelected} partiallySelected={selection.partiallySelected} onToggleAll={selection.toggleAll} onClear={selection.clear} busy={busyId !== null} actions={[{ value: "ACTIVE", label: "Activate" }, { value: "HIDDEN", label: "Hide", destructive: true }, { value: "PENDING", label: "Mark pending" }]} onBulkAction={bulk} addLabel="Add category" onAdd={() => { setEditing("new"); setDraft({ name: "", slug: "", emoji: "📦", origin: "COMMUNITY", status: "PENDING", countryId: categories[0]?.countryId ?? "" }); }} />
    <div className="overflow-hidden rounded-xl border bg-card">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-[10px] uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="w-10 px-3 py-2"><Checkbox checked={selection.partiallySelected ? "indeterminate" : selection.allSelected} onCheckedChange={selection.toggleAll} aria-label="Select all categories" /></th><th className="px-3 py-2 font-medium">Category</th>
              <th className="px-3 py-2 font-medium">Country</th>
              <th className="px-3 py-2 font-medium">Origin</th>
              <th className="px-3 py-2 font-medium text-right">Products</th>
              <th className="px-3 py-2 font-medium">Status</th>
              <th className="px-3 py-2 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {categories.map((cat) => (
              <tr key={cat.id} onClick={() => { setEditing(cat); setDraft({ ...cat }); }} className={cn("cursor-pointer border-b last:border-0 hover:bg-accent/40", cat.status !== "ACTIVE" && "opacity-70")}>
                <td className="px-3 py-2.5" onClick={(event) => event.stopPropagation()}><Checkbox checked={selection.isSelected(cat.id)} onCheckedChange={() => selection.toggle(cat.id)} aria-label={`Select ${cat.name}`} /></td>
                <td className="px-3 py-2.5">
                  <span className="flex items-center gap-2 font-medium">
                    <span className="text-base">{cat.emoji}</span>
                    {cat.name}
                    <span className="text-[10px] font-normal text-muted-foreground">{cat.slug}</span>
                  </span>
                </td>
                <td className="px-3 py-2.5 text-muted-foreground">{cat.countryFlag}</td>
                <td className="px-3 py-2.5">
                  {cat.origin === "COMMUNITY" ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                      <Users className="size-2.5" /> community
                    </span>
                  ) : (
                    <span className="text-[11px] text-muted-foreground">standard</span>
                  )}
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums text-muted-foreground">{cat.products}</td>
                <td className="px-3 py-2.5">
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[10px] font-bold uppercase",
                      cat.status === "ACTIVE" ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                        : cat.status === "PENDING" ? "bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
                        : "bg-muted text-muted-foreground"
                    )}
                  >
                    {cat.status}
                  </span>
                </td>
              </tr>
            ))}
            {!categories.length ? (
              <tr><td colSpan={6} className="px-3 py-8 text-center text-muted-foreground">No categories.</td></tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div><AdminRecordDialog open={editing !== null} onOpenChange={(value) => !value && setEditing(null)} title={editing === "new" ? "Add category" : "Edit category"} value={draft} fields={fields} onChange={(key, value) => setDraft((current) => ({ ...current, [key]: value }))} onSubmit={save} busy={busyId === "dialog"} submitLabel={editing === "new" ? "Add category" : "Save changes"} /></div>
  );
}
