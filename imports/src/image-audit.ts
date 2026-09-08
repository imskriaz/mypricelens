import { db } from "./db";
import { checkImageSrc } from "./images";
import { withImportLease, type ImportLease } from "./lease";

export async function runImageAudit(countryId: string, limit: number, lease: ImportLease) {
  const rows = await db.product.findMany({
    where: { countryId, imageUrl: { not: null } },
    select: { id: true, name: true, imageUrl: true },
    take: Math.max(1, Math.min(120, limit)),
    orderBy: { imageCheckedAt: "asc" },
  });
  let ok = 0; let broken = 0;
  const details: { name: string; status: string; reason: string }[] = [];
  for (const row of rows) {
    const check = await checkImageSrc(row.imageUrl!);
    const status = check.ok ? "OK" : "BROKEN";
    if (check.ok) ok += 1; else broken += 1;
    await withImportLease(lease, (tx) => tx.product.update({ where: { id: row.id }, data: { imageStatus: status, imageCheckedAt: new Date() } }));
    if (details.length < 30) details.push({ name: row.name, status, reason: check.reason ?? "" });
  }
  return { checked: rows.length, ok, broken, details };
}
