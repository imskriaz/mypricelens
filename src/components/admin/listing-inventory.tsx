"use client";

import { useMemo, useState } from "react";
import { ExternalLink, Link2, Loader2, Merge, PackagePlus, ShieldCheck, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { AdminListControls, useAdminSelection } from "@/components/admin/admin-list-controls";
import { AdminRecordDialog } from "@/components/admin/admin-record-dialog";

export type InventorySourceRow = {
  id: string;
  shopId: string;
  shopName: string;
  shopFlag: string;
  countryId: string;
  listingId: string | null;
  productId: string | null;
  productName: string | null;
  url: string;
  kind: string;
  itemLocator: string | null;
  status: string;
  origin: string;
  decision: string | null;
  candidateName: string | null;
  candidateUnit: string | null;
  candidatePrice: number | null;
  isPrimary: boolean;
  lastSeenAt: string;
};

type ProductOption = { id: string; countryId: string; name: string; unit: string };

export function ListingInventory({ sources, products }: { sources: InventorySourceRow[]; products: ProductOption[] }) {
  const router = useRouter();
  const { toast } = useToast();
  const shops = useMemo(() => [...new Map(sources.map((source) => [source.shopId, { id: source.shopId, name: source.shopName, flag: source.shopFlag }])).values()], [sources]);
  const [shopId, setShopId] = useState(shops[0]?.id ?? "");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [mergeTargets, setMergeTargets] = useState<Record<string, string>>({});
  const [kinds, setKinds] = useState<Record<string, string>>({});
  const [locators, setLocators] = useState<Record<string, string>>({});
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [editing, setEditing] = useState<InventorySourceRow | null>(null);
  const [adding, setAdding] = useState(false);
  const [addDraft, setAddDraft] = useState<Record<string, unknown>>({ shopId: shops[0]?.id ?? "", url: "", kind: "DETAIL_PAGE", itemLocator: "", candidateName: "" });
  const visibleSourceIds = sources.filter((source) => statusFilter === "ALL" || source.status === statusFilter).map((source) => source.id);
  const selection = useAdminSelection(visibleSourceIds);

  const act = async (source: InventorySourceRow, action: "approve" | "merge" | "createProduct" | "reject") => {
    setBusyId(source.id);
    try {
      const response = await fetch(`/api/admin/listing-sources/${source.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action,
          productId: mergeTargets[source.id] || undefined,
          kind: kinds[source.id] ?? source.kind,
          itemLocator: locators[source.id] ?? source.itemLocator,
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Inventory review failed");
      toast({ title: action === "reject" ? "Link rejected" : "Inventory link approved", description: action === "createProduct" ? "A new product and shop listing were created." : "The reviewed link is ready for harvesting." });
      router.refresh();
    } catch (error) {
      toast({ title: "Could not review link", description: error instanceof Error ? error.message : "Try again", variant: "destructive" });
    } finally {
      setBusyId(null);
    }
  };

  const bulkAction = async (action: string) => {
    const ids = [...selection.selectedIds];
    for (const id of ids) {
      const source = sources.find((row) => row.id === id);
      if (source) await act(source, action === "approve" && !source.productId ? "createProduct" : action as "approve" | "reject");
    }
    selection.clear();
  };

  if (!shops.length) return <p className="rounded-xl border border-dashed py-10 text-center text-sm text-muted-foreground">No inventory links yet. Approved listing URLs and discovered product links will appear here.</p>;

  return (
    <div className="space-y-3">
      <div className="rounded-xl border bg-card p-3.5">
        <div className="flex items-start gap-2"><Link2 className="mt-0.5 size-4 text-primary" /><div><p className="text-sm font-bold">Product link inventory</p><p className="text-xs text-muted-foreground">Every fetch target is retained. Detail pages can be public links; shared list/API pages require a stable item locator.</p></div></div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="Filter inventory links by status" className="h-9 rounded-full border bg-card px-3 text-xs font-medium">
          <option value="ALL">All statuses</option><option value="PENDING">Pending</option><option value="ACTIVE">Active</option><option value="REJECTED">Rejected</option><option value="DEAD">Dead</option>
        </select>
      </div>
      <AdminListControls
        selectedCount={selection.selectedCount}
        totalCount={sources.filter((source) => statusFilter === "ALL" || source.status === statusFilter).length}
        allSelected={selection.allSelected}
        partiallySelected={selection.partiallySelected}
        onToggleAll={selection.toggleAll}
        onClear={selection.clear}
        actions={[{ value: "approve", label: "Approve links" }, { value: "reject", label: "Reject links", destructive: true }]}
        onBulkAction={bulkAction}
        addLabel="Add link"
        onAdd={() => { setAddDraft((current) => ({ ...current, shopId: shopId || shops[0]?.id || "" })); setAdding(true); }}
      />
      <Tabs value={shopId} onValueChange={setShopId}>
        <TabsList className="h-auto max-w-full justify-start overflow-x-auto rounded-full p-1">
          {shops.map((shop) => <TabsTrigger key={shop.id} value={shop.id} className="shrink-0 rounded-full px-3 text-xs">{shop.flag} {shop.name}</TabsTrigger>)}
        </TabsList>
        {shops.map((shop) => (
          <TabsContent key={shop.id} value={shop.id} className="mt-3 space-y-2">
            {sources.filter((source) => source.shopId === shop.id && (statusFilter === "ALL" || source.status === statusFilter)).map((source) => {
              const pending = source.status === "PENDING";
              const availableProducts = products.filter((product) => product.countryId === source.countryId);
              return (
                <article key={source.id} className={cn("rounded-xl border bg-card p-3", pending && "border-amber-400/50")}>
                  <div className="flex min-w-0 items-start gap-2">
                    <input type="checkbox" checked={selection.isSelected(source.id)} onChange={() => selection.toggle(source.id)} aria-label={`Select ${source.candidateName ?? source.url}`} className="mt-1 size-4 rounded border" />
                    <span className={cn("mt-0.5 rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase", source.status === "ACTIVE" ? "bg-emerald-500/10 text-emerald-700" : source.status === "PENDING" ? "bg-amber-500/10 text-amber-700" : "bg-muted text-muted-foreground")}>{source.status}</span>
                    <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setEditing(source)}><p className="truncate text-sm font-semibold">{source.candidateName ?? source.productName ?? "Unlabelled product link"}</p><span className="flex items-center gap-1 truncate text-[11px] text-primary hover:underline">{source.url}<ExternalLink className="size-3 shrink-0" /></span></button>
                    <span className="shrink-0 text-[10px] text-muted-foreground">{source.origin}{source.isPrimary ? " · primary" : ""}</span>
                  </div>
                  <div className="mt-2 grid gap-2 sm:grid-cols-[10rem_1fr]">
                    <select aria-label="Source kind" className="h-9 rounded-md border bg-background px-2 text-xs" value={kinds[source.id] ?? source.kind} onChange={(event) => setKinds((current) => ({ ...current, [source.id]: event.target.value }))} disabled={!pending}>
                      <option value="DETAIL_PAGE">Detail page</option><option value="LIST_PAGE">List page</option><option value="CATEGORY_PAGE">Category page</option><option value="API_ENDPOINT">API endpoint</option>
                    </select>
                    <Input aria-label="Stable item locator" placeholder="Stable item locator for shared pages (CSS, product ID, or JSON path)" value={locators[source.id] ?? source.itemLocator ?? ""} onChange={(event) => setLocators((current) => ({ ...current, [source.id]: event.target.value }))} disabled={!pending} />
                  </div>
                  <p className="mt-2 text-[11px] text-muted-foreground">{source.productName ? `Product: ${source.productName}` : "Unmatched discovery"}{source.candidateUnit ? ` · ${source.candidateUnit}` : ""}{source.candidatePrice != null ? ` · last seen ${source.candidatePrice}` : ""}</p>
                  {pending ? <div className="mt-3 flex flex-wrap items-center gap-2 border-t pt-3">
                    {source.productId ? <Button size="sm" onClick={() => act(source, "approve")} disabled={busyId === source.id}><ShieldCheck className="size-3.5" /> Approve link</Button> : <Button size="sm" onClick={() => act(source, "createProduct")} disabled={busyId === source.id}><PackagePlus className="size-3.5" /> Create new product</Button>}
                    <select aria-label="Product to merge" className="h-8 min-w-44 max-w-full rounded-md border bg-background px-2 text-xs" value={mergeTargets[source.id] ?? ""} onChange={(event) => setMergeTargets((current) => ({ ...current, [source.id]: event.target.value }))}><option value="">Merge with existing…</option>{availableProducts.map((product) => <option key={product.id} value={product.id}>{product.name} · {product.unit}</option>)}</select>
                    <Button size="sm" variant="outline" onClick={() => act(source, "merge")} disabled={busyId === source.id || !mergeTargets[source.id]}><Merge className="size-3.5" /> Merge</Button>
                    <Button size="sm" variant="ghost" className="text-destructive" onClick={() => act(source, "reject")} disabled={busyId === source.id}>{busyId === source.id ? <Loader2 className="size-3.5 animate-spin" /> : <X className="size-3.5" />} Reject</Button>
                  </div> : null}
                </article>
              );
            })}
          </TabsContent>
        ))}
      </Tabs>
      <AdminRecordDialog
        open={Boolean(editing)}
        onOpenChange={(open) => !open && setEditing(null)}
        title={editing ? `Edit ${editing.candidateName ?? editing.productName ?? "inventory link"}` : "Edit inventory link"}
        description="Review source metadata and apply an action."
        value={(editing ? { kind: editing.kind, itemLocator: editing.itemLocator ?? "", reviewNote: "", status: editing.status } : { kind: "DETAIL_PAGE", itemLocator: "", reviewNote: "", status: "PENDING" }) as Record<string, unknown>}
        fields={[
          { key: "kind", label: "Source kind", type: "select", options: [{ value: "DETAIL_PAGE", label: "Detail page" }, { value: "LIST_PAGE", label: "List page" }, { value: "CATEGORY_PAGE", label: "Category page" }, { value: "API_ENDPOINT", label: "API endpoint" }] },
          { key: "itemLocator", label: "Stable item locator", placeholder: "CSS selector, product ID, or JSON path" },
          { key: "status", label: "Status", disabled: true },
          { key: "reviewNote", label: "Review note", type: "textarea" },
        ]}
        onChange={(key, value) => {
          if (!editing) return;
          if (key === "kind") setKinds((current) => ({ ...current, [editing.id]: String(value) }));
          if (key === "itemLocator") setLocators((current) => ({ ...current, [editing.id]: String(value) }));
        }}
        footerActions={editing ? <div className="flex flex-wrap gap-2"><Button type="button" variant="ghost" className="text-destructive" onClick={() => act(editing, "reject")} disabled={busyId === editing.id}>Reject</Button>{editing.productId ? <Button type="button" onClick={() => act(editing, "approve")} disabled={busyId === editing.id}>Approve</Button> : <Button type="button" onClick={() => act(editing, "createProduct")} disabled={busyId === editing.id}>Create product</Button>}<Button type="button" variant="outline" onClick={() => act(editing, "merge")} disabled={busyId === editing.id || !mergeTargets[editing.id]}>Merge</Button></div> : null}
      >
        {editing ? <div className="space-y-1.5"><label htmlFor="inventory-merge-target" className="text-sm font-medium">Merge with product</label><select id="inventory-merge-target" value={mergeTargets[editing.id] ?? ""} onChange={(event) => setMergeTargets((current) => ({ ...current, [editing.id]: event.target.value }))} className="h-9 w-full rounded-md border bg-background px-3 text-sm"><option value="">Choose existing product…</option>{products.filter((product) => product.countryId === editing.countryId).map((product) => <option key={product.id} value={product.id}>{product.name} · {product.unit}</option>)}</select></div> : null}
      </AdminRecordDialog>
      <AdminRecordDialog
        open={adding}
        onOpenChange={setAdding}
        title="Add inventory link"
        description="Create a pending source link for review and approval."
        value={addDraft}
        fields={[{ key: "shopId", label: "Shop", type: "select", options: shops.map((shop) => ({ value: shop.id, label: `${shop.flag} ${shop.name}` })) }, { key: "url", label: "Source URL", type: "url" }, { key: "kind", label: "Source kind", type: "select", options: [{ value: "DETAIL_PAGE", label: "Detail page" }, { value: "LIST_PAGE", label: "List page" }, { value: "CATEGORY_PAGE", label: "Category page" }, { value: "API_ENDPOINT", label: "API endpoint" }] }, { key: "itemLocator", label: "Stable item locator" }, { key: "candidateName", label: "Candidate product name" }]}
        onChange={(key, value) => setAddDraft((current) => ({ ...current, [key]: value }))}
        onSubmit={async () => {
          try {
            const response = await fetch("/api/admin/listing-sources", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(addDraft) });
            const payload = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(payload.error ?? "Could not add source link");
            toast({ title: "Inventory link added", description: "The link is pending review." }); setAdding(false); router.refresh();
          } catch (error) { toast({ title: "Could not add link", description: error instanceof Error ? error.message : "Try again", variant: "destructive" }); }
        }}
        submitLabel="Add link"
      />
    </div>
  );
}
