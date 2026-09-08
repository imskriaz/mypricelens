export const IMPORT_OPERATIONS = ["PRICE_REFRESH", "CATALOG_DISCOVERY", "FX_REFRESH"] as const;
export type ImportOperation = (typeof IMPORT_OPERATIONS)[number];
export const WORKER_OPERATIONS = [...IMPORT_OPERATIONS, "PARTNER_PRICE_PUSH", "PREVIEW", "IMAGE_AUDIT", "ARTICLE_HARVEST"] as const;
export type WorkerOperation = (typeof WORKER_OPERATIONS)[number];

export function parseImportOperation(value: unknown, fallback: ImportOperation = "PRICE_REFRESH"): ImportOperation {
  return IMPORT_OPERATIONS.includes(value as ImportOperation) ? value as ImportOperation : fallback;
}
