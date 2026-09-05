// Smart calculator — monthly budget estimator + personal cost tracker.
// The budget plan lives on the user profile (JSON); estimates are computed
// from LIVE best prices from the market engine so the plan always reflects
// the current market, not stale numbers.
import { db } from "./db";
import { getCountry, getProductCards, type CountryRow } from "./market";
import { fmtMoney } from "./format";

export type BudgetPlanItem = { slug: string; qty: number; freq: number }; // qty × freq per month
export type BudgetPlan = {
  householdSize: number;
  mealsPerDay: number;
  routine: "weekly" | "monthly" | "daily";
  monthlyBudget?: number;
  items: BudgetPlanItem[];
};

export function parsePlan(raw: string | null | undefined): BudgetPlan | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(raw);
    if (!p || !Array.isArray(p.items)) return null;
    return {
      householdSize: Number(p.householdSize ?? 4),
      mealsPerDay: Number(p.mealsPerDay ?? 3),
      routine: p.routine === "monthly" || p.routine === "daily" ? p.routine : "weekly",
      monthlyBudget: p.monthlyBudget != null ? Number(p.monthlyBudget) : undefined,
      items: p.items
        .filter((i: BudgetPlanItem) => i && typeof i.slug === "string" && Number(i.qty) > 0)
        .map((i: BudgetPlanItem) => ({ slug: i.slug, qty: Number(i.qty), freq: Number(i.freq ?? 1) })),
    };
  } catch {
    return null;
  }
}

export type BudgetEstimate = {
  plan: BudgetPlan;
  currencySymbol: string;
  lines: {
    slug: string; name: string; emoji: string; unit: string;
    qtyPerMonth: number; unitPrice: number | null; lineTotal: number | null;
    bestShop: string | null; consensus: number | null; missing: boolean;
  }[];
  itemsTotal: number | null;
  perPerson: number | null;
  perMeal: number | null;
  monthlyBudget: number | null;
  vsBudget: number | null; // estimate − budget (negative = under)
  headroomPct: number | null;
  notFound: string[];
};

export async function estimateMonthlyBudget(
  country: CountryRow,
  plan: BudgetPlan
): Promise<BudgetEstimate> {
  // current published provider prices for every product in the plan
  const { items: cards } = await getProductCards(country, { perPage: 500 });
  const bySlug = new Map(cards.map((c) => [c.slug, c]));

  const lines: BudgetEstimate["lines"] = [];
  let itemsTotal = 0;
  let anyMissing = false;
  const notFound: string[] = [];
  for (const item of plan.items) {
    const card = bySlug.get(item.slug);
    if (!card) { notFound.push(item.slug); anyMissing = true; continue; }
    const qtyPerMonth = item.qty * Math.max(1, item.freq);
    const unitPrice = card.bestPrice;
    const lineTotal = unitPrice != null ? Math.round(unitPrice * qtyPerMonth * 100) / 100 : null;
    if (lineTotal == null) anyMissing = true;
    else itemsTotal += lineTotal;
    lines.push({
      slug: card.slug, name: card.name, emoji: card.emoji, unit: card.unit,
      qtyPerMonth, unitPrice, lineTotal,
      bestShop: card.bestShop?.name ?? null,
      consensus: card.consensus?.price ?? null,
      missing: lineTotal == null,
    });
  }

  const persons = Math.max(1, plan.householdSize);
  const meals = Math.max(1, plan.mealsPerDay);
  const total = anyMissing && lines.length === 0 ? null : Math.round(itemsTotal * 100) / 100;
  const perPerson = total != null ? Math.round((total / persons) * 100) / 100 : null;
  const perMeal = total != null ? Math.round((total / (persons * meals * 30)) * 100) / 100 : null;
  const vsBudget = plan.monthlyBudget != null && total != null ? Math.round((total - plan.monthlyBudget) * 100) / 100 : null;
  const headroomPct =
    plan.monthlyBudget != null && total != null && plan.monthlyBudget > 0
      ? Math.round(((plan.monthlyBudget - total) / plan.monthlyBudget) * 1000) / 10
      : null;

  return {
    plan,
    currencySymbol: country.currencySymbol,
    lines,
    itemsTotal: total,
    perPerson,
    perMeal,
    monthlyBudget: plan.monthlyBudget ?? null,
    vsBudget,
    headroomPct,
    notFound,
  };
}

