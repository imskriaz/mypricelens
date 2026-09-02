"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, EyeOff, Loader2, Users } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

type CategoryRow = {
  id: string;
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

  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-[10px] uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-2 font-medium">Category</th>
              <th className="px-3 py-2 font-medium">Country</th>
              <th className="px-3 py-2 font-medium">Origin</th>
              <th className="px-3 py-2 font-medium text-right">Products</th>
              <th className="px-3 py-2 font-medium">Status</th>
              <th className="px-3 py-2 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {categories.map((cat) => (
              <tr key={cat.id} className={cn("border-b last:border-0 hover:bg-accent/40", cat.status !== "ACTIVE" && "opacity-70")}>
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
                <td className="px-3 py-2.5 text-right">
                  <div className="inline-flex gap-1.5">
                    {busyId === cat.id ? (
                      <Loader2 className="size-4 animate-spin text-muted-foreground" />
                    ) : cat.status === "ACTIVE" ? (
                      <button
                        onClick={() => setStatus(cat.id, "HIDDEN")}
                        className="flex items-center gap-1 rounded-full border bg-card px-2.5 py-1 text-[11px] font-medium hover:bg-accent"
                      >
                        <EyeOff className="size-3" /> Hide
                      </button>
                    ) : (
                      <button
                        onClick={() => setStatus(cat.id, "ACTIVE")}
                        className="flex items-center gap-1 rounded-full bg-primary px-2.5 py-1 text-[11px] font-semibold text-primary-foreground hover:bg-primary/90"
                      >
                        <Check className="size-3" /> Activate
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {!categories.length ? (
              <tr><td colSpan={6} className="px-3 py-8 text-center text-muted-foreground">No categories.</td></tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
