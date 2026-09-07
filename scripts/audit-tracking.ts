import assert from 'node:assert/strict';
import { config } from 'dotenv';
config({ path: '.env.local', quiet: true });
async function main() {
  const { db } = await import('../src/lib/db');
  const base = process.env.AUDIT_BASE_URL ?? 'http://127.0.0.1:3012';
  const category = await db.category.findFirst({ where: { status: 'ACTIVE' } });
  assert(category);
  const counts = await Promise.all([db.product.count(), db.productMetric.count()]);
  const tag = `resource-audit-${Date.now()}`;
  let id: string | undefined;
  try {
    const product = await db.product.create({ data: { countryId: category.countryId, categoryId: category.id, slug: tag, matchKey: tag, name: tag, unit: 'item', status: 'HIDDEN' } });
    id = product.id;
    const post = (productId: string, type: string) => fetch(`${base}/api/track`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ productId, type }) });
    const responses = await Promise.all(Array.from({ length: 20 }, (_, i) => post(product.id, i < 12 ? 'view' : 'link_open')));
    for (const response of responses) { assert.equal(response.status, 200); assert.deepEqual(await response.json(), { ok: true }); }
    const metrics = await db.productMetric.findUniqueOrThrow({ where: { productId: product.id } });
    assert.equal(metrics.views, 12);
    assert.equal(metrics.linkOpens, 8);
    const missing = await post(`${tag}-missing`, 'view');
    assert.equal(missing.status, 404);
    const invalid = await post('', 'view');
    assert.equal(invalid.status, 400);
    console.log('Tracking PostgreSQL audit: 20 concurrent writes preserved all 12 views/8 link opens; missing=404 and empty=400.');
  } finally {
    if (id) {
      await db.productMetric.deleteMany({ where: { productId: id } });
      await db.product.delete({ where: { id } });
    }
    assert.deepEqual(await Promise.all([db.product.count(), db.productMetric.count()]), counts);
    await db.$disconnect();
    console.log('Temporary product and metric removed; pre/post row counts match.');
  }
}
main().catch(() => { console.error('Tracking resource audit failed'); process.exitCode = 1; });
