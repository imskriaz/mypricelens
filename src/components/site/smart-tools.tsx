"use client";

// SmartToolsClient — two calculators under /me/tools/{budget|tracker}:
//   · Monthly budget  — household plan (size, meals, routine items) estimated
//     against LIVE best prices, with per-person / per-meal breakdown.
//   · Cost tracker    — log actual purchases, monthly totals vs the budget.
import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Calculator, Plus, Search, Trash2, Loader2, Save, Wallet, Users, UtensilsCrossed, TrendingUp, TrendingDown, X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { fmtMoney } from "@/lib/format";
import { makeT, type Lang } from "@/lib/i18n";
import { useAuthModal } from "./auth-store";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

type CountryLite = { slug: string; name: string; flag: string; currencySymbol: string };
type PlanItem = { slug: string; qty: number; freq: number };
type Plan = {
  householdSize: number;
  mealsPerDay: number;
  routine: "weekly" | "monthly" | "daily";
  monthlyBudget?: number;
  items: PlanItem[];
};
type EstimateLine = {
  slug: string; name: string; emoji: string; unit: string;
  qtyPerMonth: number; unitPrice: number | null; lineTotal: number | null;
  bestShop: string | null; consensus: number | null; missing: boolean;
};
type Estimate = {
  currencySymbol: string;
  lines: EstimateLine[];
  itemsTotal: number | null;
  perPerson: number | null;
  perMeal: number | null;
  monthlyBudget: number | null;
  vsBudget: number | null;
  headroomPct: number | null;
  notFound: string[];
};
type CostSummary = {
  months: { key: string; label: string; total: number; groceries: number }[];
  thisMonth: number;
  lastMonth: number;
  avgGroceriesPerMonth: number;
  categoryTotals: { category: string; total: number }[];
  entries: { id: string; date: string; label: string; amount: number; category: string; note: string | null }[];
} | null;

type Suggestion = { slug: string; name: string; emoji: string; unit: string; bestPrice: number | null };

