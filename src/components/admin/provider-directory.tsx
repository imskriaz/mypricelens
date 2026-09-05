"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BadgeCheck, Loader2, MapPin, ShieldQuestion, X } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { providerTypeLabel } from "@/lib/provider-meta";
import { useUrlState } from "@/hooks/use-url-state";

// Admin provider directory — verify listings and decide owner claims.
// Lives beside the submissions queue on /admin/sources.
export type DirectoryRow = {
  id: string;
  name: string;
  type: string;
  emoji: string;
  website: string;
  location: string | null;
  contactEmail: string | null;
  countryFlag: string;
  verified: boolean;
  claimStatus: string | null;
  claimedBy: string | null;
  claimedByEmail: string | null;
};

export function ProviderDirectory({ providers }: { providers: DirectoryRow[] }) {
  const { toast } = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [filter, setFilter] = useUrlState(
    "queue",
    "PENDING_CLAIMS",
    ["PENDING_CLAIMS", "UNVERIFIED", "ALL"] as const,
  );

  const list =
    filter === "PENDING_CLAIMS"
      ? providers.filter((p) => p.claimStatus === "PENDING")
      : filter === "UNVERIFIED"
        ? providers.filter((p) => !p.verified && p.claimStatus !== "PENDING")
        : providers;

  const act = async (p: DirectoryRow, action: "verify" | "approveClaim" | "rejectClaim") => {
    setBusy(p.id + action);
    try {
      const res = await fetch(`/api/admin/providers/${p.id}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed");
      toast({
        title:
          action === "verify" ? `${p.name} verified` :
          action === "approveClaim" ? `Claim approved — ${p.name}` :
          `Claim rejected — ${p.name}`,
        description: action === "approveClaim" ? "The claimer was notified by email." : undefined,
      });
      router.refresh();
    } catch (err) {
      toast({ title: "Could not update", description: (err as Error).message, variant: "destructive" });
    } finally {
      setBusy(null);
    }
  };

  const chips: { value: typeof filter; label: string; count: number }[] = [
    { value: "PENDING_CLAIMS", label: "Pending claims", count: providers.filter((p) => p.claimStatus === "PENDING").length },
    { value: "UNVERIFIED", label: "Unverified", count: providers.filter((p) => !p.verified && p.claimStatus !== "PENDING").length },
    { value: "ALL", label: "All", count: providers.length },
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {chips.map((c) => (
          <button
            key={c.value}
            onClick={() => setFilter(c.value)}
            aria-pressed={filter === c.value}
            className={cn(
              "flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold",
              filter === c.value ? "border-primary bg-primary text-primary-foreground" : "bg-card text-muted-foreground hover:bg-accent"
            )}
          >
            {c.label}
            <span className={cn("rounded-full px-1.5 text-[10px] font-bold", filter === c.value ? "bg-primary-foreground/20" : "bg-muted")}>
              {c.count}
            </span>
          </button>
        ))}
      </div>

      {list.length ? (
        <ul className="space-y-2">
          {list.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-3 rounded-xl border bg-card px-3.5 py-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-muted text-lg" aria-hidden>
                {p.emoji}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-1.5">
                  {p.website ? (
                    <a href={p.website} target="_blank" rel="noopener noreferrer nofollow" className="truncate text-[13px] font-semibold hover:text-primary">
                      {p.name}
                    </a>
                  ) : (
                    <span className="truncate text-[13px] font-semibold">{p.name}</span>
                  )}
                  {p.verified ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-sky-700 dark:bg-sky-950/60 dark:text-sky-300">
                      <BadgeCheck className="size-2.5" /> verified
                    </span>
                  ) : null}
                  {p.claimStatus ? (
                    <span className={cn(
                      "inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase",
                      p.claimStatus === "PENDING"
                        ? "bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
                        : p.claimStatus === "APPROVED"
                          ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                          : "bg-muted text-muted-foreground"
                    )}>
                      {p.claimStatus === "PENDING" ? <ShieldQuestion className="size-2.5" /> : null}
                      claim {p.claimStatus.toLowerCase()}
                    </span>
                  ) : null}
                </span>
                <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                  {p.countryFlag} {providerTypeLabel(p.type)}
                  {p.location ? <span className="ml-1 inline-flex items-center gap-0.5"><MapPin className="size-2.5" /> {p.location}</span> : null}
                  {p.claimedBy ? <span className="ml-1">· claimed by {p.claimedBy} ({p.claimedByEmail})</span> : null}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-1.5">
                {!p.verified ? (
                  <button
                    onClick={() => act(p, "verify")}
                    disabled={busy != null}
                    className="flex items-center gap-1 rounded-full bg-primary px-2.5 py-1 text-[11px] font-semibold text-primary-foreground disabled:opacity-50"
                  >
                    {busy === p.id + "verify" ? <Loader2 className="size-3 animate-spin" /> : <BadgeCheck className="size-3" />} Verify
                  </button>
                ) : null}
                {p.claimStatus === "PENDING" ? (
                  <>
                    <button
                      onClick={() => act(p, "approveClaim")}
                      disabled={busy != null}
                      className="flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white disabled:opacity-50"
                    >
                      {busy === p.id + "approveClaim" ? <Loader2 className="size-3 animate-spin" /> : null} Approve claim
                    </button>
                    <button
                      onClick={() => act(p, "rejectClaim")}
                      disabled={busy != null}
                      className="flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold text-muted-foreground hover:bg-accent disabled:opacity-50"
                    >
                      {busy === p.id + "rejectClaim" ? <Loader2 className="size-3 animate-spin" /> : <X className="size-3" />} Reject
                    </button>
                  </>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          Nothing here — claims to review and unverified listings show up in this queue.
        </p>
      )}
    </div>
  );
}

// Tab wrapper: Submissions queue | Provider directory
export function SourcesTabs({
  submissionsView,
  directoryView,
}: {
  submissionsView: React.ReactNode;
  directoryView: React.ReactNode;
}) {
  const [tab, setTab] = useUrlState(
    "view",
    "submissions",
    ["submissions", "directory"] as const,
  );
  return (
    <div className="space-y-3">
      <div className="flex gap-1 overflow-hidden rounded-full border bg-card p-0.5" role="tablist" aria-label="Intake views">
        <button
          role="tab"
          id="intake-submissions-tab"
          aria-selected={tab === "submissions"}
          aria-controls="intake-submissions-panel"
          tabIndex={tab === "submissions" ? 0 : -1}
          onKeyDown={(event) => { if (event.key === "ArrowRight") setTab("directory"); if (event.key === "ArrowLeft") setTab("directory"); }}
          onClick={() => setTab("submissions")}
          className={cn(
            "flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-medium",
            tab === "submissions" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent"
          )}
        >
          📥 Submissions queue
        </button>
        <button
          role="tab"
          id="intake-directory-tab"
          aria-selected={tab === "directory"}
          aria-controls="intake-directory-panel"
          tabIndex={tab === "directory" ? 0 : -1}
          onKeyDown={(event) => { if (event.key === "ArrowLeft") setTab("submissions"); if (event.key === "ArrowRight") setTab("submissions"); }}
          onClick={() => setTab("directory")}
          className={cn(
            "flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-medium",
            tab === "directory" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent"
          )}
        >
          🏬 Provider directory
        </button>
      </div>
      {tab === "submissions" ? (
        <div id="intake-submissions-panel" role="tabpanel" aria-labelledby="intake-submissions-tab" key="submissions-view">{submissionsView}</div>
      ) : (
        <div id="intake-directory-panel" role="tabpanel" aria-labelledby="intake-directory-tab" key="directory-view">{directoryView}</div>
      )}
    </div>
  );
}
