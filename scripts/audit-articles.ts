import assert from "node:assert/strict";
import { config as loadEnv } from "dotenv";
loadEnv({ path: ".env.local", quiet: true });
import { parseArticleFeed, parseArticleFeedDefinitions } from "../imports/src/articles";

const fixture = `<?xml version="1.0"?><rss><channel><item><title>Rice prices ease</title><link>https://publisher.example/rice</link><description><![CDATA[<p>Market update.</p>]]></description><pubDate>Sun, 06 Sep 2026 08:00:00 GMT</pubDate><source url="https://publisher.example">Publisher</source><enclosure type="image/jpeg" url="https://publisher.example/rice.jpg" /></item></channel></rss>`;
const parsed = parseArticleFeed(fixture, "https://feed.example/rss");
assert.equal(parsed.length, 1);
assert.equal(parsed[0].title, "Rice prices ease");
assert.equal(parsed[0].summary, "Market update.");
assert.equal(parsed[0].url, "https://publisher.example/rice");
assert.equal(parsed[0].publisherName, "Publisher");
assert.match(parsed[0].contentHash, /^[a-f0-9]{64}$/);
assert.equal(parseArticleFeedDefinitions("invalid").length, 3);

async function main() {
  const { db } = await import("../src/lib/db");
  const country = await db.country.findFirst({ where: { active: true }, select: { id: true } });
  if (!country) throw new Error("No active country available for article audit");
  const feedUrl = `https://example.invalid/article-audit-${Date.now()}.xml`;
  const source = await db.articleSource.create({ data: { countryId: country.id, name: "Article audit fixture", feedUrl } });
  try {
    const created = await db.harvestedArticle.create({ data: { sourceId: source.id, ...parsed[0] } });
    const read = await db.harvestedArticle.findUnique({ where: { id: created.id }, select: { sourceId: true, url: true, contentHash: true } });
    assert.deepEqual(read, { sourceId: source.id, url: parsed[0].url, contentHash: parsed[0].contentHash });
  } finally {
    await db.articleSource.delete({ where: { id: source.id } });
  }
  const residue = await db.articleSource.findUnique({ where: { id: source.id }, select: { id: true } });
  assert.equal(residue, null);
  await db.$disconnect();
  console.log("article parser and PostgreSQL persistence checks passed");
}

void main();