export function SmartToolsClient({
  countries,
  countrySlug,
  signedIn,
  userName,
  initialPlan,
  initialCost,
  initialTab = "budget",
  lang = "en",
}: {
  countries: CountryLite[];
  countrySlug: string;
  signedIn: boolean;
  userName: string | null;
  initialPlan: Plan | null;
  initialCost: CostSummary;
  initialTab?: "budget" | "tracker";
  lang?: Lang;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<"budget" | "tracker">(initialTab);
  const t = makeT(lang);

  return (
    <div className="space-y-4">
      {/* header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-bold tracking-tight sm:text-xl">
            <Calculator className="size-5 text-primary" /> {t("tools.title")}
            {userName ? <span className="text-sm font-normal text-muted-foreground">· {userName}</span> : null}
          </h1>
          <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground sm:text-sm">
            Plan a monthly budget from current published prices, then track what you actually spend — both stay in your profile.
          </p>
        </div>
        {!signedIn ? (
          <p className="text-[11px] text-muted-foreground">
            Sign in to save plans & track costs —{" "}
            <Link href="/login" className="font-semibold text-primary hover:underline">
              it takes one email code
            </Link>
            .
          </p>
        ) : null}
      </div>

      {/* compact tab row */}
      <div className="flex items-center justify-between gap-2 border-b pb-2">
        <div className="flex items-center gap-1" role="tablist" aria-label="Smart tools">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "budget"}
            onClick={() => { setTab("budget"); router.replace("/me/tools/budget", { scroll: false }); }}
            className={cn(
              "flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-semibold",
              tab === "budget" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent hover:text-foreground"
            )}
          >
            <Wallet className="size-3.5" /> {t("tools.budget")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "tracker"}
            onClick={() => { setTab("tracker"); router.replace("/me/tools/tracker", { scroll: false }); }}
            className={cn(
              "flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-semibold",
              tab === "tracker" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent hover:text-foreground"
            )}
          >
            <TrendingUp className="size-3.5" /> {t("tools.tracker")}
          </button>
        </div>
      </div>

      {tab === "budget" ? (
        <BudgetCalculator
          countries={countries}
          countrySlug={countrySlug}
          signedIn={signedIn}
          initialPlan={initialPlan}
          costSummary={initialCost}
        />
      ) : (
        <CostTracker signedIn={signedIn} initialSummary={initialCost} currencySymbol={countries.find((c) => c.slug === countrySlug)?.currencySymbol ?? "৳"} />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Monthly budget calculator
// ---------------------------------------------------------------------------
function BudgetCalculator({
  countries,
  countrySlug,
  signedIn,
  initialPlan,
  costSummary,
}: {
  countries: CountryLite[];
  countrySlug: string;
  signedIn: boolean;
  initialPlan: Plan | null;
  costSummary: CostSummary;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const { openAuth } = useAuthModal();
  const [country, setCountry] = useState(countrySlug);
  const currencySymbol = countries.find((c) => c.slug === country)?.currencySymbol ?? "৳";

  const [plan, setPlan] = useState<Plan>(
    initialPlan ?? { householdSize: 4, mealsPerDay: 3, routine: "weekly", items: [] }
  );
  const [estimate, setEstimate] = useState<Estimate | null>(null);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  const runEstimate = async (p: Plan) => {
    setBusy(true);
    try {
      const res = await fetch("/api/calculator", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ country, plan: p }),
      });
      const json = await res.json();
      if (res.ok) setEstimate(json);
      else toast({ title: "Couldn't estimate", description: json.error, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  // live suggestions while typing
  useMemo(() => {
    const t = setTimeout(async () => {
      if (!search.trim()) {
        setSuggestions([]);
        return;
      }
      try {
        const res = await fetch(`/api/search?country=${country}&q=${encodeURIComponent(search)}`);
        const json = await res.json();
        setSuggestions(json.items ?? []);
        setSearchOpen(true);
      } catch { /* ignore */ }
    }, 250);
    return () => clearTimeout(t);
  }, [search, country]);

  const addItem = (s: Suggestion) => {
    if (plan.items.some((i) => i.slug === s.slug)) {
      setPlan({ ...plan, items: plan.items.map((i) => (i.slug === s.slug ? { ...i, qty: i.qty + 1 } : i)) });
    } else {
      setPlan({ ...plan, items: [...plan.items, { slug: s.slug, qty: 1, freq: 4 }] });
    }
    setSearch("");
    setSuggestions([]);
    setSearchOpen(false);
  };

  const patchItem = (slug: string, patch: Partial<PlanItem>) => {
    setPlan((p) => ({ ...p, items: p.items.map((i) => (i.slug === slug ? { ...i, ...patch } : i)) }));
  };
  const removeItem = (slug: string) => {
    setPlan((p) => ({ ...p, items: p.items.filter((i) => i.slug !== slug) }));
  };

  const savePlan = async () => {
    if (!signedIn) {
      openAuth({ mode: "login", intent: "to save your budget plan" });
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/calculator/plan", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ plan }),
      });
      const json = await res.json();
      if (res.ok) {
        toast({ title: "Plan saved 💾", description: "Re-estimate any time — prices update daily." });
        router.refresh();
      } else {
        toast({ title: "Couldn't save", description: json.error, variant: "destructive" });
      }
    } finally {
      setSaving(false);
    }
  };

  const under = estimate?.vsBudget != null && estimate.vsBudget < 0;

  return (
    <div className="space-y-4">
      {/* household profile */}
      <div className="rounded-2xl border bg-card p-4">
        <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide">
          <Users className="size-4 text-primary" /> Household & routine
        </h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-4">
          <div className="space-y-1.5">
            <Label htmlFor="hh-size" className="text-[11px]">People</Label>
            <Input
              id="hh-size"
              type="number" min={1} max={20}
              value={plan.householdSize}
              onChange={(e) => setPlan({ ...plan, householdSize: Math.max(1, Number(e.target.value) || 1) })}
              className="h-9"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="hh-meals" className="text-[11px]">Meals / day</Label>
            <Input
              id="hh-meals"
              type="number" min={1} max={5}
              value={plan.mealsPerDay}
              onChange={(e) => setPlan({ ...plan, mealsPerDay: Math.max(1, Number(e.target.value) || 1) })}
              className="h-9"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="hh-budget" className="text-[11px]">Monthly budget</Label>
            <Input
              id="hh-budget"
              type="number" min={0}
              placeholder="e.g. 15000"
              value={plan.monthlyBudget ?? ""}
              onChange={(e) => setPlan({ ...plan, monthlyBudget: e.target.value ? Number(e.target.value) : undefined })}
              className="h-9"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="hh-country" className="text-[11px]">Country</Label>
            <select
              id="hh-country"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              className="h-9 w-full rounded-lg border bg-card px-2 text-[13px] outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
            >
              {countries.map((c) => (
                <option key={c.slug} value={c.slug}>{c.flag} {c.name}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {(["daily", "weekly", "monthly"] as const).map((r) => (
            <button
              type="button"
              key={r}
              onClick={() => setPlan({ ...plan, routine: r })}
              className={cn(
                "rounded-full border px-2.5 py-1 text-[11px] font-semibold capitalize",
                plan.routine === r ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-accent"
              )}
            >
              {r} shopping
            </button>
          ))}
        </div>
      </div>

      {/* plan items */}
      <div className="rounded-2xl border bg-card p-4">
        <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide">
          <UtensilsCrossed className="size-4 text-primary" /> Your routine basket
        </h2>
        <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
          Add what you regularly buy. Qty = units per trip · Trips/month = how often.
          {costSummary ? ` Your tracked grocery average: ${fmtMoney(costSummary.avgGroceriesPerMonth, { currencySymbol })}/month.` : ""}
        </p>

        {/* add item search */}
        <div ref={boxRef} className="relative mt-3">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label="Search products to add"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onFocus={() => suggestions.length && setSearchOpen(true)}
            placeholder="Search a product to add… (onion, rice, oil…)"
            className="h-9 rounded-full pl-8"
          />
          {searchOpen && suggestions.length ? (
            <div className="absolute inset-x-0 top-11 z-30 overflow-hidden rounded-xl border bg-popover shadow-lg">
              <ul className="max-h-64 overflow-y-auto py-1">
                {suggestions.map((s) => (
                  <li key={s.slug}>
                    <button
                      onClick={() => addItem(s)}
                      className="flex w-full items-center gap-2.5 px-3 py-2 text-left hover:bg-accent"
                    >
                      <span aria-hidden>{s.emoji}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-medium">{s.name}</span>
                        <span className="block text-[10px] text-muted-foreground">{s.unit}</span>
                      </span>
                      {s.bestPrice != null ? (
                        <span className="text-[13px] font-bold tabular-nums">{fmtMoney(s.bestPrice, { currencySymbol })}</span>
                      ) : null}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>

        {/* items list */}
        <div className="mt-3 space-y-1.5">
          {plan.items.map((item) => {
            const line = estimate?.lines.find((l) => l.slug === item.slug);
            return (
              <div key={item.slug} className="flex flex-wrap items-center gap-2 rounded-xl border bg-muted/30 px-3 py-2">
                <span className="text-base" aria-hidden>{line?.emoji ?? "📦"}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold">{line?.name ?? item.slug}</span>
                  <span className="block text-[10px] text-muted-foreground">
                    {line?.unit}
                    {line?.bestShop ? ` · best at ${line.bestShop}` : ""}
                  </span>
                </span>
                <span className="flex items-center gap-1">
                  <Input
                    type="number" min={1} max={99}
                    value={item.qty}
                    onChange={(e) => patchItem(item.slug, { qty: Math.max(1, Number(e.target.value) || 1) })}
                    className="h-8 w-14 text-center text-[12px]"
                    aria-label="Quantity per trip"
                  />
                  <span className="text-[10px] text-muted-foreground">×/trip</span>
                  <Input
                    type="number" min={1} max={30}
                    value={item.freq}
                    onChange={(e) => patchItem(item.slug, { freq: Math.max(1, Number(e.target.value) || 1) })}
                    className="h-8 w-14 text-center text-[12px]"
                    aria-label="Trips per month"
                  />
                  <span className="text-[10px] text-muted-foreground">trips/mo</span>
                </span>
                <span className="w-20 shrink-0 text-right text-[13px] font-bold tabular-nums">
                  {line?.lineTotal != null ? fmtMoney(line.lineTotal, { currencySymbol }) : "—"}
                </span>
                <button
                  onClick={() => removeItem(item.slug)}
                  className="flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-rose-100 hover:text-rose-600 dark:hover:bg-rose-950/60"
                  aria-label={`Remove ${line?.name ?? item.slug}`}
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            );
          })}
          {!plan.items.length ? (
            <p className="rounded-xl border border-dashed py-6 text-center text-xs text-muted-foreground">
              Nothing in the basket yet — search above to add your staples.
            </p>
          ) : null}
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <Button size="sm" variant="outline" className="rounded-full" onClick={() => runEstimate(plan)} disabled={busy || !plan.items.length}>
            {busy ? <Loader2 className="mr-1 size-3.5 animate-spin" /> : <Calculator className="mr-1 size-3.5" />}
            Estimate from published prices
          </Button>
          <Button size="sm" className="rounded-full" onClick={savePlan} disabled={saving || !plan.items.length}>
            {saving ? <Loader2 className="mr-1 size-3.5 animate-spin" /> : <Save className="mr-1 size-3.5" />} Save plan
          </Button>
        </div>
      </div>

      {/* estimate result */}
      {estimate ? (
        <div className="space-y-3 rounded-2xl border border-primary/25 bg-primary/[0.03] p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-sm font-bold uppercase tracking-wide text-primary">Monthly estimate</h2>
            {estimate.itemsTotal != null ? (
              <p className="text-2xl font-bold tabular-nums">{fmtMoney(estimate.itemsTotal, { currencySymbol })}</p>
            ) : null}
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              { label: "per person", value: estimate.perPerson },
              { label: "per meal", value: estimate.perMeal },
              { label: "items in plan", value: estimate.lines.length },
              { label: "vs budget", value: estimate.vsBudget },
            ].map((s) => (
              <div key={s.label} className="rounded-xl border bg-card px-3 py-2.5 text-center">
                <p className={cn(
                  "text-[15px] font-bold tabular-nums leading-tight",
                  s.label === "vs budget" && s.value != null && (s.value > 0 ? "text-rose-600" : "text-emerald-600")
                )}>
                  {s.label === "vs budget" && s.value != null
                    ? `${s.value > 0 ? "+" : ""}${fmtMoney(s.value, { currencySymbol })}`
                    : s.label === "items in plan"
                      ? String(s.value)
                      : fmtMoney(s.value as number | null, { currencySymbol })}
                </p>
                <p className="mt-0.5 text-[10px] font-medium text-muted-foreground">{s.label}</p>
              </div>
            ))}
          </div>
          {estimate.monthlyBudget != null && estimate.itemsTotal != null ? (
            <p className={cn("flex items-center gap-1.5 text-[12px] font-medium", under ? "text-emerald-600" : "text-rose-600")}>
              {under ? <TrendingDown className="size-3.5" /> : <TrendingUp className="size-3.5" />}
              {under
                ? `Comfortably inside your ${fmtMoney(estimate.monthlyBudget, { currencySymbol })} budget (${estimate.headroomPct}% headroom).`
                : `About ${fmtMoney(estimate.vsBudget ?? 0, { currencySymbol })} over your ${fmtMoney(estimate.monthlyBudget, { currencySymbol })} budget — trim the biggest lines below.`}
            </p>
          ) : null}
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            Estimated from current published provider prices — re-run after price moves. Community consensus
            prices, where they exist, are shown per line as a cross-check.
          </p>
          {/* biggest lines */}
          <div className="space-y-1">
            {[...estimate.lines]
              .filter((l) => l.lineTotal != null)
              .sort((a, b) => (b.lineTotal ?? 0) - (a.lineTotal ?? 0))
              .slice(0, 3)
              .map((l) => (
                <div key={l.slug} className="flex items-center justify-between gap-2 rounded-lg bg-card px-3 py-1.5 text-[12px]">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span aria-hidden>{l.emoji}</span>
                    <span className="truncate font-medium">{l.name}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    {l.consensus != null ? (
                      <span className="rounded-full border border-amber-200 bg-amber-50/70 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
                        community {fmtMoney(l.consensus, { currencySymbol })}
                      </span>
                    ) : null}
                    <span className="font-bold tabular-nums">{fmtMoney(l.lineTotal, { currencySymbol })}</span>
                  </span>
                </div>
              ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Personal cost tracker
// ---------------------------------------------------------------------------
const CATEGORIES = [
  { value: "groceries", label: "🛒 Groceries" },
  { value: "utilities", label: "💡 Utilities" },
  { value: "transport", label: "🚲 Transport" },
  { value: "other", label: "📦 Other" },
];

function CostTracker({
  signedIn,
  initialSummary,
  currencySymbol,
}: {
  signedIn: boolean;
  initialSummary: CostSummary;
  currencySymbol: string;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const { openAuth } = useAuthModal();
  const [summary, setSummary] = useState(initialSummary);
  const [busy, setBusy] = useState(false);
  const [pendingRemoval, setPendingRemoval] = useState<NonNullable<CostSummary>["entries"][number] | null>(null);
  const [removing, setRemoving] = useState(false);
  const today = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({ date: today, label: "", amount: "", category: "groceries", note: "" });

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!signedIn) {
      openAuth({ mode: "login", intent: "to track your costs" });
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/costs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...form, amount: Number(form.amount) }),
      });
      const json = await res.json();
      if (res.ok) {
        toast({ title: "Logged 🧾", description: `${form.label} — ${fmtMoney(Number(form.amount), { currencySymbol })}` });
        setForm({ date: today, label: "", amount: "", category: form.category, note: "" });
        setSummary({
          months: json.months,
          thisMonth: json.thisMonth,
          lastMonth: json.lastMonth,
          avgGroceriesPerMonth: json.avgGroceriesPerMonth,
          categoryTotals: json.categoryTotals,
          entries: json.entries,
        });
        router.refresh();
      } else {
        toast({ title: "Couldn't log", description: json.error, variant: "destructive" });
      }
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!pendingRemoval) return;
    setRemoving(true);
    try {
      const res = await fetch(`/api/costs?id=${pendingRemoval.id}`, { method: "DELETE" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Could not delete the purchase entry.");
      setSummary({
        months: json.months,
        thisMonth: json.thisMonth,
        lastMonth: json.lastMonth,
        avgGroceriesPerMonth: json.avgGroceriesPerMonth,
        categoryTotals: json.categoryTotals,
        entries: json.entries,
      });
      setPendingRemoval(null);
      toast({ title: "Purchase entry deleted" });
      router.refresh();
    } catch (error) {
      toast({
        title: "Could not delete entry",
        description: error instanceof Error ? error.message : "Try again.",
        variant: "destructive",
      });
    } finally {
      setRemoving(false);
    }
  };

  const maxMonth = summary ? Math.max(...summary.months.map((m) => m.total), 1) : 1;
  const trend = summary ? summary.thisMonth - summary.lastMonth : 0;

  return (
    <div className="space-y-4">
      {/* add entry */}
      <form onSubmit={add} className="rounded-2xl border bg-card p-4">
        <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide">
          <Wallet className="size-4 text-primary" /> Log a purchase
        </h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-[auto_1fr_auto_auto_auto]">
          <div className="space-y-1.5">
            <Label htmlFor="ct-date" className="text-[11px]">Date</Label>
            <Input id="ct-date" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className="h-9 w-36" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ct-label" className="text-[11px]">What</Label>
            <Input id="ct-label" required placeholder="Weekly bazar — Karwan Bazar" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} className="h-9" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ct-amount" className="text-[11px]">Amount</Label>
            <Input id="ct-amount" required type="number" min={1} step="0.01" placeholder="980" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className="h-9 w-24" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ct-cat" className="text-[11px]">Category</Label>
            <select id="ct-cat" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="h-9 rounded-lg border bg-card px-2 text-[13px] outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50">
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </select>
          </div>
          <div className="flex items-end">
            <Button type="submit" size="sm" className="rounded-full" disabled={busy}>
              {busy ? <Loader2 className="mr-1 size-3.5 animate-spin" /> : <Plus className="mr-1 size-3.5" />} Log
            </Button>
          </div>
        </div>
      </form>

      {/* summary */}
      {summary && summary.entries.length ? (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded-xl border bg-card px-3 py-2.5 text-center">
              <p className="text-[15px] font-bold tabular-nums">{fmtMoney(summary.thisMonth, { currencySymbol })}</p>
              <p className="mt-0.5 text-[10px] font-medium text-muted-foreground">this month</p>
            </div>
            <div className="rounded-xl border bg-card px-3 py-2.5 text-center">
              <p className="text-[15px] font-bold tabular-nums">{fmtMoney(summary.lastMonth, { currencySymbol })}</p>
              <p className="mt-0.5 text-[10px] font-medium text-muted-foreground">last month</p>
            </div>
            <div className="rounded-xl border bg-card px-3 py-2.5 text-center">
              <p className={cn("flex items-center justify-center gap-1 text-[15px] font-bold tabular-nums", trend > 0 ? "text-rose-600" : "text-emerald-600")}>
                {trend > 0 ? <TrendingUp className="size-3.5" /> : <TrendingDown className="size-3.5" />}
                {fmtMoney(Math.abs(trend), { currencySymbol })}
              </p>
              <p className="mt-0.5 text-[10px] font-medium text-muted-foreground">month over month</p>
            </div>
            <div className="rounded-xl border bg-card px-3 py-2.5 text-center">
              <p className="text-[15px] font-bold tabular-nums">{fmtMoney(summary.avgGroceriesPerMonth, { currencySymbol })}</p>
              <p className="mt-0.5 text-[10px] font-medium text-muted-foreground">avg groceries / mo</p>
            </div>
          </div>

          {/* 3-month bars */}
          <div className="rounded-2xl border bg-card p-4">
            <h2 className="text-sm font-bold uppercase tracking-wide">Last 3 months</h2>
            <div className="mt-3 flex items-end gap-3">
              {summary.months.map((m) => (
                <div key={m.key} className="flex flex-1 flex-col items-center gap-1.5">
                  <div className="flex h-28 w-full items-end justify-center">
                    <div
                      className="w-full max-w-16 rounded-t-lg bg-primary/80"
                      style={{ height: `${Math.max(4, (m.total / maxMonth) * 100)}%` }}
                      title={`${m.total}`}
                    />
                  </div>
                  <p className="text-[11px] font-semibold tabular-nums">{fmtMoney(m.total, { currencySymbol })}</p>
                  <p className="text-[10px] text-muted-foreground">{m.label}</p>
                </div>
              ))}
            </div>
            {/* category split */}
            <div className="mt-3 flex flex-wrap gap-1.5 border-t pt-3">
              {summary.categoryTotals.map((c) => (
                <span key={c.category} className="rounded-full bg-muted px-2.5 py-1 text-[11px] font-medium">
                  {CATEGORIES.find((x) => x.value === c.category)?.label ?? c.category}: {fmtMoney(c.total, { currencySymbol })}
                </span>
              ))}
            </div>
          </div>

          {/* entries */}
          <div className="rounded-2xl border bg-card p-4">
            <h2 className="text-sm font-bold uppercase tracking-wide">Entries</h2>
            <ul className="mt-2.5 space-y-1.5">
              {summary.entries.slice(0, 30).map((e) => (
                <li key={e.id} className="group flex items-center gap-3 rounded-xl border bg-muted/30 px-3 py-2">
                  <span className="w-20 shrink-0 text-[11px] text-muted-foreground">{e.date.slice(5)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium">{e.label}</span>
                    {e.note ? <span className="block truncate text-[10px] text-muted-foreground">{e.note}</span> : null}
                  </span>
                  <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium">
                    {CATEGORIES.find((x) => x.value === e.category)?.label.split(" ")[1] ?? e.category}
                  </span>
                  <span className="w-20 shrink-0 text-right text-[13px] font-bold tabular-nums">{fmtMoney(e.amount, { currencySymbol })}</span>
                  <button
                    onClick={() => setPendingRemoval(e)}
                    className="flex size-7 items-center justify-center rounded-lg text-muted-foreground opacity-0 transition-opacity hover:bg-rose-100 hover:text-rose-600 group-hover:opacity-100 dark:hover:bg-rose-950/60"
                    aria-label={`Delete ${e.label}`}
                  >
                    <X className="size-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </>
      ) : (
        <div className="flex flex-col items-center gap-2.5 rounded-xl border border-dashed py-12 text-center">
          <Wallet className="size-8 text-muted-foreground" />
          <p className="text-sm font-medium">
            {signedIn ? "No entries yet — log your first purchase above" : "Sign in to track your costs"}
          </p>
          <p className="max-w-sm text-xs leading-relaxed text-muted-foreground">
            Log what you actually spend each week; we compare it against the live-price budget so you can see
            where the money really goes.
          </p>
        </div>
      )}

      <ConfirmDialog
        open={pendingRemoval !== null}
        onOpenChange={(open) => !open && setPendingRemoval(null)}
        title="Delete purchase entry?"
        description={`${pendingRemoval?.label ?? "This purchase"} will be permanently removed from your cost history.`}
        confirmLabel="Delete entry"
        onConfirm={remove}
        busy={removing}
      />
    </div>
  );
}
