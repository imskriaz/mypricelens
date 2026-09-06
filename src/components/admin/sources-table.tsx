"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/hooks/use-toast";
import { StatusBadge } from "@/components/site/shared";
import { timeAgo } from "@/lib/format";
import {
  AdminListControls,
  useAdminSelection,
} from "@/components/admin/admin-list-controls";
import {
  AdminRecordDialog,
  type AdminRecordField,
} from "@/components/admin/admin-record-dialog";

export type SubmissionRow = {
  id: string;
  submitterName: string;
  submitterEmail: string;
  submitterPhone: string;
  siteName: string;
  siteUrl: string;
  countryFlag: string;
  countryName: string;
  countryId?: string;
  siteCategory: string;
  providerType: string;
  dataNotes: string | null;
  categoriesCsv: string | null;
  notes: string | null;
  status: string;
  reviewNote: string | null;
  createdAt: string;
  createdShopId: string | null;
  createdProviderId: string | null;
};

export function SourcesTable({
  submissions,
}: {
  submissions: SubmissionRow[];
}) {
  const { toast } = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState("ALL");
  const [editing, setEditing] = useState<SubmissionRow | "new" | null>(null);
  const [draft, setDraft] = useState<Record<string, unknown>>({});
  const selection = useAdminSelection(submissions.map((s) => s.id));
  const list = useMemo(
    () =>
      filter === "ALL"
        ? submissions
        : submissions.filter((s) => s.status === filter),
    [filter, submissions],
  );
  const mutate = async (
    id: string,
    body: Record<string, unknown>,
    method = "POST",
  ) => {
    const res = await fetch(`/api/admin/submissions/${id}`, {
      method,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error ?? "Request failed");
    return json;
  };
  const bulk = async (action: string) => {
    setBusy(true);
    try {
      for (const id of selection.selectedIds) await mutate(id, { action });
      toast({ title: `${selection.selectedCount} submissions updated` });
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
    setBusy(true);
    try {
      const isNew = editing === "new";
      const res = await fetch(
        isNew
          ? "/api/admin/submissions"
          : `/api/admin/submissions/${editing?.id}`,
        {
          method: isNew ? "POST" : "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(draft),
        },
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Save failed");
      toast({ title: isNew ? "Submission added" : "Submission updated" });
      setEditing(null);
      router.refresh();
    } catch (e) {
      toast({
        title: "Could not save submission",
        description: (e as Error).message,
        variant: "destructive",
      });
    } finally {
      setBusy(false);
    }
  };
  const modalAction = async (action: string) => {
    if (!editing || typeof editing === "string") return;
    setBusy(true);
    try { await mutate(editing.id, { action }); toast({ title: action === "approve" ? "Submission approved" : "Submission rejected" }); setEditing(null); router.refresh(); }
    catch (e) { toast({ title: "Action failed", description: (e as Error).message, variant: "destructive" }); }
    finally { setBusy(false); }
  };
  const fields: AdminRecordField<Record<string, unknown>>[] = [
    { key: "siteName", label: "Site / provider name" },
    { key: "siteUrl", label: "Website", type: "url" },
    {
      key: "providerType",
      label: "Type",
      type: "select",
      options: [
        "SHOP",
        "MANUFACTURER",
        "TRANSPORT",
        "WHOLESALE",
        "FARM",
        "COLD_STORAGE",
        "DISTRIBUTOR",
      ].map((v) => ({ value: v, label: v })),
    },
    { key: "siteCategory", label: "Category" },
    { key: "submitterName", label: "Submitter" },
    { key: "submitterEmail", label: "Email", type: "email" },
    { key: "submitterPhone", label: "Phone" },
    {
      key: "status",
      label: "Status",
      type: "select",
      options: ["PENDING", "APPROVED", "REJECTED"].map((v) => ({
        value: v,
        label: v,
      })),
    },
    { key: "dataNotes", label: "Data notes", type: "textarea" },
    { key: "categoriesCsv", label: "Categories (CSV)", type: "textarea" },
    { key: "notes", label: "Notes", type: "textarea" },
    { key: "reviewNote", label: "Review note", type: "textarea" },
  ];
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="h-8 rounded-md border bg-background px-2 text-xs"
          aria-label="Filter submissions"
        >
          <option value="ALL">All statuses</option>
          <option value="PENDING">Pending</option>
          <option value="APPROVED">Approved</option>
          <option value="REJECTED">Rejected</option>
        </select>
        <span className="text-xs text-muted-foreground">
          {list.length} of {submissions.length}
        </span>
      </div>
      <AdminListControls
        selectedCount={selection.selectedCount}
        totalCount={list.length}
        allSelected={selection.allSelected}
        partiallySelected={selection.partiallySelected}
        onToggleAll={selection.toggleAll}
        onClear={selection.clear}
        busy={busy}
        actions={[
          { value: "approve", label: "Approve" },
          { value: "reject", label: "Reject", destructive: true },
        ]}
        onBulkAction={bulk}
        addLabel="Add submission"
        onAdd={() => {
          setEditing("new");
          setDraft({
            countryId: submissions[0]?.countryId ?? "",
            siteName: "",
            siteUrl: "https://",
            providerType: "SHOP",
            siteCategory: "grocery",
            submitterName: "",
            submitterEmail: "",
            submitterPhone: "",
            status: "PENDING",
            dataNotes: "",
            categoriesCsv: "",
            notes: "",
            reviewNote: "",
          });
        }}
      />
      <div className="overflow-hidden rounded-xl border bg-card">
        <div className="overflow-x-auto">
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
                    aria-label="Select all submissions"
                  />
                </th>
                <th className="px-3 py-2">Submission</th>
                <th className="px-3 py-2">Submitter</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Created</th>
              </tr>
            </thead>
            <tbody>
              {list.map((s) => (
                <tr
                  key={s.id}
                  onClick={() => {
                    setEditing(s);
                    setDraft({ ...s });
                  }}
                  className="cursor-pointer border-b last:border-0 hover:bg-accent/40"
                >
                  <td
                    className="px-3 py-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Checkbox
                      checked={selection.isSelected(s.id)}
                      onCheckedChange={() => selection.toggle(s.id)}
                      aria-label={`Select ${s.siteName}`}
                    />
                  </td>
                  <td className="px-3 py-2">
                    <div className="font-medium">
                      {s.countryFlag} {s.siteName}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {s.providerType} ·{" "}
                      {s.siteUrl ? (
                        <a
                          href={s.siteUrl}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {s.siteUrl.replace(/^https?:\/\//, "")}{" "}
                          <ExternalLink className="inline size-3" />
                        </a>
                      ) : (
                        "—"
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-2 text-xs">
                    {s.submitterName}
                    <br />
                    <span className="text-muted-foreground">
                      {s.submitterEmail}
                    </span>
                  </td>
                  <td className="px-3 py-2">
                    <StatusBadge status={s.status} />
                  </td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">
                    {timeAgo(s.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <AdminRecordDialog
        open={editing !== null}
        onOpenChange={(v) => !v && setEditing(null)}
        title={editing === "new" ? "Add submission" : "Edit submission"}
        description="Review and update every submission field."
        value={draft}
        fields={fields}
        onChange={(k, v) => setDraft((d) => ({ ...d, [k]: v }))}
        onSubmit={save}
        busy={busy}
        submitLabel={editing === "new" ? "Add submission" : "Save changes"}
        footerActions={typeof editing !== "string" && editing ? <div className="mr-auto flex gap-2"><button type="button" className="rounded-full border px-3 py-1.5 text-xs" onClick={() => void modalAction("approve")} disabled={busy}>Approve</button><button type="button" className="rounded-full border px-3 py-1.5 text-xs text-rose-600" onClick={() => void modalAction("reject")} disabled={busy}>Reject</button></div> : null}
      />
    </div>
  );
}
