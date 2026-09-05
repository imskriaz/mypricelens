import { db } from "@/lib/db";
import { SyncConsole } from "@/components/admin/sync-console";
import { ProviderAdapters } from "@/components/admin/provider-adapters";
import { TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { UrlTabs } from "@/components/ui/url-tabs";
import { timeAgo } from "@/lib/format";
import { RefreshCw, Workflow } from "lucide-react";

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function AdminSyncPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const requestedShopId = one(sp.shopId) ?? "";

  const shops = await db.shop.findMany({
    where: { status: { in: ["ACTIVE", "PENDING"] } },
    include: {
      country: { select: { flag: true, slug: true } },
      _count: { select: { listings: { where: { status: "ACTIVE" } } } },
    },
    orderBy: { name: "asc" },
  });

  const [totalRuns, failed7, updates7] = await Promise.all([
    db.syncRun.count(),
    db.syncRun.count({ where: { status: "FAILED", startedAt: { gte: new Date(Date.now() - 7 * 86400_000) } } }),
    db.syncRun.aggregate({ where: { mode: "live", startedAt: { gte: new Date(Date.now() - 7 * 86400_000) } }, _sum: { itemsUpdated: true } }),
  ]);
  const lastScheduled = await db.syncRun.findFirst({ where: { trigger: "SCHEDULED" }, orderBy: { startedAt: "desc" } });
  const totalShops = await db.shop.count();
  const initialShopId = shops.some((shop) => shop.id === requestedShopId) ? requestedShopId : "";
  const internalScheduler = process.env.INTERNAL_SCHEDULER_ENABLED?.toLowerCase() === "true";
  const internalSchedulerRuntime = process.env.INTERNAL_SCHEDULER_RUNTIME === "true";
  const cronSecret = process.env.CRON_SECRET?.trim();
  const externalEndpointReady = Boolean(cronSecret && cronSecret !== "replace-with-a-long-random-secret");
  const schedulerStatus = internalSchedulerRuntime ? "Internal running" : internalScheduler ? "Configured for packaged start" : externalEndpointReady ? "Endpoint ready" : "Not configured";

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-lg font-bold tracking-tight">Sync engine</h1>
        <p className="text-xs text-muted-foreground">
          Every provider run with history, stats, and per-line logs. Only successful live mappings publish prices;
          simulations remain private administrator tests.
        </p>
        <p className="mt-1 text-[11px] text-muted-foreground">
          Scheduler: <span className="font-semibold text-foreground">{schedulerStatus}</span>
          {internalSchedulerRuntime ? " · process-local authentication" : internalScheduler ? " · starts with npm run start" : externalEndpointReady ? " · waiting for the external platform schedule" : " · manual runs only"}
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

      <UrlTabs
        defaultValue={initialShopId ? "adapters" : "runs"}
        values={["runs", "adapters"]}
        param="view"
        className="space-y-4"
      >
        <TabsList className="h-10 rounded-full p-1">
          <TabsTrigger value="runs" className="rounded-full px-4 text-[13px] font-medium">
            <RefreshCw className="mr-1.5 size-3.5" /> Runs &amp; logs
          </TabsTrigger>
          <TabsTrigger value="adapters" className="rounded-full px-4 text-[13px] font-medium">
            <Workflow className="mr-1.5 size-3.5" /> Provider adapters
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
      </UrlTabs>
    </div>
  );
}
