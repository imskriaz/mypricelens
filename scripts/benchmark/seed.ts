import { createHash } from "node:crypto";
import { Prisma, PrismaClient } from "@prisma/client";
import { requireBenchmarkUrl } from "./config.mjs";

const db = new PrismaClient();
const BATCH = 2_000;
const PRICE_BATCH = 5_000;
const countries = [
  { id: "bench-country-bd", slug: "bd", name: "Bangladesh", code: "BD", currency: "BDT", currencySymbol: "৳", flag: "🇧🇩", locale: "bn", isDefault: true, sortOrder: 0 },
  { id: "bench-country-in", slug: "in", name: "India", code: "IN", currency: "INR", currencySymbol: "₹", flag: "🇮🇳", locale: "en", isDefault: false, sortOrder: 1 },
  { id: "bench-country-pk", slug: "pk", name: "Pakistan", code: "PK", currency: "PKR", currencySymbol: "₨", flag: "🇵🇰", locale: "en", isDefault: false, sortOrder: 2 },
  { id: "bench-country-lk", slug: "lk", name: "Sri Lanka", code: "LK", currency: "LKR", currencySymbol: "Rs", flag: "🇱🇰", locale: "en", isDefault: false, sortOrder: 3 },
  { id: "bench-country-np", slug: "np", name: "Nepal", code: "NP", currency: "NPR", currencySymbol: "रू", flag: "🇳🇵", locale: "en", isDefault: false, sortOrder: 4 },
] as const;
const categories = ["staples", "produce", "dairy", "beverages", "snacks", "household", "personal-care", "baby"] as const;
const brands = ["Freshway", "Daily Choice", "Harvest", "Good Home", "Local Select", "Value"];
const units = ["1 kg", "500 g", "1 L", "250 g", "12 pcs"];
const colors = ["#2563eb", "#16a34a", "#dc2626", "#7c3aed"];

function value(name: string, fallback?: string) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

function pad(value: number, width = 6) { return String(value).padStart(width, "0"); }
function at(base: Date, daysAgo: number, seconds = 0) { return new Date(base.getTime() - daysAgo * 86_400_000 - seconds * 1_000); }

async function chunks<T>(rows: T[], size: number, insert: (batch: T[]) => Promise<unknown>) {
  for (let i = 0; i < rows.length; i += size) await insert(rows.slice(i, i + size));
}

async function clearDisposableDatabase() {
  const names = await db.$queryRaw<Array<{ tablename: string }>>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'
    ORDER BY tablename
  `;
  if (!names.length) return;
  const quoted = names.map(({ tablename }) => `"${tablename.replaceAll('"', '""')}"`).join(", ");
  await db.$executeRawUnsafe(`TRUNCATE TABLE ${quoted} RESTART IDENTITY CASCADE`);
}

