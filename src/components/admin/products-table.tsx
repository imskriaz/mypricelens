"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useToast } from "@/hooks/use-toast";
import { StatusBadge } from "@/components/site/shared";
import { cn } from "@/lib/utils";
import { Checkbox } from "@/components/ui/checkbox";
import { AdminListControls, useAdminSelection } from "@/components/admin/admin-list-controls";
import { AdminRecordDialog, type AdminRecordField } from "@/components/admin/admin-record-dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ExternalLink, Link2 } from "lucide-react";

export type ProductRow = {
  id: string;
  countryId: string;
  categoryId: string;
  slug: string;
  name: string;
  emoji: string;
  unit: string;
  matchKey: string;
  origin: string;
  status: string;
  countrySlug: string;
  countryFlag: string;
  categoryName: string;
  listings: number;
  reports: number;
  submittedByName: string | null;
  shopLinks: { shopId: string; shopName: string; shopColor: string; links: { id: string; url: string; kind: string; status: string; isPrimary: boolean; candidatePrice: number | null; itemLocator: string | null }[] }[];
};

export function ProductsTable({
  products,
  filters,
  countries = [],
  categories = [],
}: {
  products: ProductRow[];
  filters: { origin: string; status: string };
  countries?: { id: string; name: string; flag: string }[];
  categories?: { id: string; countryId: string; name: string }[];
}) {
  const { toast } = useToast();
  const router = useRouter();
  const params = useSearchParams();
  const [busy, setBusy] = useState<string | null>(null);
  const selection = useAdminSelection(products.map((product) => product.id));
  const [editing, setEditing] = useState<ProductRow | "new" | null>(null);
  const [draft, setDraft] = useState<Record<string, unknown>>({});

  const setFilter = (key: string, value: string) => {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    router.replace(`/admin/products${next.toString() ? "?" + next.toString() : ""}`, { scroll: false });
  };

  const act = async (id: string, action: "activate" | "hide") => {
    setBusy(id);
    try {
      const res = await fetch(`/api/admin/products/${id}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      toast({ title: action === "activate" ? "Product activated" : "Product hidden" });
      router.refresh();
    } catch (e) {
      toast({ title: "Action failed", description: (e as Error).message, variant: "destructive" });
    } finally {
      setBusy(null);
    }
  };
  const open = (product: ProductRow) => { setEditing(product); setDraft({ ...product }); };
  const save = async () => {
    setBusy("dialog");
    try {
      const target = editing === "new" ? "/api/admin/products" : `/api/admin/products/${editing?.id}`;
      const res = await fetch(target, { method: editing === "new" ? "POST" : "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(draft) }); const json = await res.json(); if (!res.ok) throw new Error(json.error ?? "Save failed");
      toast({ title: editing === "new" ? "Product added" : "Product updated" }); setEditing(null); router.refresh();
    } catch (error) { toast({ title: "Could not save product", description: (error as Error).message, variant: "destructive" }); } finally { setBusy(null); }
  };
  const bulk = async (action: string) => { setBusy("bulk"); for (const id of selection.selectedIds) await act(id, action as "activate" | "hide"); selection.clear(); setBusy(null); };
  const editFields: AdminRecordField<Record<string, unknown>>[] = [
    { key: "name", label: "Name" }, { key: "slug", label: "Slug" }, { key: "unit", label: "Unit" }, { key: "matchKey", label: "Match key" }, { key: "emoji", label: "Emoji" }, { key: "brand", label: "Brand" }, { key: "description", label: "Description", type: "textarea" }, { key: "note", label: "Editorial note", type: "textarea" }, { key: "imageUrl", label: "Image URL", type: "url" },
    { key: "origin", label: "Origin", type: "select", options: ["PROVIDER", "COMMUNITY"].map((value) => ({ value, label: value })) }, { key: "status", label: "Status", type: "select", options: ["ACTIVE", "PENDING", "HIDDEN"].map((value) => ({ value, label: value })) },
    { key: "countryId", label: "Country", type: "select", options: countries.map((country) => ({ value: country.id, label: `${country.flag} ${country.name}` })) }, { key: "categoryId", label: "Category", type: "select", options: categories.map((category) => ({ value: category.id, label: category.name })) },
  ];

  return (
    <div className="space-y-3">
      <AdminListControls selectedCount={selection.selectedCount} totalCount={products.length} allSelected={selection.allSelected} partiallySelected={selection.partiallySelected} onToggleAll={selection.toggleAll} onClear={selection.clear} busy={busy !== null} actions={[{ value: "activate", label: "Activate" }, { value: "hide", label: "Hide", destructive: true }]} onBulkAction={bulk} addLabel="Add product" onAdd={() => { setEditing("new"); setDraft({ name: "", slug: "", unit: "", matchKey: "", emoji: "📦", brand: "", description: "", note: "", imageUrl: "", origin: "PROVIDER", status: "ACTIVE", countryId: countries[0]?.id ?? "", categoryId: categories[0]?.id ?? "" }); }} />
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex overflow-hidden rounded-full border">
          {[
            { v: "", label: "All origins" },
            { v: "PROVIDER", label: "Provider" },
            { v: "COMMUNITY", label: "Community" },
          ].map((t) => (
            <button
              key={t.v}
              onClick={() => setFilter("origin", t.v)}
              className={cn(
                "px-3 py-1.5 text-xs font-medium",
                filters.origin === t.v ? "bg-primary text-primary-foreground" : "bg-card text-muted-foreground hover:bg-accent"
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="flex overflow-hidden rounded-full border">
          {[
            { v: "", label: "Any status" },
            { v: "ACTIVE", label: "Active" },
            { v: "PENDING", label: "Pending" },
            { v: "HIDDEN", label: "Hidden" },
          ].map((t) => (
            <button
              key={t.v}
              onClick={() => setFilter("status", t.v)}
              className={cn(
                "px-3 py-1.5 text-xs font-medium",
                filters.status === t.v ? "bg-primary text-primary-foreground" : "bg-card text-muted-foreground hover:bg-accent"
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
        <span className="ml-auto text-xs text-muted-foreground">{products.length} products</span>
      </div>

      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full min-w-[760px] text-sm">
          <thead>
            <tr className="border-b bg-muted/50 text-left text-[11px] uppercase tracking-wide text-muted-foreground">
              <th className="w-10 px-3 py-2"><Checkbox checked={selection.partiallySelected ? "indeterminate" : selection.allSelected} onCheckedChange={selection.toggleAll} aria-label="Select all products" /></th><th className="px-3 py-2 font-medium">Product</th>
              <th className="px-3 py-2 font-medium">Product reference</th>
              <th className="px-3 py-2 font-medium">Origin</th>
              <th className="px-3 py-2 font-medium">Status</th>
              <th className="px-3 py-2 font-medium text-right">Listings</th>
              <th className="px-3 py-2 font-medium text-right">Reports</th>
            </tr>
          </thead>
          <tbody>
            {products.map((p) => (
              <tr key={p.id} onClick={() => open(p)} className="cursor-pointer border-b last:border-0 hover:bg-accent/40">
                <td className="px-3 py-2.5" onClick={(event) => event.stopPropagation()}><Checkbox checked={selection.isSelected(p.id)} onCheckedChange={() => selection.toggle(p.id)} aria-label={`Select ${p.name}`} /></td>
                <td className="px-3 py-2.5">
                  <Link href={`/${p.countrySlug}/marketplace/products/${p.slug}`} className="flex items-center gap-2 font-medium hover:text-primary">
                    <span className="text-base">{p.emoji}</span>
                    <span className="min-w-0">
                      <span className="block max-w-56 truncate">
                        {p.countryFlag} {p.name}
                      </span>
                      <span className="block text-[10px] font-normal text-muted-foreground">
                        {p.categoryName}{p.unit ? ` · ${p.unit}` : ""}
                        {p.submittedByName ? ` · by ${p.submittedByName}` : ""}
                      </span>
                    </span>
                  </Link>
                </td>
                <td className="px-3 py-2.5"><code className="rounded bg-muted px-1.5 py-0.5 text-[10px]">{p.matchKey}</code></td>
                <td className="px-3 py-2.5">
                  <span className={cn(
                    "rounded px-1.5 py-0.5 text-[10px] font-bold uppercase",
                    p.origin === "COMMUNITY"
                      ? "bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
                      : "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                  )}>
                    {p.origin}
                  </span>
                </td>
                <td className="px-3 py-2.5"><StatusBadge status={p.status} /></td>
                <td className="px-3 py-2.5 text-right tabular-nums">{p.listings}</td>
                <td className="px-3 py-2.5 text-right tabular-nums text-amber-600 dark:text-amber-400">{p.reports}</td>
              </tr>
            ))}
            {!products.length ? (
              <tr><td colSpan={8} className="px-3 py-8 text-center text-muted-foreground">No products match.</td></tr>
            ) : null}
          </tbody>
        </table>
      </div>
      <AdminRecordDialog open={editing !== null} onOpenChange={(value) => !value && setEditing(null)} title={editing === "new" ? "Add product" : "Edit product"} description="Edit catalog fields and review every shop link attached to this product." value={draft} fields={editFields} onChange={(key, value) => setDraft((current) => ({ ...current, [key]: value }))} onSubmit={save} busy={busy === "dialog"} submitLabel={editing === "new" ? "Add product" : "Save changes"}>
        {editing !== "new" && editing ? <ProductLinksEditor links={editing.shopLinks} /> : null}
      </AdminRecordDialog>
    </div>
  );
}

function ProductLinksEditor({ links }: { links: ProductRow["shopLinks"] }) {
  const [shopId, setShopId] = useState(links[0]?.shopId ?? "");
  if (!links.length) return <div className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground"><Link2 className="mr-1 inline size-3.5" />No shop links yet. Approve a discovered or submitted link from the inventory queue.</div>;
  return <div className="space-y-2 rounded-xl border bg-muted/20 p-3"><div className="flex items-center gap-2 text-sm font-semibold"><Link2 className="size-4 text-primary" /> Shop links</div><Tabs value={shopId} onValueChange={setShopId}><TabsList className="h-auto max-w-full justify-start overflow-x-auto rounded-full p-1">{links.map((shop) => <TabsTrigger key={shop.shopId} value={shop.shopId} className="shrink-0 rounded-full px-3 text-xs">{shop.shopName}</TabsTrigger>)}</TabsList>{links.map((shop) => <TabsContent key={shop.shopId} value={shop.shopId} className="mt-2 space-y-1.5">{shop.links.length ? shop.links.map((link) => <div key={link.id} className="rounded-lg border bg-background p-2 text-xs"><div className="flex items-center gap-2"><span className={link.status === "ACTIVE" ? "text-emerald-600" : "text-amber-600"}>{link.status}</span><span className="rounded bg-muted px-1.5 py-0.5 text-[10px]">{link.kind}</span>{link.isPrimary ? <span className="text-[10px] text-muted-foreground">primary</span> : null}<a href={link.url} target="_blank" rel="noopener noreferrer nofollow" className="ml-auto text-primary hover:underline"><ExternalLink className="size-3.5" /></a></div><p className="mt-1 break-all text-[11px] text-muted-foreground">{link.url}</p>{link.itemLocator ? <p className="mt-1 text-[10px] text-muted-foreground">locator: {link.itemLocator}</p> : null}{link.candidatePrice != null ? <p className="mt-1 text-[10px] text-muted-foreground">last observed: {link.candidatePrice}</p> : null}</div>) : <p className="text-xs text-muted-foreground">No links for this shop.</p>}</TabsContent>)}</Tabs></div>;
}
