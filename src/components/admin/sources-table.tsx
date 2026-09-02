"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronDown, Loader2, X, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/hooks/use-toast";
import { StatusBadge } from "@/components/site/shared";
import { timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";

export type SubmissionRow = {
  id: string;
  submitterName: string;
  submitterEmail: string;
  submitterPhone: string;
  siteName: string;
  siteUrl: string;
  countryFlag: string;
  countryName: string;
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

const TYPE_CHIP: Record<string, { label: string; cls: string }> = {
  SHOP: { label: "shop · sync", cls: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300" },
  MANUFACTURER: { label: "manufacturer", cls: "bg-violet-100 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300" },
  TRANSPORT: { label: "transport", cls: "bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300" },
  WHOLESALE: { label: "wholesale", cls: "bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300" },
  FARM: { label: "farm", cls: "bg-lime-100 text-lime-700 dark:bg-lime-950/60 dark:text-lime-300" },
};

export function SourcesTable({ submissions }: { submissions: SubmissionRow[] }) {
  const { toast } = useToast();
  const router = useRouter();
  const [expanded, setExpanded] = useState<string | null>(submissions[0]?.id ?? null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reviewNote, setReviewNote] = useState("");
  const [runFirstSync, setRunFirstSync] = useState(true);

  const act = async (id: string, action: "approve" | "reject") => {
    setBusyId(id);
    try {
      const res = await fetch(`/api/admin/submissions/${id}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, reviewNote: reviewNote.trim() || null, runFirstSync }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      let description: string;
      if (action === "approve") {
        if (json.providerId) {
          description = "Listed in the provider directory (Providers page).";
        } else {
          description = `Shop ${json.shopStatus}`;
          if (json.firstRun) {
            description += ` · first sync: ${json.firstRun.status} (${json.firstRun.itemsUpdated} updates)`;
          } else {
            description += " (run its first sync from the Shops page)";
          }
        }
      } else {
        description = reviewNote.trim() || "Submission rejected.";
      }
      toast({
        title: action === "approve" ? "Approved" : "Rejected",
        description,
      });
      setReviewNote("");
      router.refresh();
    } catch (e) {
      toast({ title: "Action failed", description: (e as Error).message, variant: "destructive" });
    } finally {
      setBusyId(null);
    }
  };

  if (!submissions.length) {
    return <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">No submissions yet — the public form feeds this queue.</p>;
  }

  return (
    <div className="space-y-2">
      {submissions.map((s) => {
        const open = expanded === s.id;
        const isShop = (s.providerType ?? "SHOP") === "SHOP";
        const typeChip = TYPE_CHIP[s.providerType ?? "SHOP"] ?? TYPE_CHIP.SHOP;
        return (
          <div key={s.id} className={cn("rounded-xl border bg-card", open && "shadow-sm")}>
            <button
              onClick={() => setExpanded(open ? null : s.id)}
              className="flex w-full items-center gap-3 px-3 py-2.5 text-left"
            >
              <span className="text-lg">{s.countryFlag}</span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="truncate text-sm font-semibold">{s.siteName}</span>
                  <span className={cn("shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase", typeChip.cls)}>{typeChip.label}</span>
                  <StatusBadge status={s.status} />
                </span>
                <span className="block truncate text-[11px] text-muted-foreground">
                  {s.siteUrl ? s.siteUrl.replace(/^https?:\/\//, "") + " · " : ""}{s.siteCategory} · {timeAgo(s.createdAt)}
                </span>
              </span>
              <span className="hidden text-[11px] text-muted-foreground sm:block">{s.submitterName}</span>
              <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
            </button>

            {open ? (
              <div className="space-y-3 border-t px-3 py-3">
                <div className="grid gap-2 text-xs sm:grid-cols-3">
                  <div className="rounded-lg bg-muted/50 p-2.5">
                    <p className="mb-1 font-semibold uppercase tracking-wide text-muted-foreground">Submitter</p>
                    <p className="font-medium">{s.submitterName}</p>
                    <p className="text-muted-foreground">{s.submitterEmail}</p>
                    <p className="text-muted-foreground">{s.submitterPhone}</p>
                  </div>
                  <div className="rounded-lg bg-muted/50 p-2.5">
                    <p className="mb-1 font-semibold uppercase tracking-wide text-muted-foreground">{isShop ? "Website" : "Provider"}</p>
                    {s.siteUrl ? (
                      <a href={s.siteUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 font-medium text-primary hover:underline">
                        {s.siteName} <ExternalLink className="size-3" />
                      </a>
                    ) : (
                      <p className="font-medium">{s.siteName}</p>
                    )}
                    <p className="text-muted-foreground">{s.countryName} · {isShop ? s.siteCategory : typeChip.label}</p>
                  </div>
                  <div className="rounded-lg bg-muted/50 p-2.5">
                    <p className="mb-1 font-semibold uppercase tracking-wide text-muted-foreground">Review</p>
                    {s.status === "PENDING" ? (
                      <p className="text-muted-foreground">Awaiting decision</p>
                    ) : (
                      <>
                        <StatusBadge status={s.status} />
                        <p className="mt-1 text-muted-foreground">{s.reviewNote ?? "—"}</p>
                        {s.createdShopId ? <p className="mt-1 text-[11px] text-primary">→ shop {s.createdShopId.slice(-6)}</p> : null}
                        {s.createdProviderId ? <p className="mt-1 text-[11px] text-primary">→ provider {s.createdProviderId.slice(-6)}</p> : null}
                      </>
                    )}
                  </div>
                </div>

                <div className="rounded-lg bg-muted/50 p-2.5 text-xs">
                  <p className="mb-1 font-semibold uppercase tracking-wide text-muted-foreground">{isShop ? "Data to track" : "About the provider"}</p>
                  <p className="leading-relaxed text-foreground/90">{s.dataNotes}</p>
                  {s.categoriesCsv ? (
                    <p className="mt-1.5 text-muted-foreground">Categories: {s.categoriesCsv}</p>
                  ) : null}
                  {s.notes ? <p className="mt-1.5 italic text-muted-foreground">“{s.notes}”</p> : null}
                </div>

                {s.status === "PENDING" ? (
                  <div className="space-y-2 rounded-lg border border-dashed p-2.5">
                    <Textarea
                      rows={2}
                      placeholder="Review note (visible on the submission & to the submitter)…"
                      value={reviewNote}
                      onChange={(e) => setReviewNote(e.target.value)}
                    />
                    {isShop ? (
                      <label className="flex items-center gap-2 text-xs text-muted-foreground">
                        <Checkbox checked={runFirstSync} onCheckedChange={(v) => setRunFirstSync(Boolean(v))} />
                        Run first sync immediately (builds the catalog from the country&apos;s canonical products — deterministic matching)
                      </label>
                    ) : null}
                    <div className="flex gap-2">
                      <Button onClick={() => act(s.id, "approve")} disabled={busyId === s.id} size="sm" className="rounded-full">
                        {busyId === s.id ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />} Approve → {isShop ? "create shop" : "list provider"}
                      </Button>
                      <Button onClick={() => act(s.id, "reject")} disabled={busyId === s.id} size="sm" variant="outline" className="rounded-full text-rose-600 hover:text-rose-700">
                        <X className="size-3.5" /> Reject
                      </Button>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