// ---- personal cost tracker -----------------------------------------------
export type CostEntryInput = {
  date: string; // YYYY-MM-DD
  label: string;
  amount: number;
  category?: string;
  note?: string;
};

export async function addCostEntry(userId: string, input: CostEntryInput) {
  if (!input.label || input.label.length < 2) return { ok: false as const, error: "Label is too short" };
  if (!(input.amount > 0)) return { ok: false as const, error: "Amount must be positive" };
  const date = new Date(input.date + "T12:00:00Z");
  if (isNaN(date.getTime())) return { ok: false as const, error: "Invalid date" };
  const category = ["groceries", "utilities", "transport", "other"].includes(input.category ?? "")
    ? input.category!
    : "groceries";
  const row = await db.costEntry.create({
    data: {
      userId,
      date,
      label: input.label.slice(0, 120),
      amount: Math.round(input.amount * 100) / 100,
      category,
      note: input.note?.slice(0, 300) ?? null,
    },
  });
  return { ok: true as const, id: row.id };
}

export async function listCostEntries(userId: string, months = 3) {
  const since = new Date();
  since.setUTCDate(1);
  since.setUTCMonth(since.getUTCMonth() - (months - 1));
  const rows = await db.costEntry.findMany({
    where: { userId, date: { gte: since } },
    orderBy: { date: "desc" },
  });
  return rows;
}

export type CostSummary = {
  months: { key: string; label: string; total: number; groceries: number }[];
  thisMonth: number;
  lastMonth: number;
  avgGroceriesPerMonth: number;
  categoryTotals: { category: string; total: number }[];
  entries: {
    id: string; date: string; label: string; amount: number; category: string; note: string | null;
  }[];
};

export async function getCostSummary(userId: string): Promise<CostSummary> {
  const rows = await listCostEntries(userId, 3);
  const now = new Date();
  const monthKeys: string[] = [];
  for (let i = 2; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    monthKeys.push(d.toISOString().slice(0, 7));
  }
  const byMonth = new Map<string, { total: number; groceries: number }>();
  for (const k of monthKeys) byMonth.set(k, { total: 0, groceries: 0 });
  const byCategory = new Map<string, number>();
  for (const r of rows) {
    const k = r.date.toISOString().slice(0, 7);
    const cur = byMonth.get(k) ?? { total: 0, groceries: 0 };
    cur.total += r.amount;
    if (r.category === "groceries") cur.groceries += r.amount;
    byMonth.set(k, cur);
    byCategory.set(r.category, (byCategory.get(r.category) ?? 0) + r.amount);
  }
  const months = monthKeys.map((k) => ({
    key: k,
    label: new Date(k + "-01T12:00:00Z").toLocaleDateString("en-US", { month: "short", year: "numeric" }),
    total: Math.round((byMonth.get(k)?.total ?? 0) * 100) / 100,
    groceries: Math.round((byMonth.get(k)?.groceries ?? 0) * 100) / 100,
  }));
  const thisMonth = months[months.length - 1]?.total ?? 0;
  const lastMonth = months[months.length - 2]?.total ?? 0;
  const groceryMonths = months.filter((m) => m.groceries > 0);
  const avgGroceries = groceryMonths.length
    ? Math.round((groceryMonths.reduce((a, b) => a + b.groceries, 0) / groceryMonths.length) * 100) / 100
    : 0;
  return {
    months,
    thisMonth,
    lastMonth,
    avgGroceriesPerMonth: avgGroceries,
    categoryTotals: [...byCategory.entries()]
      .map(([category, total]) => ({ category, total: Math.round(total * 100) / 100 }))
      .sort((a, b) => b.total - a.total),
    entries: rows.slice(0, 60).map((r) => ({
      id: r.id, date: r.date.toISOString().slice(0, 10), label: r.label,
      amount: r.amount, category: r.category, note: r.note,
    })),
  };
}

export function fmtBudgetMoney(v: number | null, currencySymbol: string) {
  return v == null ? "—" : fmtMoney(v, { currencySymbol });
}
