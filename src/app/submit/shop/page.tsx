import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDefaultCountry } from "@/lib/market";
import { resolveProviderType } from "@/lib/providers";

export const metadata: Metadata = {
  title: "Submit a shop or provider",
  description: "Open the MyPriceLens provider submission form.",
};

/** Stable external deep link; the submission itself always opens in the site modal. */
export default async function SubmitShopPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [params, jar, fallback] = await Promise.all([searchParams, cookies(), getDefaultCountry()]);
  const rawType = Array.isArray(params.type) ? params.type[0] : params.type;
  const type = resolveProviderType(rawType).toLowerCase();
  const country = jar.get("pl_country")?.value || fallback?.slug || "bd";
  redirect(`/${country}/community?modal=submit-source&type=${encodeURIComponent(type)}`);
}
