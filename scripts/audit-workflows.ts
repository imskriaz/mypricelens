import { config as loadEnv } from "dotenv";
import { createServer } from "node:http";

loadEnv({ path: ".env.local", quiet: true });

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

async function main() {
  const { db } = await import("../src/lib/db");
  const { submitProviderClaim, reviewProviderClaim } = await import("../src/lib/providers");
  const { claimShop, reviewShopClaim } = await import("../src/lib/dash");
  const {
    createService, requestService, replyToServiceRequest, setServiceRequestStatus,
    listServiceRequestsForOwner, listServiceRequestsForRequester,
  } = await import("../src/lib/services");
  const { createOffer, placeBid, acceptBid, updateExchangeOrder } = await import("../src/lib/exchange");
  const { sendEmail } = await import("../src/lib/email");
  const { setConfigValue } = await import("../src/lib/config");
  const priorTransport = await db.siteConfig.findUnique({ where: { key: "email.transport" } });

  const tag = `audit-${Date.now().toString(36)}`;
  const emails = [`${tag}-owner@example.invalid`, `${tag}-buyer@example.invalid`, `${tag}-other@example.invalid`];
  let providerId: string | null = null;
  let shopId: string | null = null;
  let ticketId: string | null = null;
  let offerId: string | null = null;
  let emailStub: ReturnType<typeof createServer> | null = null;
  const userIds: string[] = [];
  const priorEmailKey = process.env.EMAIL_API_KEY;
  const priorEmailFrom = process.env.EMAIL_FROM;
  const priorEmailUrl = process.env.EMAIL_API_URL;
  process.env.EMAIL_API_KEY = "";
  process.env.EMAIL_FROM = "";

  try {
    // Keep this audit's queue/API-delivery assertions independent of an
    // administrator's SMTP setup, and restore the exact row on cleanup.
    await setConfigValue("email.transport", "http");
    const country = await db.country.findFirst({ where: { active: true }, orderBy: { sortOrder: "asc" } });
    assert(country, "No active country available for workflow audit");
    const [owner, buyer, other] = await Promise.all([
      db.user.create({ data: { email: emails[0], name: "Workflow Owner", role: "SHOP_OWNER", roles: '["USER","SHOP_OWNER","PRODUCER"]' } }),
      db.user.create({ data: { email: emails[1], name: "Workflow Buyer", role: "USER", roles: '["USER"]' } }),
      db.user.create({ data: { email: emails[2], name: "Workflow Other", role: "USER", roles: '["USER"]' } }),
    ]);
    userIds.push(owner.id, buyer.id, other.id);

    const provider = await db.provider.create({
      data: { countryId: country.id, type: "TRANSPORT", slug: tag, name: `Workflow ${tag}`, website: "https://example.com", status: "ACTIVE" },
    });
    providerId = provider.id;

    const shop = await db.shop.create({
      data: {
        countryId: country.id,
        key: `${tag}-shop`,
        slug: `${tag}-shop`,
        name: `Workflow shop ${tag}`,
        website: "https://example.com/shop",
        color: "#2563eb",
        status: "ACTIVE",
        syncEnabled: false,
      },
    });
    shopId = shop.id;

    const claim = await submitProviderClaim(owner, provider.id, "Temporary workflow verification");
    assert(claim.ok, "Provider claim submission failed");
    ticketId = claim.ticketId;
    const competingClaim = await submitProviderClaim(other, provider.id, "Must not replace first claimant");
    assert(!competingClaim.ok && competingClaim.status === 409, "Competing provider claim was not rejected");
    const approved = await reviewProviderClaim(provider.id, "approveClaim");
    assert(approved.ok, "Provider claim approval failed");
    const claimedProvider = await db.provider.findUnique({ where: { id: provider.id } });
    assert(claimedProvider?.claimStatus === "APPROVED" && claimedProvider.claimedById === owner.id && claimedProvider.verifiedAt, "Approved provider state is incomplete");

    assert((await claimShop(buyer.id, shop.id)).ok, "Shop claim submission failed");
    const competingShopClaim = await claimShop(other.id, shop.id);
    assert(!competingShopClaim.ok && competingShopClaim.status === 409, "Competing shop claim was not rejected");
    assert((await reviewShopClaim(shop.id, "approveClaim")).ok, "Shop claim approval failed");
    const claimedShop = await db.shop.findUnique({ where: { id: shop.id } });
    assert(claimedShop?.ownerId === buyer.id, "Approved shop ownership was not assigned");
    assert(!(await claimShop(buyer.id, shop.id)).ok, "Existing shop owner could submit another claim");

    const service = await createService({ ownerKind: "PROVIDER", ownerId: provider.id, ownerIdUser: owner.id, title: "Workflow transport", description: "Temporary service used by the automated audit" });
    assert(service.ok, "Service creation failed");
    const requested = await requestService({ serviceId: service.id, userId: buyer.id, name: buyer.name, email: buyer.email, message: "Please quote a temporary workflow delivery", quantity: "2 trips" });
    assert(requested.ok, "Service request creation failed");
    assert((await listServiceRequestsForOwner(owner.id)).some((row) => row.id === requested.id), "Owner inbox does not contain service request");
    assert((await listServiceRequestsForRequester(buyer.id)).some((row) => row.id === requested.id), "Requester account does not contain service request");
    assert((await replyToServiceRequest(owner.id, requested.id, "Owner workflow reply")).ok, "Owner could not reply to service request");
    assert((await replyToServiceRequest(buyer.id, requested.id, "Buyer workflow reply")).ok, "Requester could not reply to service request");
    assert(!(await replyToServiceRequest(other.id, requested.id, "Unauthorized workflow reply")).ok, "Unrelated user replied to service request");
    assert((await setServiceRequestStatus(owner.id, requested.id, "ACCEPTED")).ok, "Owner could not accept service request");
    assert((await setServiceRequestStatus(owner.id, requested.id, "CLOSED")).ok, "Owner could not close service request");
    assert(!(await replyToServiceRequest(buyer.id, requested.id, "Reply after close")).ok, "Closed service request accepted a reply");

    const offer = await createOffer({ userId: other.id, countrySlug: country.slug, title: "Workflow produce lot", unit: "kg", quantity: 20, askingPrice: 100 });
    assert(offer.ok, "Exchange offer creation failed");
    offerId = offer.id;
    const producer = await db.user.findUnique({ where: { id: other.id } });
    assert(producer?.role === "PRODUCER" && JSON.parse(producer.roles).includes("PRODUCER"), "Offer creator did not receive the producer role");
    const bid = await placeBid({ userId: buyer.id, offerId: offer.id, price: 95, quantity: 10, message: "Workflow bid" });
    assert(bid.ok, "Exchange bid creation failed");
    const unauthorizedAccept = await acceptBid({ userId: owner.id, bidId: bid.bidId });
    assert(!unauthorizedAccept.ok && unauthorizedAccept.status === 403, "Non-producer accepted an exchange bid");
    assert((await acceptBid({ userId: other.id, bidId: bid.bidId })).ok, "Producer could not accept exchange bid");
    const duplicateAccept = await acceptBid({ userId: other.id, bidId: bid.bidId });
    assert(!duplicateAccept.ok && duplicateAccept.status === 409, "Exchange bid was accepted twice");
    const order = await db.exchangeOrder.findUnique({ where: { offerId: offer.id } });
    assert(order, "Accepted bid did not create an exchange order");
    const invalidJump = await updateExchangeOrder(other.id, order.id, "READY");
    assert(!invalidJump.ok && invalidJump.status === 409, "Exchange order skipped a fulfillment stage");
    assert((await updateExchangeOrder(other.id, order.id, "IN_PROGRESS")).ok, "Order could not enter coordination");
    assert((await updateExchangeOrder(buyer.id, order.id, "READY")).ok, "Buyer could not mark order ready");
    assert((await updateExchangeOrder(other.id, order.id, "COMPLETED")).ok, "Order could not complete");
    assert(!(await updateExchangeOrder(other.id, order.id, "IN_PROGRESS")).ok, "Completed order was reopened");

    const [messages, notifications, providerClaimEmails, shopClaimEmails] = await Promise.all([
      db.serviceRequestMessage.count({ where: { requestId: requested.id } }),
      db.notification.count({ where: { userId: { in: [owner.id, buyer.id] } } }),
      db.emailLog.count({ where: { relatedId: provider.id, kind: "CLAIM", status: "QUEUED" } }),
      db.emailLog.count({ where: { relatedId: shop.id, kind: "CLAIM", status: "QUEUED" } }),
    ]);
    assert(messages === 2, `Expected 2 service messages, found ${messages}`);
    assert(notifications >= 5, `Expected workflow notifications, found ${notifications}`);
    assert(providerClaimEmails === 2, `Expected 2 queued provider claim emails, found ${providerClaimEmails}`);
    assert(shopClaimEmails === 2, `Expected 2 queued shop claim emails, found ${shopClaimEmails}`);

    emailStub = createServer((request, response) => {
      request.resume(); response.writeHead(200, { "content-type": "application/json" }); response.end('{"id":"audit-delivery"}');
    });
    await new Promise<void>((resolve) => emailStub!.listen(0, "127.0.0.1", resolve));
    const address = emailStub.address();
    assert(address && typeof address === "object", "Could not start email provider stub");
    process.env.EMAIL_API_KEY = "audit-key";
    process.env.EMAIL_FROM = "audit@pricelens.invalid";
    process.env.EMAIL_API_URL = `http://127.0.0.1:${address.port}`;
    const sent = await sendEmail({ to: buyer.email, subject: "Workflow delivery success", body: "Temporary delivery verification" });
    await new Promise<void>((resolve, reject) => emailStub!.close((error) => error ? reject(error) : resolve()));
    emailStub = null;
    assert(sent.status === "SENT", `Expected SENT email, got ${sent.status}`);
    process.env.EMAIL_API_URL = "http://127.0.0.1:1";
    const failed = await sendEmail({ to: other.email, subject: "Workflow delivery failure", body: "Temporary failure verification" });
    assert(failed.status === "FAILED", `Expected FAILED email, got ${failed.status}`);

    console.log("Workflow audit passed: provider/shop claims, two-way service messaging, exchange state machine, notifications, roles, and queued/sent/failed email delivery.");
  } finally {
    if (priorTransport) await db.siteConfig.upsert({ where: { key: priorTransport.key }, update: priorTransport, create: priorTransport });
    else await db.siteConfig.deleteMany({ where: { key: "email.transport" } });
    if (emailStub?.listening) await new Promise<void>((resolve) => emailStub!.close(() => resolve()));
    if (offerId) await db.producerOffer.deleteMany({ where: { id: offerId } });
    if (shopId) await db.shop.deleteMany({ where: { id: shopId } });
    if (providerId) await db.provider.deleteMany({ where: { id: providerId } });
    if (ticketId) await db.supportTicket.deleteMany({ where: { id: ticketId } });
    await db.emailLog.deleteMany({ where: { OR: [{ toEmail: { in: emails } }, ...(providerId ? [{ relatedId: providerId }] : []), ...(shopId ? [{ relatedId: shopId }] : [])] } });
    if (userIds.length) await db.user.deleteMany({ where: { id: { in: userIds } } });
    assert(await db.user.count({ where: { email: { in: emails } } }) === 0, "Workflow audit user cleanup failed");
    assert(await db.emailLog.count({ where: { toEmail: { in: emails } } }) === 0, "Workflow audit email cleanup failed");
    if (offerId) assert(await db.producerOffer.count({ where: { id: offerId } }) === 0, "Workflow audit offer cleanup failed");
    if (providerId) assert(await db.provider.count({ where: { id: providerId } }) === 0, "Workflow audit provider cleanup failed");
    if (shopId) assert(await db.shop.count({ where: { id: shopId } }) === 0, "Workflow audit shop cleanup failed");
    if (ticketId) assert(await db.supportTicket.count({ where: { id: ticketId } }) === 0, "Workflow audit ticket cleanup failed");
    if (priorEmailKey === undefined) delete process.env.EMAIL_API_KEY; else process.env.EMAIL_API_KEY = priorEmailKey;
    if (priorEmailFrom === undefined) delete process.env.EMAIL_FROM; else process.env.EMAIL_FROM = priorEmailFrom;
    if (priorEmailUrl === undefined) delete process.env.EMAIL_API_URL; else process.env.EMAIL_API_URL = priorEmailUrl;
    await db.$disconnect();
  }
}

main().catch((error) => { console.error(error instanceof Error ? error.message : String(error)); process.exitCode = 1; });
