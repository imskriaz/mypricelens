// Community helpers — expandable categories used by product & source submission.
import { db } from "./db";
import { slugify } from "./matching";
import { getSiteConfig } from "./config";

export type CategoryInput = { name?: unknown; emoji?: unknown; parent?: unknown };

// Find an existing category by slug, or create a COMMUNITY one on the fly.
// Supports ONE level of subcategories: pass `parent` (top-level slug) to
// create a subcategory under it. When community.categoryModeration is on,
// new categories start PENDING — they're accepted on the submission but only
// show in public filters after an admin approves them.
export async function findOrCreateCategory(
  countryId: string,
  slugOrInput: string | CategoryInput
): Promise<{ ok: true; category: { id: string; slug: string; name: string; status: string } } | { ok: false; error: string }> {
  let slug: string | null = null;
  let name: string | null = null;
  let emoji = "📦";
  let parentSlug: string | null = null;

  if (typeof slugOrInput === "string") {
    slug = slugOrInput;
  } else {
    name = String(slugOrInput.name ?? "").trim();
    emoji = String(slugOrInput.emoji ?? "📦").slice(0, 4) || "📦";
    parentSlug = slugOrInput.parent ? String(slugOrInput.parent).trim() : null;
    if (name.length < 2) return { ok: false, error: "Category name is too short" };
    if (name.length > 40) return { ok: false, error: "Category name is too long" };
    slug = slugify(name);
    if (!slug) return { ok: false, error: "Category name must contain letters" };
  }

  const existing = await db.category.findFirst({ where: { countryId, slug } });
  if (existing) {
    if (existing.status === "HIDDEN") return { ok: false, error: `Category "${existing.name}" is hidden by admins` };
    return { ok: true, category: { id: existing.id, slug: existing.slug, name: existing.name, status: existing.status } };
  }

  if (typeof slugOrInput !== "string") {
    const config = await getSiteConfig();
    if (!config["community.categoriesEnabled"]) {
      return { ok: false, error: "Community categories are disabled" };
    }
    // subcategory creation — parent must exist and be a TOP-LEVEL category
    let parentId: string | null = null;
    if (parentSlug) {
      const parent = await db.category.findFirst({
        where: { countryId, slug: parentSlug, parentId: null, status: { in: ["ACTIVE", "PENDING"] } },
      });
      if (!parent) return { ok: false, error: "Parent category not found for the new subcategory" };
      parentId = parent.id;
    }
    const status = config["community.categoryModeration"] ? "PENDING" : "ACTIVE";
    const maxSort = await db.category.findFirst({
      where: { countryId, parentId: null },
      orderBy: { sortOrder: "desc" },
      select: { sortOrder: true },
    });
    const maxSubSort = parentId
      ? await db.category.findFirst({ where: { countryId, parentId }, orderBy: { sortOrder: "desc" }, select: { sortOrder: true } })
      : null;
    const created = await db.$transaction(async (tx) => {
      const canonical = await tx.categoryIdentity.upsert({ where: { slug }, create: { slug, name: name!, emoji }, update: {} });
      return tx.category.create({ data: {
        canonicalCategoryId: canonical.id,
        countryId, slug, name: name!, emoji, origin: "COMMUNITY", status,
        parentId,
        sortOrder: (parentId ? (maxSubSort?.sortOrder ?? 0) : (maxSort?.sortOrder ?? 0)) + 1,
      } });
    });
    return { ok: true, category: { id: created.id, slug: created.slug, name: created.name, status: created.status } };
  }

  return { ok: false, error: "Category not found — pick one or add a new one" };
}
