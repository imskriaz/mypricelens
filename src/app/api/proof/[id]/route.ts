import { db } from "@/lib/db";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const proof = await db.priceChangeLog.findFirst({
    where: {
      id,
      OR: [{ screenshot: { not: null } }, { screenshotPath: { not: null } }, { driveWebViewLink: { not: null } }],
      listing: { status: "ACTIVE", product: { status: "ACTIVE" }, shop: { status: "ACTIVE" } },
    },
    select: { screenshot: true, screenshotPath: true, screenshotMimeType: true, screenshotSha256: true, driveWebViewLink: true, screenshotWorker: { select: { dashboardUrl: true } } },
  });
  if (!proof) return Response.json({ error: "Proof not found" }, { status: 404 });
  if (proof.driveWebViewLink) {
    try {
      const destination = new URL(proof.driveWebViewLink);
      if (["drive.google.com", "docs.google.com"].includes(destination.hostname.toLowerCase())) return Response.redirect(destination, 307);
    } catch { /* fall through to another proof location */ }
  }
  if (!proof.screenshot && proof.screenshotPath && proof.screenshotWorker?.dashboardUrl) {
    const destination = new URL(`/proof/${encodeURIComponent(id)}`, proof.screenshotWorker.dashboardUrl);
    return Response.redirect(destination, 307);
  }
  if (!proof.screenshot) return Response.json({ error: "Local proof is available only on its importer dashboard" }, { status: 503 });
  return new Response(new Uint8Array(proof.screenshot), {
    headers: {
      "content-type": proof.screenshotMimeType ?? "image/jpeg",
      "cache-control": "public, max-age=31536000, immutable",
      "content-disposition": `inline; filename="price-proof-${id}.jpg"`,
      ...(proof.screenshotSha256 ? { etag: `"${proof.screenshotSha256}"` } : {}),
    },
  });
}
