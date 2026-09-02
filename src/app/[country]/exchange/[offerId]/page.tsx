import { redirect } from "next/navigation";

// Offer detail pages moved under /:country/market/:offerId
export default async function OfferRedirect({
  params,
}: {
  params: Promise<{ country: string; offerId: string }>;
}) {
  const { country, offerId } = await params;
  redirect(`/${country}/market/${offerId}`);
}
