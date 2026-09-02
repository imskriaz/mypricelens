import { redirect } from "next/navigation";

// The old /:country/price-changes route now lives as the "Price changes" tab
// of /:country/trends — redirect with all query params preserved.
export default async function PriceChangesRedirect({
  params,
  searchParams,
}: {
  params: Promise<{ country: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { country } = await params;
  const sp = await searchParams;
  const qs = new URLSearchParams();
  qs.set("tab", "changes");
  for (const [k, v] of Object.entries(sp)) {
    const val = Array.isArray(v) ? v[0] : v;
    if (val) qs.set(k, val);
  }
  redirect(`/${country}/trends?${qs.toString()}`);
}
