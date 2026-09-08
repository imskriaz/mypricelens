import { db } from "./db";
import type { ImportOperation } from "./contracts";
export async function enqueueImportJob(input: { shopId: string; operation: ImportOperation; trigger: "MANUAL" | "SCHEDULED" }) {
  const existing = await db.importJob.findFirst({ where: { shopId: input.shopId, operation: input.operation, status: { in: ["QUEUED", "RUNNING"] } }, orderBy: { createdAt: "desc" } });
  if (existing) return { job: existing, deduplicated: true };
  const shop = await db.shop.findUniqueOrThrow({ where: { id: input.shopId }, select: { schedulePriority: true, scheduleMaxRetries: true } });
  const job = await db.importJob.create({ data: { shopId: input.shopId, operation: input.operation, trigger: input.trigger, priority: shop.schedulePriority, maxAttempts: shop.scheduleMaxRetries + 1, scheduledFor: new Date() } });
  return { job, deduplicated: false };
}
