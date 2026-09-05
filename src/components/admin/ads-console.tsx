"use client";

// AdsConsole — admin management for every ad placement: approve/reject/pause
// submitted ads, view performance (impressions, clicks, CTR) and see which
// placements are currently serving.
import { useCallback, useEffect, useState } from "react";
import { Megaphone, MousePointerClick, Eye, Pause, Play, Check, X, Trash2, Loader2, Inbox } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { useUrlState } from "@/hooks/use-url-state";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

type Ad = {
  id: string;
  placement: string;
  title: string;
  body: string | null;
  ctaLabel: string;
  link: string;
  status: string;
  impressions: number;
  clicks: number;
  contactName: string;
  contactEmail: string;
  contactPhone: string | null;
  note: string | null;
  createdAt: string;
};
type Placement = { key: string; label: string; activeAds: number };

const STATUS_STYLE: Record<string, string> = {
  ACTIVE: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300",
  PENDING: "bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300",
  PAUSED: "bg-muted text-muted-foreground",
  REJECTED: "bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300",
};

export function AdsConsole() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [ads, setAds] = useState<Ad[]>([]);
  const [placements, setPlacements] = useState<Placement[]>([]);
  const [filter, setFilter] = useUrlState("status", "pending", ["pending", "all"] as const);
  const [busy, setBusy] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Ad | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/ads");
      const json = await res.json();
      setAds(json.ads ?? []);
      setPlacements(json.placements ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const act = async (id: string, action: string) => {
    setBusy(id + action);
    try {
      const res = await fetch("/api/admin/ads", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id, action }),
      });
      const json = await res.json();
      if (res.ok) {
        toast({ title: action === "delete" ? "Ad deleted" : `Ad ${action}d` });
        await load();
      } else {
        toast({ title: "Failed", description: json.error, variant: "destructive" });
      }
    } finally {
      setBusy(null);
    }
  };

  const pending = ads.filter((a) => a.status === "PENDING");
  const shown = filter === "pending" ? pending : ads;
  const placementLabel = (key: string) => placements.find((p) => p.key === key)?.label ?? key;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-bold tracking-tight">
            <Megaphone className="size-5 text-primary" /> Advertising
          </h1>
          <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">
            Every slot on the public site can serve one ad. &quot;Advertise here&quot; submissions land here for review.
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          {(["pending", "all"] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              aria-pressed={filter === f}
              className={cn(
                "flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-semibold",
                filter === f ? "bg-primary text-primary-foreground" : "border bg-card text-muted-foreground hover:bg-accent"
              )}
            >
              {f === "pending" ? <Inbox className="size-3.5" /> : null}
              {f === "pending" ? `Pending (${pending.length})` : "All ads"}
            </button>
          ))}
        </div>
      </div>

      {/* placement overview */}
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {placements.map((p) => (
          <div key={p.key} className="flex items-center gap-2.5 rounded-xl border bg-card px-3 py-2.5">
            <span className={cn(
              "flex size-8 shrink-0 items-center justify-center rounded-lg",
              p.activeAds > 0 ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300" : "bg-muted text-muted-foreground"
            )}>
              <Megaphone className="size-4" />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-[12px] font-semibold">{p.label}</span>
              <span className="block text-[10px] text-muted-foreground">
                {p.activeAds > 0 ? "serving" : "open — shows \u201cAdvertise here\u201d"}
              </span>
            </span>
          </div>
        ))}
      </div>

      {/* ads list */}
      {loading ? (
        <div className="flex h-32 items-center justify-center">
          <Loader2 className="size-5 animate-spin text-muted-foreground" />
        </div>
      ) : shown.length ? (
        <div className="space-y-2">
          {shown.map((a) => {
            const ctr = a.impressions > 0 ? (a.clicks / a.impressions) * 100 : null;
            return (
              <div key={a.id} className="rounded-xl border bg-card p-3.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-[14px] font-bold">
                      {a.title}
                      <span className={cn("rounded-full px-2 py-0.5 text-[9px] font-bold uppercase", STATUS_STYLE[a.status] ?? "")}>
                        {a.status}
                      </span>
                      <span className="rounded-full bg-muted px-2 py-0.5 text-[9px] font-semibold text-muted-foreground">
                        {placementLabel(a.placement)}
                      </span>
                    </p>
                    {a.body ? <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">{a.body}</p> : null}
                    <p className="mt-1.5 text-[11px] text-muted-foreground">
                      ✉️ {a.contactEmail} · {a.contactName}
                      {a.contactPhone ? ` · ${a.contactPhone}` : ""} · CTA &quot;{a.ctaLabel}&quot; → {a.link}
                    </p>
                    {a.note ? <p className="mt-1 rounded-lg bg-muted/50 px-2.5 py-1.5 text-[11px] italic text-muted-foreground">“{a.note}”</p> : null}
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <div className="text-right">
                      <p className="flex items-center justify-end gap-1 text-[12px] font-bold tabular-nums">
                        <Eye className="size-3 text-muted-foreground" /> {a.impressions.toLocaleString()}
                      </p>
                      <p className="flex items-center justify-end gap-1 text-[11px] font-medium tabular-nums text-muted-foreground">
                        <MousePointerClick className="size-3" /> {a.clicks.toLocaleString()}
                        {ctr != null ? ` · ${ctr.toFixed(1)}%` : ""}
                      </p>
                    </div>
                    <div className="flex flex-col gap-1">
                      {a.status === "PENDING" ? (
                        <>
                          <Button size="sm" className="h-7 rounded-full px-2.5 text-[11px]" onClick={() => act(a.id, "approve")} disabled={busy != null}>
                            <Check className="mr-0.5 size-3" /> Approve
                          </Button>
                          <Button size="sm" variant="outline" className="h-7 rounded-full px-2.5 text-[11px]" onClick={() => act(a.id, "reject")} disabled={busy != null}>
                            <X className="mr-0.5 size-3" /> Reject
                          </Button>
                        </>
                      ) : a.status === "ACTIVE" ? (
                        <Button size="sm" variant="outline" className="h-7 rounded-full px-2.5 text-[11px]" onClick={() => act(a.id, "pause")} disabled={busy != null}>
                          <Pause className="mr-0.5 size-3" /> Pause
                        </Button>
                      ) : a.status === "PAUSED" ? (
                        <Button size="sm" variant="outline" className="h-7 rounded-full px-2.5 text-[11px]" onClick={() => act(a.id, "approve")} disabled={busy != null}>
                          <Play className="mr-0.5 size-3" /> Resume
                        </Button>
                      ) : null}
                      <Button size="sm" variant="ghost" className="h-7 rounded-full px-2.5 text-[11px] text-muted-foreground" onClick={() => setPendingDelete(a)} disabled={busy != null}>
                        <Trash2 className="mr-0.5 size-3" /> Delete
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed py-10 text-center">
          <Megaphone className="size-7 text-muted-foreground" />
          <p className="text-sm font-medium">{filter === "pending" ? "No pending ad requests" : "No ads yet"}</p>
          <p className="max-w-sm text-xs text-muted-foreground">
            Advertisers click &quot;Advertise here&quot; on any public slot — their request lands here with contact details.
          </p>
        </div>
      )}
      <ConfirmDialog
        open={pendingDelete != null}
        onOpenChange={(open) => { if (!open && busy == null) setPendingDelete(null); }}
        title="Delete this ad?"
        description={pendingDelete ? `“${pendingDelete.title}” will be permanently removed from the advertising queue and its delivery history.` : "This ad will be permanently removed."}
        confirmLabel="Delete ad"
        busy={busy === `${pendingDelete?.id ?? ""}delete`}
        onConfirm={async () => { if (!pendingDelete) return; await act(pendingDelete.id, "delete"); setPendingDelete(null); }}
      />
    </div>
  );
}
