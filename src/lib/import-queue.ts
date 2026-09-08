import { db } from "./db";
import type { WorkerOperation } from "./import-contract";

export async function enqueueImportJob(input: {
  shopId: string;
  trigger: "MANUAL" | "SCHEDULED";
  operation: WorkerOperation;
  priority?: number;
  scheduledFor?: Date;
  continuation?: boolean;
  payload?: unknown;
}) {
  const singleton = !["PARTNER_PRICE_PUSH", "PREVIEW"].includes(input.operation);
  const existing = singleton ? await db.importJob.findFirst({
    where: { shopId: input.shopId, operation: input.operation, status: { in: ["QUEUED", "RUNNING"] } },
    orderBy: { createdAt: "desc" },
  }) : null;
  if (existing) return { job: existing, deduplicated: true };
  try {
    const shop = await db.shop.findUniqueOrThrow({ where: { id: input.shopId }, select: { schedulePriority: true, scheduleMaxRetries: true, importWorkerId: true } });
    const job = await db.$transaction(async (tx) => {
      const created = await tx.importJob.create({
        data: {
          shopId: input.shopId,
          trigger: input.trigger,
          operation: input.operation,
          priority: input.priority ?? shop.schedulePriority,
          maxAttempts: Math.max(1, shop.scheduleMaxRetries + 1),
          scheduledFor: input.scheduledFor ?? new Date(),
          payload: input.payload == null ? null : JSON.stringify(input.payload),
          assignedWorkerId: shop.importWorkerId,
        },
      });
      if (!input.continuation && (input.operation === "CATALOG_DISCOVERY" || input.operation === "PRICE_REFRESH")) {
        await tx.shop.update({
          where: { id: input.shopId },
          data: input.operation === "CATALOG_DISCOVERY"
            ? { catalogCursor: null, catalogComplete: false, catalogItemsSeen: 0 }
            : { priceCursor: 0 },
        });
      }
      return created;
    });
    return { job, deduplicated: false };
  } catch (error) {
    if (!singleton || (error as { code?: string }).code !== "P2002") throw error;
    const job = await db.importJob.findFirstOrThrow({ where: { shopId: input.shopId, operation: input.operation, status: { in: ["QUEUED", "RUNNING"] } }, orderBy: { createdAt: "desc" } });
    return { job, deduplicated: true };
  }
}
