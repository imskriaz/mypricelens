import { getSiteConfig, CONFIG_DEFS } from "@/lib/config";
import { db } from "@/lib/db";
import { ConfigForm } from "@/components/admin/config-form";
import { getEmailReadiness } from "@/lib/email";

export default async function AdminConfigPage() {
  const [config, pending, email, emailCounts] = await Promise.all([
    getSiteConfig(),
    db.sourceSubmission.count({ where: { status: "PENDING" } }),
    getEmailReadiness(),
    db.emailLog.groupBy({ by: ["status"], _count: { _all: true } }),
  ]);

  const rows = CONFIG_DEFS.map((d) => ({
    key: d.key,
    label: d.label,
    hint: d.hint ?? null,
    type: d.type,
    category: d.category,
    value: d.secret ? "" : config[d.key] ?? d.default,
    secret: d.secret ?? false,
    configured: d.secret ? String(config[d.key] ?? "").length > 0 : false,
  }));

  const outbox = Object.fromEntries(emailCounts.map((row) => [row.status, row._count._all]));

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-bold tracking-tight">Website configuration & status</h1>
        <p className="text-xs text-muted-foreground">
          Global site-level settings — sync defaults, community rules, public intake and display. Changes apply
          immediately (in-memory config cache re-reads on save).
        </p>
      </div>
      <ConfigForm
        rows={rows}
        pendingSubmissions={pending}
        email={{ ...email, sent: outbox.SENT ?? 0, queued: outbox.QUEUED ?? 0, failed: outbox.FAILED ?? 0 }}
      />
    </div>
  );
}
