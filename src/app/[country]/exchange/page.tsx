import { redirect } from "next/navigation";
import type { Metadata } from "next";

// The exchange became the Market (supply offers + provider services).
// This URL now redirects, preserving any query params.
type Params = {
  params: Promise<{ country: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export const metadata: Metadata = { title: "Market" };

export default async function ExchangeRedirect({ params, searchParams }: Params) {
  const { country } = await params;
  const sp = await searchParams;
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) {
    const val = Array.isArray(v) ? v[0] : v;
    if (val != null) qs.set(k, val);
  }
  redirect(`/${country}/market${qs.toString() ? "?" + qs.toString() : ""}`);
}
