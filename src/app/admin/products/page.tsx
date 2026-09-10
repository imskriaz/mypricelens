import { Suspense } from "react";
import { db } from "@/lib/db";
import { ProductsTable } from "@/components/admin/products-table";
import { CategoriesTable } from "@/components/admin/categories-table";
import { GenericProductsTable } from "@/components/admin/generic-products-table";
import { TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { UrlTabs } from "@/components/ui/url-tabs";
import { Package, Shapes, Tags } from "lucide-react";
import { requireAdmin, getAdminCountryIds } from "@/lib/auth";

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function AdminProductsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const origin = one(sp.origin) ?? "";
  const status = one(sp.status) ?? "";
  const page = Math.max(1, Number(one(sp.page) ?? 1) || 1);
  const pageSize = 100;
  const admin = await requireAdmin();
  if (!admin) return null;
  const countryIds = await getAdminCountryIds(admin);
  const countryFilter = countryIds ? { countryId: { in: countryIds } } : {};

  const productWhere = {
    ...countryFilter,
    ...(origin ? { origin } : {}),
    ...(status ? { status } : {}),
  };
  const [products, productTotal, categories, countries, shops, generics] = await Promise.all([
    db.product.findMany({
      where: productWhere,
      include: {
        country: { select: { slug: true, flag: true } },
        category: { select: { name: true } },
        submitter: { select: { name: true } },
        listings: { where: { status: "ACTIVE" }, select: { id: true } },
        listingSources: { where: { status: { in: ["ACTIVE", "PENDING"] } }, select: { id: true, shopId: true, url: true, kind: true, status: true, isPrimary: true, candidatePrice: true, candidateBrand: true, candidateImageUrl: true, candidateInStock: true, candidateMeta: true, itemLocator: true } },
        reports: { select: { id: true } },
      },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    db.product.count({ where: productWhere }),
    db.category.findMany({
      where: countryFilter,
      include: {
        country: { select: { flag: true } },
        _count: { select: { products: true } },
      },
      orderBy: [{ origin: "desc" }, { sortOrder: "asc" }],
    }),
    db.country.findMany({ where: countryIds ? { id: { in: countryIds } } : {}, select: { id: true, name: true, flag: true }, orderBy: { name: "asc" } }),
    db.shop.findMany({ where: countryIds ? { countryId: { in: countryIds } } : {}, select: { id: true, countryId: true, name: true, color: true }, orderBy: { name: "asc" } }),
    db.genericProduct.findMany({ where: { categoryIdentity: countryIds ? { categories: { some: { countryId: { in: countryIds } } } } : undefined }, include: { categoryIdentity: { select: { name: true } }, _count: { select: { products: true } } }, orderBy: [{ active: "desc" }, { name: "asc" }] }),
  ]);

  const pendingCats = categories.filter((c) => c.status === "PENDING").length;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-bold tracking-tight">Catalog &amp; community submissions</h1>
        <p className="text-xs text-muted-foreground">
          Manage products and categories across all countries, and review community submissions.
        </p>
      </div>

      <UrlTabs defaultValue="products" values={["products", "categories", "generics"]} param="view" className="space-y-4">
        <TabsList className="h-10 rounded-full p-1">
          <TabsTrigger value="products" className="rounded-full px-4 text-[13px] font-medium">
            <Package className="mr-1.5 size-3.5" /> Products
          </TabsTrigger>
          <TabsTrigger value="categories" className="rounded-full px-4 text-[13px] font-medium">
            <Shapes className="mr-1.5 size-3.5" /> Categories
            {pendingCats ? (
              <span className="ml-1.5 rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-bold text-primary-foreground">{pendingCats}</span>
            ) : null}
          </TabsTrigger>
          <TabsTrigger value="generics" className="rounded-full px-4 text-[13px] font-medium"><Tags className="mr-1.5 size-3.5" /> Generic products</TabsTrigger>
        </TabsList>

        <TabsContent value="products" className="space-y-0">
          <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
            <ProductsTable
              products={products.map((p) => ({
                id: p.id,
                countryId: p.countryId,
                categoryId: p.categoryId,
                slug: p.slug,
                name: p.name,
                emoji: p.emoji,
                unit: p.unit,
                matchKey: p.matchKey,
                origin: p.origin,
                status: p.status,
                countrySlug: p.country.slug,
                countryFlag: p.country.flag,
                categoryName: p.category.name,
                listings: p.listings.length,
                reports: p.reports.length,
                submittedByName: p.submitter?.name ?? null,
                shopLinks: shops.filter((shop) => shop.countryId === p.countryId).map((shop) => ({ shopId: shop.id, shopName: shop.name, shopColor: shop.color, links: p.listingSources.filter((source) => source.shopId === shop.id) })),
              }))}
              filters={{ origin, status }}
              pagination={{ page, pageSize, total: productTotal }}
              countries={countries}
              categories={categories.map((category) => ({ id: category.id, countryId: category.countryId, name: category.name }))}
            />
          </Suspense>
        </TabsContent>

        <TabsContent value="generics" className="space-y-3">
          <p className="text-xs text-muted-foreground">Edit the product-level generic label, keywords and public visibility. Exact shop products remain separate.</p>
          <GenericProductsTable generics={generics.map((generic) => ({ id: generic.id, slug: generic.slug, name: generic.name, keywords: generic.keywords, active: generic.active, categoryName: generic.categoryIdentity.name, products: generic._count.products }))} />
        </TabsContent>

        <TabsContent value="categories" className="space-y-0">
          <CategoriesTable
            categories={categories.map((c) => ({
              id: c.id,
              countryId: c.countryId,
              name: c.name,
              emoji: c.emoji,
              slug: c.slug,
              countryFlag: c.country.flag,
              origin: c.origin,
              status: c.status,
              products: c._count.products,
            }))}
          />
        </TabsContent>
      </UrlTabs>
    </div>
  );
}
