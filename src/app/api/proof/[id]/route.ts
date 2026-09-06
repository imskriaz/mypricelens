import { db } from "@/lib/db";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const proof = await db.priceChangeLog.findFirst({
    where: {
      id,
      screenshot: { not: null },
      listing: { status: "ACTIVE", product: { status: "ACTIVE" }, shop: { status: "ACTIVE" } },
    },
    select: { screenshot: true, screenshotMimeType: true, screenshotSha256: true },
  });
  if (!proof?.screenshot) return Response.json({ error: "Proof not found" }, { status: 404 });
  return new Response(new Uint8Array(proof.screenshot), {
    headers: {
      "content-type": proof.screenshotMimeType ?? "image/jpeg",
      "cache-control": "public, max-age=31536000, immutable",
      "content-disposition": `inline; filename="price-proof-${id}.jpg"`,
      ...(proof.screenshotSha256 ? { etag: `"${proof.screenshotSha256}"` } : {}),
    },
  });
}
