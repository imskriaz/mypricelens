import { db } from "./db";

type ChatResult =
  | { ok: true; conversations: Array<{
      id: string;
      offerId: string;
      buyer: { id: string; name: string };
      messages: Array<{ id: string; authorId: string; authorName: string; body: string; readAt: string | null; createdAt: string }>;
    }> }
  | { ok: false; error: string; status: number };

function serializeConversation(row: {
  id: string;
  offerId: string;
  buyer: { id: string; name: string };
  messages: Array<{ id: string; authorId: string; body: string; readAt: Date | null; createdAt: Date; author: { name: string } }>;
}) {
  return {
    id: row.id,
    offerId: row.offerId,
    buyer: row.buyer,
    messages: row.messages.map((message) => ({
      id: message.id,
      authorId: message.authorId,
      authorName: message.author.name,
      body: message.body,
      readAt: message.readAt?.toISOString() ?? null,
      createdAt: message.createdAt.toISOString(),
    })),
  };
}

async function canAccessConversation(userId: string, conversationId: string) {
  return db.offerConversation.findFirst({
    where: { id: conversationId },
    include: { offer: { select: { producerId: true } } },
  }).then((row) => row && (row.buyerId === userId || row.offer.producerId === userId) ? row : null);
}

export async function listOfferChat(userId: string, offerId: string, conversationId?: string): Promise<ChatResult> {
  const offer = await db.producerOffer.findUnique({ where: { id: offerId }, select: { id: true, producerId: true, status: true } });
  if (!offer) return { ok: false, error: "Offer not found", status: 404 };

  if (conversationId) {
    const access = await canAccessConversation(userId, conversationId);
    if (!access || access.offerId !== offer.id) return { ok: false, error: "You cannot view this conversation", status: 403 };
  }

  const rows = await db.offerConversation.findMany({
    where: { offerId: offer.id, ...(conversationId ? { id: conversationId } : offer.producerId === userId ? {} : { buyerId: userId }) },
    orderBy: { updatedAt: "desc" },
    take: 50,
    include: {
      buyer: { select: { id: true, name: true } },
      messages: { orderBy: { createdAt: "asc" }, take: 200, include: { author: { select: { name: true } } } },
    },
  });

  const unreadIds = rows.flatMap((row) => row.messages.filter((message) => message.authorId !== userId && !message.readAt).map((message) => message.id));
  if (unreadIds.length) await db.offerMessage.updateMany({ where: { id: { in: unreadIds } }, data: { readAt: new Date() } });
  return { ok: true, conversations: rows.map(serializeConversation) };
}

export async function sendOfferMessage(input: {
  userId: string;
  offerId: string;
  body: string;
  conversationId?: string;
  participantId?: string;
}) {
  const text = input.body.trim();
  if (text.length < 2) return { ok: false as const, error: "Message is too short", status: 400 };
  if (text.length > 2000) return { ok: false as const, error: "Message is too long", status: 400 };
  const offer = await db.producerOffer.findUnique({ where: { id: input.offerId }, select: { id: true, title: true, producerId: true, status: true, country: { select: { slug: true } } } });
  if (!offer) return { ok: false as const, error: "Offer not found", status: 404 };
  if (offer.status === "CLOSED") return { ok: false as const, error: "This offer is closed", status: 400 };

  let conversation = input.conversationId ? await canAccessConversation(input.userId, input.conversationId) : null;
  if (input.conversationId && (!conversation || conversation.offerId !== offer.id)) return { ok: false as const, error: "You cannot use this conversation", status: 403 };

  const buyerId = conversation?.buyerId ?? (input.userId === offer.producerId ? input.participantId : input.userId);
  if (!buyerId || buyerId === offer.producerId) return { ok: false as const, error: "Choose a buyer conversation", status: 400 };
  const buyer = await db.user.findUnique({ where: { id: buyerId }, select: { id: true, name: true, active: true } });
  if (!buyer?.active) return { ok: false as const, error: "Buyer account not found", status: 404 };

  if (!conversation) {
    conversation = await db.offerConversation.upsert({
      where: { offerId_buyerId: { offerId: offer.id, buyerId } },
      create: { offerId: offer.id, buyerId },
      update: {},
      include: { offer: { select: { producerId: true } } },
    });
  }
  // The conversation authorization above means only its buyer or producer can append.
  if (conversation.buyerId !== input.userId && offer.producerId !== input.userId) return { ok: false as const, error: "You cannot send in this conversation", status: 403 };
  const message = await db.offerMessage.create({ data: { conversationId: conversation.id, authorId: input.userId, body: text } });
  await db.offerConversation.update({ where: { id: conversation.id }, data: { updatedAt: new Date() } });
  const recipientId = input.userId === offer.producerId ? conversation.buyerId : offer.producerId;
  await db.notification.create({
    data: { userId: recipientId, type: "SYSTEM", title: `New message about "${offer.title}"`, body: text.slice(0, 180), link: `/${offer.country.slug}/marketplace/offers/${offer.id}` },
  }).catch(() => {});
  return { ok: true as const, conversationId: conversation.id, messageId: message.id };
}
