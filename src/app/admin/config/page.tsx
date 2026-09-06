import { getSiteConfig, CONFIG_DEFS } from "@/lib/config";
import { db } from "@/lib/db";
import { ConfigForm } from "@/components/admin/config-form";
import { getEmailReadiness } from "@/lib/email";
import { getAiRuntimeStatus } from "@/lib/ai-runtime";

export default async function AdminConfigPage() {
  const [config, pending, email, emailCounts, ai] = await Promise.all([
    getSiteConfig(),
    db.sourceSubmission.count({ where: { status: "PENDING" } }),
    getEmailReadiness(),
    db.emailLog.groupBy({ by: ["status"], _count: { _all: true } }),
    getAiRuntimeStatus(),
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
        <h1 className="text-lg font-bold tracking-tight">Website settings & status</h1>
        <p className="text-xs text-muted-foreground">
          Manage price updates, community features, submissions, and appearance. Changes apply when saved.
        </p>
      </div>
      <ConfigForm
        rows={rows}
        pendingSubmissions={pending}
        email={{ ...email, sent: outbox.SENT ?? 0, queued: outbox.QUEUED ?? 0, failed: outbox.FAILED ?? 0 }}
        ai={ai}
      />
    </div>
  );
}
