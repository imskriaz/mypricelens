"use client";

// ServicesManager — /dash section for providers (shop owners + claimed
// providers): list services with add/remove, and an inbox for incoming
// service requests with status updates.
import { useCallback, useEffect, useState } from "react";
import { Wrench, Plus, Trash2, Loader2, Inbox, Mail, Package } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { fmtMoney } from "@/lib/format";

type ServiceRow = {
  id: string;
  title: string;
  emoji: string;
  unit: string;
  rate: number | null;
  rateNote: string | null;
  area: string | null;
  status: string;
  ownerName: string | null;
};
type RequestRow = {
  id: string;
  status: string;
  name: string;
  email: string;
  message: string;
  quantity: string | null;
  createdAt: string;
  service: { id: string; title: string; emoji: string; unit: string; rate: number | null };
};

const STATUS_STYLE: Record<string, string> = {
  NEW: "bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300",
  REPLIED: "bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300",
  ACCEPTED: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300",
  CLOSED: "bg-muted text-muted-foreground",
};

export function ServicesManager({
  ownedEntities,
  currencySymbol,
}: {
  ownedEntities: { kind: "SHOP" | "PROVIDER"; id: string; name: string }[];
  currencySymbol: string;
}) {
  const { toast } = useToast();
  const [services, setServices] = useState<ServiceRow[]>([]);
  const [requests, setRequests] = useState<RequestRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    owner: "", title: "", emoji: "🔧", unit: "per order", rate: "", rateNote: "", area: "", minOrder: "", description: "",
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [svc, req] = await Promise.all([
        fetch("/api/services", { method: "PUT" }).then((r) => r.json()),
        fetch("/api/services").then((r) => r.json()),
      ]);
      setServices(svc.services ?? []);
      setRequests(req.requests ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.owner) {
      toast({ title: "Pick where this service belongs", description: "Choose one of your shops or claimed providers." });
      return;
    }
    const [kind, id] = form.owner.split(":");
    setBusy(true);
    try {
      const res = await fetch("/api/services", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ownerKind: kind,
          ownerId: id,
          title: form.title,
          description: form.description,
          emoji: form.emoji,
          unit: form.unit,
          rate: form.rate ? Number(form.rate) : undefined,
          rateNote: form.rateNote,
          area: form.area,
          minOrder: form.minOrder,
        }),
      });
      const json = await res.json();
      if (res.ok) {
        toast({ title: "Service listed 🔧", description: "It's live on your provider page + the Market." });
        setAdding(false);
        setForm({ owner: "", title: "", emoji: "🔧", unit: "per order", rate: "", rateNote: "", area: "", minOrder: "", description: "" });
        await load();
      } else {
        toast({ title: "Couldn't list", description: json.error, variant: "destructive" });
      }
    } finally {
      setBusy(false);
    }
  };

  const remove = async (serviceId: string) => {
    const res = await fetch("/api/services", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "remove-service", serviceId }),
    });
    if (res.ok) {
      toast({ title: "Service removed" });
      await load();
    }
  };

  const setReq = async (requestId: string, status: string) => {
    const res = await fetch("/api/services", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "request-status", requestId, status }),
    });
    if (res.ok) await load();
  };

  const newCount = requests.filter((r) => r.status === "NEW").length;

  return (
    <section className="rounded-2xl border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide">
          <Wrench className="size-4 text-primary" /> Services
          {newCount ? (
            <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
              {newCount} new
            </span>
          ) : null}
        </h2>
        <Button size="sm" className="rounded-full" onClick={() => setAdding((v) => !v)} disabled={!ownedEntities.length}>
          <Plus className="mr-1 size-3.5" /> List a service
        </Button>
      </div>
      <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
        What you offer — delivery fleets, storage, contract growing. Listed on your provider page and the Market
        services tab; buyers send requests straight to you.
      </p>

      {/* add form */}
      {adding ? (
        <form onSubmit={add} className="mt-3 space-y-2.5 rounded-xl border bg-muted/30 p-3">
          <div className="grid gap-2.5 sm:grid-cols-2">
            <div className="space-y-1">
              <Label className="text-[11px]">Belongs to *</Label>
              <select
                required
                value={form.owner}
                onChange={(e) => setForm({ ...form, owner: e.target.value })}
                className="h-9 w-full rounded-lg border bg-card px-2 text-[13px] outline-none"
              >
                <option value="">Choose…</option>
                {ownedEntities.map((o) => (
                  <option key={o.id} value={`${o.kind}:${o.id}`}>
                    {o.kind === "SHOP" ? "🏪" : "🏭"} {o.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label className="text-[11px]">Service title *</Label>
              <Input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="h-9" placeholder="e.g. Reefer truck — Dhaka city loop" />
            </div>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-4">
            <div className="space-y-1">
              <Label className="text-[11px]">Emoji</Label>
              <Input value={form.emoji} onChange={(e) => setForm({ ...form, emoji: e.target.value })} className="h-9" maxLength={4} />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px]">Pricing unit</Label>
              <Input value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} className="h-9" placeholder="per trip / per kg" />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px]">Rate ({currencySymbol})</Label>
              <Input type="number" min={0} value={form.rate} onChange={(e) => setForm({ ...form, rate: e.target.value })} className="h-9" placeholder="leave empty = on request" />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px]">Rate note</Label>
              <Input value={form.rateNote} onChange={(e) => setForm({ ...form, rateNote: e.target.value })} className="h-9" placeholder="negotiable…" />
            </div>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <div className="space-y-1">
              <Label className="text-[11px]">Coverage / area</Label>
              <Input value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })} className="h-9" placeholder="Dhaka + 50km" />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px]">Minimum order</Label>
              <Input value={form.minOrder} onChange={(e) => setForm({ ...form, minOrder: e.target.value })} className="h-9" placeholder="1 trip / 500 kg" />
            </div>
          </div>
          <div className="space-y-1">
            <Label className="text-[11px]">Description</Label>
            <Textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="What's included, SLAs, conditions…" />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" className="rounded-full" onClick={() => setAdding(false)}>Cancel</Button>
            <Button type="submit" size="sm" className="rounded-full" disabled={busy}>
              {busy ? <Loader2 className="mr-1 size-3.5 animate-spin" /> : <Plus className="mr-1 size-3.5" />} List service
            </Button>
          </div>
        </form>
      ) : null}

      {loading ? (
        <div className="flex h-16 items-center justify-center">
          <Loader2 className="size-4 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <div className="mt-3 space-y-3">
          {/* my services */}
          {services.length ? (
            <ul className="space-y-1.5">
              {services.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/30 px-3 py-2">
                  <span className="flex min-w-0 items-center gap-2">
                    <span aria-hidden>{s.emoji}</span>
                    <span className="min-w-0">
                      <span className="block truncate text-[13px] font-semibold">{s.title}</span>
                      <span className="block text-[10px] text-muted-foreground">
                        {s.ownerName ? `${s.ownerName} · ` : ""}{s.unit}
                        {s.area ? ` · ${s.area}` : ""}
                      </span>
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    <span className="text-[12px] font-bold tabular-nums">
                      {s.rate != null && s.rate > 0 ? fmtMoney(s.rate, { currencySymbol }) : s.rateNote ?? "on request"}
                    </span>
                    <button
                      onClick={() => remove(s.id)}
                      className="flex size-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-rose-100 hover:text-rose-600 dark:hover:bg-rose-950/60"
                      aria-label={`Remove ${s.title}`}
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-xl border border-dashed px-3 py-4 text-center text-[12px] text-muted-foreground">
              {ownedEntities.length
                ? "No services listed yet — delivery, wholesale lots, storage: list what you offer."
                : "Claim a shop or provider page first (see above) — then services list under it."}
            </p>
          )}

          {/* requests inbox */}
          {requests.length ? (
            <div>
              <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
                <Inbox className="size-3.5" /> Incoming requests
              </p>
              <ul className="space-y-1.5">
                {requests.map((r) => (
                  <li key={r.id} className="rounded-xl border bg-card p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="flex items-center gap-1.5 text-[13px] font-semibold">
                        <span aria-hidden>{r.service.emoji}</span> {r.service.title}
                        {r.quantity ? <span className="text-[11px] font-medium text-muted-foreground">· {r.quantity}</span> : null}
                      </p>
                      <span className={cn("rounded-full px-2 py-0.5 text-[9px] font-bold uppercase", STATUS_STYLE[r.status] ?? "")}>
                        {r.status}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[12px] leading-relaxed text-foreground/90">{r.message}</p>
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                      <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                        <Mail className="size-3" /> {r.name} · {r.email} · {new Date(r.createdAt).toLocaleDateString()}
                      </p>
                      <span className="flex gap-1.5">
                        {r.status === "NEW" ? (
                          <>
                            <button onClick={() => setReq(r.id, "REPLIED")} className="rounded-full border bg-card px-2.5 py-1 text-[10px] font-semibold hover:bg-accent">
                              Mark replied
                            </button>
                            <button onClick={() => setReq(r.id, "ACCEPTED")} className="rounded-full bg-emerald-600 px-2.5 py-1 text-[10px] font-semibold text-white hover:opacity-90">
                              Accept
                            </button>
                          </>
                        ) : r.status !== "CLOSED" ? (
                          <button onClick={() => setReq(r.id, "CLOSED")} className="rounded-full border bg-card px-2.5 py-1 text-[10px] font-semibold hover:bg-accent">
                            Close
                          </button>
                        ) : null}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="flex items-center justify-center gap-1.5 rounded-xl border border-dashed py-3 text-[11px] text-muted-foreground">
              <Package className="size-3.5" /> No service requests yet — they arrive here (and by email).
            </p>
          )}
        </div>
      )}
    </section>
  );
}
