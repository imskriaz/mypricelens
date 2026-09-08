import { db } from "@/lib/db";
import { SyncConsole } from "@/components/admin/sync-console";
import { ProviderAdapters } from "@/components/admin/provider-adapters";
import { ScheduleManager } from "@/components/admin/schedule-manager";
import { HarvestDefinitions } from "@/components/admin/harvest-definitions";
import { ListingInventory } from "@/components/admin/listing-inventory";
import { TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { UrlTabs } from "@/components/ui/url-tabs";
import { timeAgo } from "@/lib/format";
import { CalendarClock, Database, Link2, RefreshCw, Workflow } from "lucide-react";
import { requireAdmin, getAdminCountryIds } from "@/lib/auth";

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function AdminSyncPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const requestedShopId = one(sp.shopId) ?? "";
  const admin = await requireAdmin();
  if (!admin) return null;
  const countryIds = await getAdminCountryIds(admin);
  const countryFilter = countryIds ? { countryId: { in: countryIds } } : {};

  const shops = await db.shop.findMany({
    where: { status: { in: ["ACTIVE", "PENDING"] }, ...countryFilter },
    include: {
      country: { select: { flag: true, slug: true } },
      _count: { select: { listings: { where: { status: "ACTIVE" } } } },
    },
    orderBy: { name: "asc" },
  });

  const [inventorySources, inventoryProducts, inventoryCategories] = await Promise.all([
    Promise.all(shops.map((shop) => db.listingSource.findMany({
      where: { shopId: shop.id },
      include: { shop: { select: { name: true, countryId: true, country: { select: { flag: true } } } }, product: { select: { name: true } } },
      orderBy: [{ status: "desc" }, { lastSeenAt: "desc" }, { id: "desc" }],
      take: 100,
    }))).then((rows) => rows.flat()),
    db.product.findMany({
      where: { status: "ACTIVE", ...(countryIds ? { countryId: { in: countryIds } } : {}) },
      select: { id: true, countryId: true, name: true, unit: true },
      orderBy: { name: "asc" },
      take: 1_000,
    }),
    db.category.findMany({
      where: { status: "ACTIVE", ...(countryIds ? { countryId: { in: countryIds } } : {}) },
      select: { id: true, countryId: true, name: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
  ]);
  const definitionShopScope = countryIds ? { countryId: { in: countryIds } } : {};
  const harvestDefinitions = await db.harvestDefinition.findMany({
    where: countryIds ? { shops: { some: definitionShopScope } } : undefined,
    include: {
      shops: {
        where: definitionShopScope,
        select: { id: true, name: true, adapterKey: true, country: { select: { flag: true } } },
        orderBy: { name: "asc" },
      },
    },
    orderBy: { key: "asc" },
  });

  const [totalRuns, failed7, updates7] = await Promise.all([
    db.syncRun.count({ where: { shop: countryFilter } }),
    db.syncRun.count({ where: { status: "FAILED", startedAt: { gte: new Date(Date.now() - 7 * 86400_000) }, shop: countryFilter } }),
    db.syncRun.aggregate({ where: { mode: "live", startedAt: { gte: new Date(Date.now() - 7 * 86400_000) }, shop: countryFilter }, _sum: { itemsUpdated: true } }),
  ]);
  const workers = await db.importWorker.findMany({ orderBy: { lastHeartbeatAt: "desc" }, select: { id: true, name: true, version: true, status: true, lastHeartbeatAt: true, shops: { select: { id: true, name: true } } } });
  const workerRows = workers.map((worker) => ({ ...worker, effectiveStatus: worker.status === "ONLINE" && Date.now() - worker.lastHeartbeatAt.getTime() > 90_000 ? "STALE" : worker.status }));
  const lastScheduled = await db.syncRun.findFirst({ where: { trigger: "SCHEDULED", shop: countryFilter }, orderBy: { startedAt: "desc" } });
  const totalShops = await db.shop.count({ where: countryFilter });
  const initialShopId = shops.some((shop) => shop.id === requestedShopId) ? requestedShopId : "";
  const internalScheduler = process.env.INTERNAL_SCHEDULER_ENABLED?.toLowerCase() === "true";
  const internalSchedulerRuntime = process.env.INTERNAL_SCHEDULER_RUNTIME === "true";
  const cronSecret = process.env.CRON_SECRET?.trim();
  const externalEndpointReady = Boolean(cronSecret && cronSecret !== "replace-with-a-long-random-secret");
  const schedulerStatus = internalSchedulerRuntime ? "Running" : internalScheduler ? "Ready for next start" : externalEndpointReady ? "Waiting for schedule" : "Not configured";

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-lg font-bold tracking-tight">Price updates</h1>
        <p className="text-xs text-muted-foreground">
          Review shop update history and results. Only successful live updates publish prices; private tests stay unpublished.
        </p>
        <p className="mt-1 text-[11px] text-muted-foreground">
          Automatic updates: <span className="font-semibold text-foreground">{schedulerStatus}</span>
          {internalSchedulerRuntime ? " · automatic updates active" : internalScheduler ? " · begins when the service starts" : externalEndpointReady ? " · waiting for the next scheduled update" : " · manual updates only"}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
        {[
          { label: "Total runs", value: totalRuns },
          { label: "Shops", value: totalShops },
          { label: "Failed (7d)", value: failed7 },
          { label: "Published updates (7d)", value: updates7._sum.itemsUpdated?.toLocaleString() ?? 0 },
          { label: "Last scheduled", value: lastScheduled ? timeAgo(lastScheduled.startedAt) : "—" },
        ].map((s) => (
          <div key={s.label} className="rounded-xl border bg-card p-3">
            <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{s.label}</div>
            <div className="mt-1 text-lg font-bold tabular-nums">{s.value}</div>
          </div>
        ))}
      </div>
      <div className="rounded-xl border bg-card p-3">
        <div className="flex items-center justify-between gap-2"><p className="text-xs font-bold">Importer registry</p><span className="text-[10px] text-muted-foreground">sequential or parallel installations</span></div>
        <div className="mt-2 flex flex-wrap gap-2">{workerRows.length ? workerRows.map((worker) => <div key={worker.id} className="rounded-lg border bg-muted/20 px-2.5 py-2 text-[11px]"><p className="font-semibold">{worker.name} <span className={worker.effectiveStatus === "ONLINE" ? "text-emerald-600" : "text-amber-600"}>· {worker.effectiveStatus}</span></p><p className="text-muted-foreground">v{worker.version} · {worker.shops.length ? worker.shops.map((shop) => shop.name).join(", ") : "unassigned"} · heartbeat {timeAgo(worker.lastHeartbeatAt)}</p></div>) : <p className="text-[11px] text-muted-foreground">No importer has registered yet. Install and start `imports` to enable queued work.</p>}</div>
      </div>

      <UrlTabs
        defaultValue={initialShopId ? "adapters" : "runs"}
        values={["runs", "adapters", "inventory", "schedule", "definitions"]}
        param="view"
        className="space-y-4"
      >
        <TabsList className="h-10 max-w-full justify-start overflow-x-auto rounded-full p-1">
          <TabsTrigger value="runs" className="rounded-full px-4 text-[13px] font-medium">
            <RefreshCw className="mr-1.5 size-3.5" /> History &amp; details
          </TabsTrigger>
          <TabsTrigger value="adapters" className="rounded-full px-4 text-[13px] font-medium">
            <Workflow className="mr-1.5 size-3.5" /> Shop connections
          </TabsTrigger>
          <TabsTrigger value="inventory" className="rounded-full px-4 text-[13px] font-medium">
            <Link2 className="mr-1.5 size-3.5" /> Product links
          </TabsTrigger>
          <TabsTrigger value="schedule" className="rounded-full px-4 text-[13px] font-medium">
            <CalendarClock className="mr-1.5 size-3.5" /> Schedule manager
          </TabsTrigger>
          <TabsTrigger value="definitions" className="rounded-full px-4 text-[13px] font-medium">
            <Database className="mr-1.5 size-3.5" /> Definitions
          </TabsTrigger>
        </TabsList>

        <TabsContent value="runs" className="space-y-0">
          <SyncConsole
            shops={shops.map((s) => ({ id: s.id, name: s.name, flag: s.country.flag, syncEnabled: s.syncEnabled }))}
          />
        </TabsContent>

        <TabsContent value="adapters" className="space-y-0">
          <ProviderAdapters
            shops={shops.map((s) => ({
              id: s.id,
              name: s.name,
              flag: s.country.flag,
              countrySlug: s.country.slug,
              key: s.key,
              website: s.website,
              color: s.color,
              adapterKey: s.adapterKey,
              adapterMode: s.adapterMode,
              adapterConfig: s.adapterConfig,
              syncEnabled: s.syncEnabled,
              syncIntervalHours: s.syncIntervalHours,
              lastSyncAt: s.lastSyncAt?.toISOString() ?? null,
              lastSyncStatus: s.lastSyncStatus,
              lastSyncMessage: s.lastSyncMessage,
              listings: s._count.listings,
            }))}
          />
        </TabsContent>

        <TabsContent value="inventory" className="space-y-0">
          <ListingInventory
            sources={inventorySources.map((source) => ({
              id: source.id,
              shopId: source.shopId,
              shopName: source.shop.name,
              shopFlag: source.shop.country.flag,
              countryId: source.shop.countryId,
              listingId: source.listingId,
              productId: source.productId,
              productName: source.product?.name ?? null,
              url: source.url,
              kind: source.kind,
              itemLocator: source.itemLocator,
              status: source.status,
              origin: source.origin,
              decision: source.decision,
              candidateName: source.candidateName,
              candidateUnit: source.candidateUnit,
              candidateBrand: source.candidateBrand,
              candidateImageUrl: source.candidateImageUrl,
              candidatePrice: source.candidatePrice,
              candidateInStock: source.candidateInStock,
              candidateMeta: source.candidateMeta,
              candidateCategoryId: source.candidateCategoryId,
              classificationScore: source.classificationScore,
              classificationMethod: source.classificationMethod,
              llmSuggestion: source.llmSuggestion,
              isPrimary: source.isPrimary,
              lastSeenAt: source.lastSeenAt.toISOString(),
            }))}
            products={inventoryProducts}
            categories={inventoryCategories}
            shopOptions={shops.map((shop) => ({ id: shop.id, name: shop.name, flag: shop.country.flag }))}
          />
        </TabsContent>

        <TabsContent value="schedule" className="space-y-0">
          <ScheduleManager
            shops={shops.map((s) => {
              // The schedule columns are added by the scheduler migration. Keep
              // this page type-safe while older generated Prisma clients remain
              // available during the rollout.
              const schedule = s as unknown as {
                scheduleTimezone?: string | null;
                scheduleWindowStart?: string | null;
                scheduleWindowEnd?: string | null;
                scheduleJitterMinutes?: number | null;
                scheduleMaxRetries?: number | null;
                scheduleBackoffMinutes?: number | null;
                schedulePriority?: number | null;
                scheduleProofLimit?: number | null;
                scheduleMaxItems?: number | null;
                nextSyncAt?: Date | null;
              };
              return {
                id: s.id,
                name: s.name,
                flag: s.country.flag,
                syncEnabled: s.syncEnabled,
                syncIntervalHours: s.syncIntervalHours,
                scheduleTimezone: schedule.scheduleTimezone ?? "Asia/Dhaka",
                scheduleWindowStart: schedule.scheduleWindowStart ?? "00:00",
                scheduleWindowEnd: schedule.scheduleWindowEnd ?? "23:59",
                scheduleJitterMinutes: schedule.scheduleJitterMinutes ?? 15,
                scheduleMaxRetries: schedule.scheduleMaxRetries ?? 3,
                scheduleBackoffMinutes: schedule.scheduleBackoffMinutes ?? 30,
                schedulePriority: schedule.schedulePriority ?? 50,
                scheduleProofLimit: schedule.scheduleProofLimit ?? 2,
                scheduleMaxItems: schedule.scheduleMaxItems ?? 80,
                nextSyncAt: schedule.nextSyncAt?.toISOString() ?? null,
                importWorkerId: s.importWorkerId ?? null,
              };
            })}
            workers={workers.map((worker) => ({ id: worker.id, name: worker.name, status: worker.status }))}
          />
        </TabsContent>

        <TabsContent value="definitions" className="space-y-0">
          <HarvestDefinitions
            definitions={harvestDefinitions.map((definition) => {
              let config: Record<string, unknown> = {};
              try {
                const parsed: unknown = JSON.parse(definition.config);
                if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) config = parsed as Record<string, unknown>;
              } catch {
                // The editor starts empty and lets an administrator repair a
                // malformed legacy policy without breaking the page.
              }
              return {
                id: definition.id,
                key: definition.key,
                adapterKey: definition.adapterKey,
                version: definition.version,
                enabled: definition.enabled,
                strategy: definition.strategy,
                config,
                notes: definition.notes,
                createdAt: definition.createdAt.toISOString(),
                updatedAt: definition.updatedAt.toISOString(),
                shops: definition.shops.map((shop) => ({ id: shop.id, name: shop.name, adapterKey: shop.adapterKey, flag: shop.country.flag })),
              };
            })}
          />
        </TabsContent>
      </UrlTabs>
    </div>
  );
}
