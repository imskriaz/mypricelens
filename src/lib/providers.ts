// Provider directory — non-shop providers (manufacturers, transport/logistics,
// wholesalers, farms) shown under /:country/community/{type}. Shops stay in the Shop
// model (price sources) and appear under the same page's Shops tab.
import { db } from "./db";
import { sendEmail } from "./email";
export { PROVIDER_TYPES, isValidProviderType, providerTypeLabel, providerTypeMeta, resolveProviderType } from "./provider-meta";
export type { ProviderType } from "./provider-meta";

export type ProviderRow = {
  id: string;
  slug: string;
  type: string;
  name: string;
  website: string;
  description: string | null;
  location: string | null;
  contactEmail: string | null;
  emoji: string;
  status: string;
  verified: boolean;
  claimedBy: string | null;
  claimStatus: string | null;
  createdAt: string;
};

export const PROVIDER_TABS = [
  { value: "shops", label: "Shops", emoji: "🛒", type: "SHOP" },
  { value: "manufacturers", label: "Manufacturers", emoji: "🏭", type: "MANUFACTURER" },
  { value: "distributors", label: "Distributors", emoji: "🏬", type: "DISTRIBUTOR" },
  { value: "wholesale", label: "Wholesale & farms", emoji: "📦", type: "WHOLESALE" },
  { value: "cold-storage", label: "Cold storage", emoji: "❄️", type: "COLD_STORAGE" },
  { value: "transport", label: "Transport", emoji: "🚚", type: "TRANSPORT" },
] as const;

export type ProviderTabValue = (typeof PROVIDER_TABS)[number]["value"];

export function isValidProviderTab(v: string | undefined): v is ProviderTabValue {
  return !!v && PROVIDER_TABS.some((t) => t.value === v);
}
export async function getProvidersByType(countryId: string, types: string[]): Promise<ProviderRow[]> {
  const rows = await db.provider.findMany({
    where: { countryId, type: { in: types }, status: "ACTIVE" },
    orderBy: [{ verifiedAt: { sort: "desc", nulls: "last" } }, { name: "asc" }],
    include: { claimedBy: { select: { name: true } } },
  });
  return rows.map((p) => ({
    id: p.id,
    slug: p.slug,
    type: p.type,
    name: p.name,
    website: p.website,
    description: p.description,
    location: p.location,
    contactEmail: p.contactEmail,
    emoji: p.emoji,
    status: p.status,
    verified: p.verifiedAt != null,
    claimedBy: p.claimedBy?.name ?? null,
    claimStatus: p.claimStatus,
    createdAt: p.createdAt.toISOString(),
  }));
}

export async function submitProviderClaim(
  user: { id: string; name: string; email: string },
  providerId: string,
  note?: string,
): Promise<{ ok: true; ticketId: string } | { ok: false; error: string; status: number }> {
  const provider = await db.provider.findUnique({ where: { id: providerId }, include: { country: true } });
  if (!provider) return { ok: false, error: "Provider not found", status: 404 };
  if (provider.status !== "ACTIVE") return { ok: false, error: "This listing is not active", status: 400 };
  if (provider.claimStatus === "APPROVED") return { ok: false, error: "This listing is already claimed", status: 409 };
  if (provider.claimStatus === "PENDING") {
    return { ok: false, error: provider.claimedById === user.id ? "Your claim is already under review" : "Another claim is already under review", status: 409 };
  }

  const message = note?.trim().slice(0, 500) || null;
  const result = await db.$transaction(async (tx) => {
    const claimed = await tx.provider.updateMany({
      where: { id: provider.id, claimStatus: provider.claimStatus },
      data: { claimedById: user.id, claimStatus: "PENDING", claimedAt: new Date() },
    });
    if (!claimed.count) return null;
    return tx.supportTicket.create({
      data: {
        userId: user.id, email: user.email, name: user.name,
        subject: `Provider claim — ${provider.name}`, category: "PARTNERSHIP",
        priority: "NORMAL", status: "OPEN", page: `/${provider.country.slug}/community/shops`, source: "SUPPORT",
        messages: { create: { sender: "USER", senderName: user.name, body: `I'd like to claim the "${provider.name}" listing (${provider.type.toLowerCase()} — ${provider.location ?? "location n/a"}).${message ? `\n\n${message}` : ""}\n\nClaim submitted from the Providers directory. Contact email on file: ${user.email}.` } },
      },
    });
  });
  if (!result) return { ok: false, error: "Another claim was submitted first", status: 409 };
  await sendEmail({ to: user.email, subject: `Claim received — ${provider.name}`, body: `Hi ${user.name},\n\nWe received your claim for the "${provider.name}" listing. Our team checks the contact email against the provider's public records, then approves it in the directory. You'll get an email here when it's decided.\n\n— MyPriceLens`, kind: "CLAIM", relatedId: provider.id });
  return { ok: true, ticketId: result.id };
}

export async function reviewProviderClaim(providerId: string, action: "verify" | "approveClaim" | "rejectClaim") {
  const provider = await db.provider.findUnique({ where: { id: providerId }, include: { claimedBy: true } });
  if (!provider) return { ok: false as const, error: "Provider not found", status: 404 };
  if (action === "verify") {
    await db.provider.update({ where: { id: providerId }, data: { verifiedAt: new Date() } });
    return { ok: true as const, verified: true };
  }
  if (action === "approveClaim") {
    if (!provider.claimedById || provider.claimStatus !== "PENDING") return { ok: false as const, error: "No pending claim on this listing", status: 400 };
    await db.provider.update({ where: { id: providerId }, data: { claimStatus: "APPROVED", verifiedAt: provider.verifiedAt ?? new Date() } });
    if (provider.claimedBy) await sendEmail({ to: provider.claimedBy.email, subject: `Claim approved — ${provider.name}`, body: `Hi ${provider.claimedBy.name},\n\nYour claim for "${provider.name}" is approved — the directory now shows it as claimed by you.\n\n— MyPriceLens`, kind: "CLAIM", relatedId: provider.id });
    return { ok: true as const, claimStatus: "APPROVED" };
  }
  await db.provider.update({ where: { id: providerId }, data: { claimStatus: "REJECTED", claimedById: null, claimedAt: null } });
  return { ok: true as const, claimStatus: "REJECTED" };
}
