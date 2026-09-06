"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { EyeOff, Check, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { StatusBadge } from "@/components/site/shared";
import { cn } from "@/lib/utils";

export type ProductRow = {
  id: string;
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
};

export function ProductsTable({
  products,
  filters,
}: {
  products: ProductRow[];
  filters: { origin: string; status: string };
}) {
  const { toast } = useToast();
  const router = useRouter();
  const params = useSearchParams();
  const [busy, setBusy] = useState<string | null>(null);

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

  return (
    <div className="space-y-3">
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
              <th className="px-3 py-2 font-medium">Product</th>
              <th className="px-3 py-2 font-medium">Product reference</th>
              <th className="px-3 py-2 font-medium">Origin</th>
              <th className="px-3 py-2 font-medium">Status</th>
              <th className="px-3 py-2 font-medium text-right">Listings</th>
              <th className="px-3 py-2 font-medium text-right">Reports</th>
              <th className="px-3 py-2 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {products.map((p) => (
              <tr key={p.id} className="border-b last:border-0 hover:bg-accent/40">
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
                <td className="px-3 py-2.5 text-right">
                  <div className="flex justify-end gap-1">
                    {p.status !== "ACTIVE" ? (
                      <Button size="sm" variant="outline" className="rounded-full" disabled={busy === p.id} onClick={() => act(p.id, "activate")}>
                        {busy === p.id ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />} Activate
                      </Button>
                    ) : (
                      <Button size="sm" variant="outline" className="rounded-full text-rose-600 hover:text-rose-700" disabled={busy === p.id} onClick={() => act(p.id, "hide")}>
                        <EyeOff className="size-3.5" /> Hide
                      </Button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {!products.length ? (
              <tr><td colSpan={7} className="px-3 py-8 text-center text-muted-foreground">No products match.</td></tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
