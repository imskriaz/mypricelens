// Offline parity and query-budget check; no database or network is used.
// Run: npx tsx scripts/audit-activity-queries.ts
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const sources = ["priceRecord", "userReport", "comment", "product", "provider", "providerService", "producerOffer", "communityPost", "harvestedArticle"];
const kinds = ["price", "report", "comment", "product", "provider", "service", "offer", "post", "article"];
const targets = ["PRICE", "REPORT", "COMMENT", "PRODUCT", "PROVIDER", "SERVICE", "OFFER", "POST", "ARTICLE", "ACTIVITY_COMMENT"];
const user = { id: "u1", name: "Public user", handle: "public", avatarEmoji: "U", active: true, profilePublic: true };
const product = { name: "Rice", slug: "rice", unit: "kg", emoji: "R" };
const shop = { id: "shop", name: "Shop", slug: "shop", country: { slug: "bd" } };
const fixtures = Object.fromEntries(sources.map((source, sourceIndex) => [source, Array.from({ length: 4 }, (_, index) => ({
  id: `${source}-${index}`, ...product, name: "Item", brand: null, createdAt: new Date(100_000 - index * 1000),
  updatedAt: new Date(100_000 - index * 1000), recordedAt: new Date(100_000 - index * 1000), publishedAt: new Date(100_000 - index * 1000),
  user, submitter: index === 1 ? { ...user, profilePublic: false } : user, producer: user, owner: user,
  product, shop, provider: { ...shop, emoji: "P" }, listing: { product, shop }, changes: [], price: 100, inStock: true,
  actorType: index === 1 ? "SHOP" : index === 2 ? "PROVIDER" : "USER", actorShop: shop, actorProvider: { ...shop, emoji: "P" },
  type: "LOCAL_SHOP", body: `Body ${sourceIndex}`, title: "Title", quantity: 2, askingPrice: 100, rate: 20,
  status: index % 2 ? "OPEN" : "MATCHED", kind: index % 2 ? "ARTICLE" : "UPDATE", imageUrl: "https://example.com/image",
  source: { name: "News", homepageUrl: "https://example.com" }, url: "https://example.com/article",
}))]));
type Query = { where: unknown; orderBy: unknown; take: number };
function load(source: string) {
  const queries = new Map<string, Query>();
  const db = Object.fromEntries(sources.map((name) => [name, { findMany: async (args: Query) => {
    queries.set(name, args);
    return fixtures[name].slice(0, args.take);
  } }]));
  const mocks: Record<string, unknown> = {
    "@/lib/db": { db },
    "@/lib/price-provenance": { publishedPriceCutoff: () => new Date(0), PUBLISHED_PRICE_SOURCES: ["PROVIDER"] },
    "@/lib/activity-social": {
      visibleActivityActorWhere: { user: { active: true }, OR: [{ actorType: "USER" }, { actorType: "SHOP" }, { actorType: "PROVIDER" }] },
      loadActivitySocial: async (rows: { targetType: string; targetId: string }[], viewer?: string) => new Map(rows.map((row) => [`${row.targetType}:${row.targetId}`, { comments: 2, reactions: { LIKE: 1, HELPFUL: 0, INSIGHTFUL: 0 }, viewerReactions: viewer ? ["LIKE"] : [] }])),
      publicActivityActor: (row: typeof fixtures[string][number]) => {
        const actor = row.actorType === "SHOP" ? row.actorShop : row.actorType === "PROVIDER" ? row.actorProvider : row.user;
        return { name: actor.name, href: `/actor/${actor.id}`, emoji: "A" };
      },
    },
  };
  const context = { exports: {} as { getPublicActivity: (...args: unknown[]) => Promise<unknown> }, require: (key: string) => {
    assert.ok(key in mocks, `Unexpected dependency ${key}`);
    return mocks[key];
  } };
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, context);
  return { run: context.exports.getPublicActivity, queries };
}

async function main() {
  const before = load(execFileSync("git", ["show", "6744799:src/lib/activity.ts"], { encoding: "utf8" }));
  const after = load(readFileSync("src/lib/activity.ts", "utf8"));
  const normalized = (value: unknown) => JSON.parse(JSON.stringify(value));
  let cases = 0;
  const compare = async (selected?: string[], focus?: { targetType: string; targetId: string }, limit = 3) => {
    before.queries.clear(); after.queries.clear();
    const args = ["bd-id", "bd", "T", limit, "viewer", selected, focus];
    assert.deepEqual(normalized(await after.run(...args)), normalized(await before.run(...args)));
    for (const [name, query] of after.queries) {
      const original = before.queries.get(name)!;
      // Privacy predicates, source ordering, and per-source cutoffs must stay identical.
      assert.deepEqual(normalized(query.where), normalized(original.where));
      assert.deepEqual(normalized(query.orderBy), normalized(original.orderBy));
      assert.equal(query.take, original.take);
    }
    cases++;
  };
  for (let mask = 0; mask < 1 << kinds.length; mask++) await compare(kinds.filter((_, index) => mask & (1 << index)));
  await compare(); assert.equal(after.queries.size, 9);
  await compare(["article"]); assert.deepEqual([...after.queries.keys()], ["communityPost", "harvestedArticle"]);
  await compare(["price"]); assert.deepEqual([...after.queries.keys()], ["priceRecord"]);
  for (const targetType of targets) {
    for (const index of [0, 3]) {
      const targetId = `${sources[targets.indexOf(targetType)]}-${index}`;
      await compare(undefined, { targetType, targetId });
      assert.ok(after.queries.size <= 1);
      for (const kind of kinds) await compare([kind], { targetType, targetId });
    }
  }
  await compare(["article"], undefined, 1);
  console.log(`Activity query audit passed: ${cases} parity cases; all=9, articles=2, price=1, focus<=1 source queries.`);
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
