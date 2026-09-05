import { db } from "@/lib/db";
import { SourcesTable } from "@/components/admin/sources-table";
import { ProviderDirectory, SourcesTabs } from "@/components/admin/provider-directory";

export default async function AdminSourcesPage() {
  const [submissions, providers] = await Promise.all([
    db.sourceSubmission.findMany({
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      include: { country: { select: { flag: true, name: true } } },
    }),
    db.provider.findMany({
      orderBy: [{ claimStatus: "asc" }, { name: "asc" }],
      include: {
        country: { select: { flag: true } },
        claimedBy: { select: { name: true, email: true } },
      },
    }),
  ]);

  const pending = submissions.filter((s) => s.status === "PENDING").length;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-bold tracking-tight">Provider intake &amp; directory</h1>
        <p className="text-xs text-muted-foreground">
          Providers submitted via the public form. Shops get a disabled live adapter that requires a reviewed page mapping;
          manufacturers / cold storage / distributors / transport / wholesale approve into the provider directory —
          where listings get verified and owner claims decided.
        </p>
      </div>

      <div className="flex gap-2.5">
        <div className="rounded-xl border bg-card px-3 py-2">
          <span className="text-[11px] uppercase tracking-wide text-muted-foreground">Pending review</span>
          <span className="ml-2 text-lg font-bold tabular-nums text-amber-600 dark:text-amber-400">{pending}</span>
        </div>
        <div className="rounded-xl border bg-card px-3 py-2">
          <span className="text-[11px] uppercase tracking-wide text-muted-foreground">Total submissions</span>
          <span className="ml-2 text-lg font-bold tabular-nums">{submissions.length}</span>
        </div>
        <div className="rounded-xl border bg-card px-3 py-2">
          <span className="text-[11px] uppercase tracking-wide text-muted-foreground">Directory</span>
          <span className="ml-2 text-lg font-bold tabular-nums">{providers.length}</span>
        </div>
      </div>

      <SourcesTabs
        submissionsView={
          <SourcesTable
            submissions={submissions.map((s) => ({
              id: s.id,
              submitterName: s.submitterName,
              submitterEmail: s.submitterEmail,
              submitterPhone: s.submitterPhone,
              siteName: s.siteName,
              siteUrl: s.siteUrl,
              countryFlag: s.country.flag,
              countryName: s.country.name,
              siteCategory: s.siteCategory,
              providerType: s.providerType,
              dataNotes: s.dataNotes,
              categoriesCsv: s.categoriesCsv,
              notes: s.notes,
              status: s.status,
              reviewNote: s.reviewNote,
              createdAt: s.createdAt.toISOString(),
              createdShopId: s.createdShopId,
              createdProviderId: s.createdProviderId,
            }))}
          />
        }
        directoryView={
          <ProviderDirectory
            providers={providers.map((p) => ({
              id: p.id,
              name: p.name,
              type: p.type,
              emoji: p.emoji,
              website: p.website,
              location: p.location,
              contactEmail: p.contactEmail,
              countryFlag: p.country.flag,
              verified: p.verifiedAt != null,
              claimStatus: p.claimStatus,
              claimedBy: p.claimedBy?.name ?? null,
              claimedByEmail: p.claimedBy?.email ?? null,
            }))}
          />
        }
      />
    </div>
  );
}
