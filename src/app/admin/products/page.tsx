import { Suspense } from "react";
import { db } from "@/lib/db";
import { ProductsTable } from "@/components/admin/products-table";
import { CategoriesTable } from "@/components/admin/categories-table";
import { TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { UrlTabs } from "@/components/ui/url-tabs";
import { Package, Shapes } from "lucide-react";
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
  const admin = await requireAdmin();
  if (!admin) return null;
  const countryIds = await getAdminCountryIds(admin);
  const countryFilter = countryIds ? { countryId: { in: countryIds } } : {};

  const [products, categories] = await Promise.all([
    db.product.findMany({
      where: {
        ...countryFilter,
        ...(origin ? { origin } : {}),
        ...(status ? { status } : {}),
      },
      include: {
        country: { select: { slug: true, flag: true } },
        category: { select: { name: true } },
        submitter: { select: { name: true } },
        listings: { where: { status: "ACTIVE" }, select: { id: true } },
        reports: { select: { id: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    db.category.findMany({
      where: countryFilter,
      include: {
        country: { select: { flag: true } },
        _count: { select: { products: true } },
      },
      orderBy: [{ origin: "desc" }, { sortOrder: "asc" }],
    }),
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

      <UrlTabs defaultValue="products" values={["products", "categories"]} param="view" className="space-y-4">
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
        </TabsList>

        <TabsContent value="products" className="space-y-0">
          <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
            <ProductsTable
              products={products.map((p) => ({
                id: p.id,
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
              }))}
              filters={{ origin, status }}
            />
          </Suspense>
        </TabsContent>

        <TabsContent value="categories" className="space-y-0">
          <CategoriesTable
            categories={categories.map((c) => ({
              id: c.id,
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
