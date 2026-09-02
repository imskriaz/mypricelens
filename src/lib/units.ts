// Unit parsing & price normalization — lets shoppers compare the true value
// of different pack sizes (per kg / per L). Pure functions, no deps.

export type ParsedUnit = {
  amount: number; // 5 for "5 kg"
  kind: "kg" | "g" | "l" | "ml" | "pc" | "dozen" | "unknown";
};

const UNIT_PATTERNS: { re: RegExp; kind: ParsedUnit["kind"]; factor: number }[] = [
  // metric weight
  { re: /([\d.]+)\s*(?:kg|kilogram|kgs)\b/i, kind: "kg", factor: 1 },
  { re: /([\d.]+)\s*(?:g|gram|grams|gm|gm\.?)\b/i, kind: "g", factor: 0.001 },
  // metric volume
  { re: /([\d.]+)\s*(?:l|ltr|litre|liter|litres|liters)\b/i, kind: "l", factor: 1 },
  { re: /([\d.]+)\s*(?:ml|millilitre|milliliter)\b/i, kind: "ml", factor: 0.001 },
  // pieces
  { re: /([\d.]+)\s*(?:pcs|pieces|pc|piece)\b/i, kind: "pc", factor: 1 },
  { re: /([\d.]+)\s*(?:dozen|dzn)\b/i, kind: "dozen", factor: 12 },
];

export function parseUnit(unit: string | null | undefined): ParsedUnit | null {
  if (!unit) return null;
  const u = unit.trim().toLowerCase();
  if (!u) return null;
  for (const p of UNIT_PATTERNS) {
    const m = u.match(p.re);
    if (m) {
      const amount = Number(m[1]);
      if (!isFinite(amount) || amount <= 0) continue;
      return { amount, kind: p.kind };
    }
  }
  return null;
}

// price per kg / per L when the unit converts, else null
export function unitBase(parsed: ParsedUnit): { amount: number; label: string } | null {
  switch (parsed.kind) {
    case "kg":
      return { amount: parsed.amount, label: "kg" };
    case "g":
      return { amount: parsed.amount * 0.001, label: "kg" };
    case "l":
      return { amount: parsed.amount, label: "L" };
    case "ml":
      return { amount: parsed.amount * 0.001, label: "L" };
    default:
      return null;
  }
}

export type NormalizedPrice = {
  per: number; // price per base unit
  label: string; // "kg" | "L"
};

export function pricePerBase(price: number, unit: string | null | undefined): NormalizedPrice | null {
  const parsed = parseUnit(unit);
  if (!parsed) return null;
  const base = unitBase(parsed);
  if (!base || base.amount <= 0) return null;
  return { per: price / base.amount, label: base.label };
}

// shared display helper (server + client safe)
export function fmtUnitPrice(price: number, unit: string | null | undefined, currencySymbol: string): string | null {
  const norm = pricePerBase(price, unit);
  if (!norm) return null;
  const rounded = norm.per >= 100 ? Math.round(norm.per) : Math.round(norm.per * 10) / 10;
  return `${currencySymbol}${rounded}/${norm.label}`;
}
