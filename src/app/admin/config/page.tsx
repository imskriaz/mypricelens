import { getSiteConfig, CONFIG_DEFS } from "@/lib/config";
import { db } from "@/lib/db";
import { ConfigForm } from "@/components/admin/config-form";

export default async function AdminConfigPage() {
  const [config, pending] = await Promise.all([
    getSiteConfig(),
    db.sourceSubmission.count({ where: { status: "PENDING" } }),
  ]);

  const rows = CONFIG_DEFS.map((d) => ({
    key: d.key,
    label: d.label,
    hint: d.hint ?? null,
    type: d.type,
    category: d.category,
    value: config[d.key] ?? d.default,
  }));

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-bold tracking-tight">Website configuration & status</h1>
        <p className="text-xs text-muted-foreground">
          Global site-level settings — sync defaults, community rules, public intake and display. Changes apply
          immediately (in-memory config cache re-reads on save).
        </p>
      </div>
      <ConfigForm rows={rows} pendingSubmissions={pending} />
    </div>
  );
}
