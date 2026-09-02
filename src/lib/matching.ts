// Deterministic product matching.
// A matchKey is a normalized signature of (brand? + name + unit), so the same
// physical product coming from different shops always maps to the SAME key.
// Examples:
//   "Teer Atta (Flour) 2kg"        -> "teer-atta-flour-2-kg"
//   "teer atta flour — 2 KG"       -> "teer-atta-flour-2-kg"
//   "Fresh Sliced Bread 400g"      -> "fresh-sliced-bread-400-g"

const NOISE = new Set([
  "the", "a", "an", "of", "with", "and", "new", "best", "premium", "quality",
  "local", "imported", "regular", "fresh", "pack", "pcs", "piece", "pieces",
]);

// unit tokens are preserved but normalized (500g -> 500-g, 1.25L -> 1-25-l)
export function normalizeToken(t: string): string {
  return t
    .toLowerCase()
    .replace(/[°]/g, "")
    .replace(/[^a-z0-9.]/g, "");
}

export function makeMatchKey(parts: { brand?: string | null; name: string; unit?: string | null }): string {
  const segments: string[] = [];
  if (parts.brand) segments.push(parts.brand);
  segments.push(parts.name);
  const unit = parts.unit ? parts.unit.trim() : "";
  const tokens = segments
    .join(" ")
    .split(/[\s,()\-–/|]+/)
    .map((t) => normalizeToken(t))
    .filter((t) => t.length > 0 && !NOISE.has(t));

  if (unit) {
    const unitTokens = unit
      .split(/[\s.,()\-–/|]+/)
      .map((t) => normalizeToken(t))
      .filter((t) => t.length > 0 && !NOISE.has(t));
    tokens.push(...unitTokens);
  }

  // de-duplicate tokens while keeping order
  const seen = new Set<string>();
  const final = tokens.filter((t) => {
    if (seen.has(t)) return false;
    seen.add(t);
    return true;
  });

  return final.join("-");
}

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}
