"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/hooks/use-toast";
import {
  AdminListControls,
  useAdminSelection,
} from "@/components/admin/admin-list-controls";
import {
  AdminRecordDialog,
  type AdminRecordField,
} from "@/components/admin/admin-record-dialog";

export type ShopClaimRow = {
  id: string;
  shopId: string;
  shopName: string;
  userName: string;
  userEmail: string;
  createdAt: string;
  status?: string;
  note?: string | null;
};

export function ShopClaimsTable({ claims }: { claims: ShopClaimRow[] }) {
  const router = useRouter();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<ShopClaimRow | null>(null);
  const [draft, setDraft] = useState<Record<string, unknown>>({});
  const selection = useAdminSelection(claims.map((c) => c.id));
  const act = async (claim: ShopClaimRow, action: string) => {
    const res = await fetch(`/api/admin/shops/${claim.shopId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error ?? "Could not update claim");
  };
  const bulk = async (action: string) => {
    setBusy(true);
    try {
      for (const id of selection.selectedIds) {
        const claim = claims.find((c) => c.id === id);
        if (claim) await act(claim, action);
      }
      toast({ title: `${selection.selectedCount} claims updated` });
      selection.clear();
      router.refresh();
    } catch (e) {
      toast({
        title: "Bulk action failed",
        description: (e as Error).message,
        variant: "destructive",
      });
    } finally {
      setBusy(false);
    }
  };
  const save = async () => {
    if (!editing) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/shop-claims/${editing.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(draft),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Save failed");
      toast({ title: "Claim updated" });
      setEditing(null);
      router.refresh();
    } catch (e) {
      toast({
        title: "Could not save claim",
        description: (e as Error).message,
        variant: "destructive",
      });
    } finally {
      setBusy(false);
    }
  };
  const modalAction = async (action: string) => {
    if (!editing) return;
    setBusy(true);
    try { await act(editing, action); toast({ title: action === "approveClaim" ? "Claim approved" : "Claim rejected" }); setEditing(null); router.refresh(); }
    catch (e) { toast({ title: "Action failed", description: (e as Error).message, variant: "destructive" }); }
    finally { setBusy(false); }
  };
  const fields: AdminRecordField<Record<string, unknown>>[] = [
    { key: "shopName", label: "Shop", disabled: true },
    { key: "userName", label: "Claimant", disabled: true },
    { key: "userEmail", label: "Email", type: "email", disabled: true },
    {
      key: "status",
      label: "Status",
      type: "select",
      options: ["PENDING", "APPROVED", "REJECTED"].map((v) => ({
        value: v,
        label: v,
      })),
    },
    { key: "note", label: "Note", type: "textarea" },
  ];
  if (!claims.length)
    return (
      <p className="rounded-xl border border-dashed p-5 text-sm text-muted-foreground">
        No pending shop claims.
      </p>
    );
  return (
    <div className="space-y-2">
      <AdminListControls
        selectedCount={selection.selectedCount}
        totalCount={claims.length}
        allSelected={selection.allSelected}
        partiallySelected={selection.partiallySelected}
        onToggleAll={selection.toggleAll}
        onClear={selection.clear}
        busy={busy}
        actions={[
          { value: "approveClaim", label: "Approve" },
          { value: "rejectClaim", label: "Reject", destructive: true },
        ]}
        onBulkAction={bulk}
        addLabel="Add claim"
        onAdd={() =>
          toast({
            title: "Claims are created by users",
            description: "Open a shop record to review ownership requests.",
          })
        }
      />
      <div className="overflow-hidden rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-[10px] uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="w-10 px-3 py-2">
                <Checkbox
                  checked={
                    selection.partiallySelected
                      ? "indeterminate"
                      : selection.allSelected
                  }
                  onCheckedChange={selection.toggleAll}
                  aria-label="Select all claims"
                />
              </th>
              <th className="px-3 py-2">Shop</th>
              <th className="px-3 py-2">Claimant</th>
              <th className="px-3 py-2">Created</th>
              <th className="px-3 py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {claims.map((c) => (
              <tr
                key={c.id}
                onClick={() => {
                  setEditing(c);
                  setDraft({ ...c });
                }}
                className="cursor-pointer border-b last:border-0 hover:bg-accent/40"
              >
                <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                  <Checkbox
                    checked={selection.isSelected(c.id)}
                    onCheckedChange={() => selection.toggle(c.id)}
                    aria-label={`Select claim for ${c.shopName}`}
                  />
                </td>
                <td className="px-3 py-2 font-medium">{c.shopName}</td>
                <td className="px-3 py-2 text-xs">
                  {c.userName}
                  <br />
                  <span className="text-muted-foreground">{c.userEmail}</span>
                </td>
                <td className="px-3 py-2 text-xs text-muted-foreground">
                  {new Date(c.createdAt).toLocaleDateString()}
                </td>
                <td className="px-3 py-2 text-xs">{c.status ?? "PENDING"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <AdminRecordDialog
        open={editing !== null}
        onOpenChange={(v) => !v && setEditing(null)}
        title="Edit ownership claim"
        value={draft}
        fields={fields}
        onChange={(k, v) => setDraft((d) => ({ ...d, [k]: v }))}
        onSubmit={save}
        busy={busy}
        submitLabel="Save changes"
        footerActions={<div className="mr-auto flex gap-2"><button type="button" className="rounded-full border px-3 py-1.5 text-xs" onClick={() => void modalAction("approveClaim")} disabled={busy}>Approve</button><button type="button" className="rounded-full border px-3 py-1.5 text-xs text-rose-600" onClick={() => void modalAction("rejectClaim")} disabled={busy}>Reject</button></div>}
      />
    </div>
  );
}