async function main() {
  requireBenchmarkUrl();
  if (!process.argv.includes("--reset")) throw new Error("Seeding requires --reset and the exact benchmark database");
  const scale = Number(value("--scale", "1000"));
  if (![1_000, 10_000, 100_000].includes(scale) || scale % countries.length !== 0) throw new Error("Unsupported scale");
  if (scale === 100_000 && process.env.ALLOW_100K_BENCHMARK !== "1") throw new Error("100k benchmark is not enabled");
  const asOf = value("--as-of", new Date().toISOString().slice(0, 10))!;
  const base = new Date(`${asOf}T12:00:00.000Z`);
  if (!Number.isFinite(base.getTime())) throw new Error("Invalid --as-of date");
  const perCountry = scale / countries.length;

  await clearDisposableDatabase();
  await db.country.createMany({ data: countries.map((country) => ({ ...country, active: true, createdAt: base })) });
  await db.categoryIdentity.createMany({ data: categories.map((slug, index) => ({ id: `bench-category-identity-${slug}`, slug, name: slug.replaceAll("-", " "), emoji: "📦", sortOrder: index, createdAt: base, updatedAt: base })) });
  await db.category.createMany({ data: countries.flatMap((country) => categories.map((slug, index) => ({ id: `bench-category-${country.slug}-${slug}`, canonicalCategoryId: `bench-category-identity-${slug}`, countryId: country.id, slug, name: slug.replaceAll("-", " "), emoji: "📦", sortOrder: index, status: "ACTIVE" }))) });

  const users: Prisma.UserCreateManyInput[] = Array.from({ length: 100 }, (_, index) => ({
    id: `bench-user-${pad(index, 3)}`, email: `benchmark-${pad(index, 3)}@example.invalid`, name: `Benchmark Member ${index}`,
    passwordHash: "otp", role: index === 0 ? "SUPER_ADMIN" : "USER", roles: index === 0 ? '["USER","SUPER_ADMIN"]' : '["USER"]',
    handle: `benchmark-member-${pad(index, 3)}`, avatarEmoji: "🙂", profilePublic: true, active: true, createdAt: at(base, index % 60),
  }));
  await db.user.createMany({ data: users });
  const sessionExpiry = new Date("2099-01-01T00:00:00.000Z");
  const tokens = ["a".repeat(64), "b".repeat(64)];
  await db.session.createMany({ data: tokens.map((token, index) => ({ id: `bench-session-${index}`, token: createHash("sha256").update(token).digest("hex"), userId: `bench-user-${pad(index, 3)}`, expiresAt: sessionExpiry, createdAt: base })) });

  await db.shop.createMany({ data: countries.flatMap((country) => Array.from({ length: 4 }, (_, index) => ({
    id: `bench-shop-${country.slug}-${index}`, countryId: country.id, key: `bench-${country.slug}-shop-${index}`, slug: `benchmark-shop-${index}`,
    name: `Benchmark Shop ${index + 1}`, website: `https://shop-${index}.example.invalid/${country.slug}`, color: colors[index], status: "ACTIVE",
    adapterKey: "benchmark", adapterMode: "simulation", syncEnabled: false, deliveryMode: index === 0 ? "FREE" : "FIXED", deliveryAmount: index * 15,
    deliveryFreeOver: index ? 1500 : null, createdAt: base, updatedAt: base,
  }))) });
  await db.provider.createMany({ data: countries.flatMap((country) => Array.from({ length: 2 }, (_, index) => ({
    id: `bench-provider-${country.slug}-${index}`, countryId: country.id, type: index ? "TRANSPORT" : "WHOLESALE", slug: `benchmark-provider-${index}`,
    name: `Benchmark Provider ${index + 1}`, website: `https://provider-${index}.example.invalid/${country.slug}`, description: "Deterministic benchmark provider", status: "ACTIVE", createdAt: base, updatedAt: base,
  }))) });

  const identities: Prisma.ProductIdentityCreateManyInput[] = Array.from({ length: perCountry }, (_, index) => ({
    id: `bench-identity-${pad(index)}`, canonicalKey: `benchmark-item-${pad(index)}`, canonicalName: `Benchmark Product ${pad(index)}`,
    canonicalBrand: brands[index % brands.length], canonicalUnit: units[index % units.length], mergeStatus: "CONFIRMED", mergeMethod: "RULE", confidence: 1, createdAt: base, updatedAt: base,
  }));
  await chunks(identities, BATCH, (data) => db.productIdentity.createMany({ data }));

  const productRows: Prisma.ProductCreateManyInput[] = [];
  for (const country of countries) for (let index = 0; index < perCountry; index++) {
    productRows.push({
      id: `bench-product-${country.slug}-${pad(index)}`, canonicalProductId: `bench-identity-${pad(index)}`, countryId: country.id,
      categoryId: `bench-category-${country.slug}-${categories[index % categories.length]}`, slug: `benchmark-product-${pad(index)}`,
      name: `Benchmark Product ${pad(index)}`, brand: brands[index % brands.length], unit: units[index % units.length],
      description: "Deterministic benchmark catalog item", emoji: "📦", matchKey: `benchmark-product-${pad(index)}-${units[index % units.length].replaceAll(" ", "-")}`,
      origin: index % 17 === 0 ? "COMMUNITY" : "PROVIDER", status: index % 97 === 0 ? "PENDING" : "ACTIVE", createdAt: at(base, index % 90), updatedAt: base,
    });
  }
  await chunks(productRows, BATCH, (data) => db.product.createMany({ data }));
  await chunks(productRows.map((product, index) => ({ productId: product.id!, views: (index * 37) % 20_000, linkOpens: (index * 11) % 2_000 })), BATCH, (data) => db.productMetric.createMany({ data }));

  const listingRows: Prisma.ListingCreateManyInput[] = [];
  for (const country of countries) for (let index = 0; index < perCountry; index++) for (let shopOffset = 0; shopOffset < 3; shopOffset++) {
    const shopIndex = (index + shopOffset) % 4;
    listingRows.push({
      id: `bench-listing-${country.slug}-${pad(index)}-${shopOffset}`, productId: `bench-product-${country.slug}-${pad(index)}`, shopId: `bench-shop-${country.slug}-${shopIndex}`,
      matchKey: `benchmark-product-${pad(index)}-${shopOffset}`, shopProductName: `Benchmark Product ${pad(index)} shop pack`,
      url: `https://shop-${shopIndex}.example.invalid/${country.slug}/product/${pad(index)}`, inStock: (index + shopOffset) % 19 !== 0, status: "ACTIVE", firstSeenAt: at(base, 60), lastSeenAt: base,
    });
  }
  await chunks(listingRows, BATCH, (data) => db.listing.createMany({ data }));
  await chunks(listingRows.map((listing) => ({
    id: `bench-source-${listing.id}`, shopId: listing.shopId, listingId: listing.id, productId: listing.productId, url: listing.url!, canonicalUrl: listing.url!,
    sourceKey: `source:${listing.id}`, kind: "DETAIL_PAGE", locatorHash: "", isPrimary: true, status: "ACTIVE", origin: "SEED", firstSeenAt: at(base, 60), lastSeenAt: base, createdAt: at(base, 60), updatedAt: base,
  })), BATCH, (data) => db.listingSource.createMany({ data }));

  let priceBatch: Prisma.PriceRecordCreateManyInput[] = [];
  for (let productIndex = 0; productIndex < productRows.length; productIndex++) {
    const countryIndex = Math.floor(productIndex / perCountry);
    const localIndex = productIndex % perCountry;
    const multiplier = [100, 2.1, 5.7, 6.4, 2.7][countryIndex];
    for (let shopOffset = 0; shopOffset < 3; shopOffset++) for (let day = 44; day >= 0; day--) {
      const basePrice = 12 + (localIndex % 180) * 0.7 + shopOffset * 1.25;
      // PriceRecord stores sellable prices only. Out-of-stock state remains
      // on the listing/observation and must not create a placeholder amount.
      if ((localIndex + day + shopOffset) % 31 === 0) continue;
      priceBatch.push({
        id: `bench-price-${countries[countryIndex].slug}-${pad(localIndex)}-${shopOffset}-${pad(day, 2)}`,
        listingId: `bench-listing-${countries[countryIndex].slug}-${pad(localIndex)}-${shopOffset}`,
        price: Number((basePrice * multiplier * (1 + ((localIndex + day + shopOffset) % 9 - 4) / 100)).toFixed(2)),
        inStock: true, recordedAt: at(base, day), source: "SYNC", createdAt: at(base, day),
      });
      if (priceBatch.length >= PRICE_BATCH) { await db.priceRecord.createMany({ data: priceBatch }); priceBatch = []; }
    }
  }
  if (priceBatch.length) await db.priceRecord.createMany({ data: priceBatch });

  const reportRows: Prisma.UserReportCreateManyInput[] = [];
  for (let productIndex = 0; productIndex < productRows.length; productIndex++) for (let report = 0; report < 2; report++) {
    const product = productRows[productIndex];
    const country = countries[Math.floor(productIndex / perCountry)];
    const localIndex = productIndex % perCountry;
    reportRows.push({
      id: `bench-report-${country.slug}-${pad(localIndex)}-${report}`, productId: product.id!, shopId: report ? null : `bench-shop-${country.slug}-${localIndex % 4}`,
      userId: `bench-user-${pad((productIndex + report) % 100, 3)}`, price: 10 + (localIndex % 180) + report * 0.5,
      channel: report ? "online" : "store", storeName: report ? null : "Benchmark local market", location: country.name, note: "Deterministic community report", createdAt: at(base, (localIndex + report) % 30, report),
    });
  }
  await chunks(reportRows, BATCH, (data) => db.userReport.createMany({ data }));

  const postCount = Math.max(200, Math.floor(scale / 2));
  const posts: Prisma.CommunityPostCreateManyInput[] = Array.from({ length: postCount }, (_, index) => {
    const country = countries[index % countries.length];
    return { id: `bench-post-${pad(index)}`, countryId: country.id, userId: `bench-user-${pad(index % 100, 3)}`, kind: index % 5 === 0 ? "ARTICLE" : "POST", title: index % 5 === 0 ? `Benchmark article ${index}` : null, body: `Deterministic community activity ${index}`, status: "VISIBLE", createdAt: at(base, index % 45, index % 3600), updatedAt: at(base, index % 45, index % 3600) };
  });
  await chunks(posts, BATCH, (data) => db.communityPost.createMany({ data }));
  const follows: Prisma.FollowCreateManyInput[] = Array.from({ length: 400 }, (_, index) => ({ id: `bench-follow-${pad(index)}`, followerId: `bench-user-${pad(index % 100, 3)}`, followingId: `bench-user-${pad((index * 7 + 1) % 100, 3)}`, createdAt: at(base, index % 30) })).filter((row) => row.followerId !== row.followingId);
  await db.follow.createMany({ data: follows, skipDuplicates: true });
  const socialCount = Math.min(postCount, 2_000);
  await chunks(Array.from({ length: socialCount }, (_, index) => ({ id: `bench-activity-comment-${pad(index)}`, targetType: "COMMUNITY_POST", targetId: `bench-post-${pad(index)}`, userId: `bench-user-${pad((index + 3) % 100, 3)}`, body: `Benchmark reply ${index}`, status: "VISIBLE", createdAt: at(base, index % 20, index) })), BATCH, (data) => db.activityComment.createMany({ data }));
  await chunks(Array.from({ length: socialCount }, (_, index) => ({ id: `bench-activity-reaction-${pad(index)}`, targetType: "COMMUNITY_POST", targetId: `bench-post-${pad(index)}`, userId: `bench-user-${pad((index + 5) % 100, 3)}`, kind: index % 3 === 0 ? "HELPFUL" : "LIKE", createdAt: at(base, index % 20, index) })), BATCH, (data) => db.activityReaction.createMany({ data }));
  await chunks(productRows.slice(0, Math.min(productRows.length, 1_000)).map((product, index) => ({ id: `bench-favorite-${pad(index)}`, userId: `bench-user-${pad(index % 100, 3)}`, productId: product.id!, targetPrice: index % 3 ? null : 100, createdAt: at(base, index % 30) })), BATCH, (data) => db.favorite.createMany({ data }));

  await db.exchangeRateSnapshot.create({ data: { id: "bench-fx", baseCurrency: "USD", source: "BENCHMARK", sourceUrl: "https://fx.example.invalid", rates: { BDT: 120, INR: 84, PKR: 280, LKR: 300, NPR: 135, USD: 1 }, observedAt: base, fetchedAt: base } });
  await db.siteConfig.create({ data: { key: "runtime.importRevision", value: `benchmark-${scale}-${asOf}`, type: "string", category: "sync", label: "Benchmark data revision", hint: "Disposable benchmark cache fence", updatedAt: base } });
  await db.siteConfig.create({ data: { key: "benchmark.fixture", value: JSON.stringify({ scale, asOf, version: 1 }), type: "string", category: "benchmark", label: "Disposable benchmark fixture", updatedAt: base } });
  console.log(JSON.stringify({ ok: true, scale, asOf, products: productRows.length, listings: listingRows.length, priceRecords: listingRows.length * 45, reports: reportRows.length, communityPosts: postCount }));
}

main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; }).finally(async () => db.$disconnect());
