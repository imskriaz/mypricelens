import { cookies, headers } from "next/headers";
import { getCountries, getHomeData } from "@/lib/market";
import { SiteFrame } from "@/components/site/site-frame";
import { RootLanding } from "@/components/site/root-landing";

// `/` gives the browser a short, useful handoff before navigating to the
// visitor's preferred country. Geo headers are used when the edge provides one;
// the explicit country cookie remains the user's durable preference.
export default async function RootPage() {
  const countries = await getCountries(true);
  const jar = await cookies();
  const requestHeaders = await headers();
  const geoCode = (requestHeaders.get("x-vercel-ip-country") ?? requestHeaders.get("cf-ipcountry") ?? "").toLowerCase();
  const pref = jar.get("pl_country")?.value;
  const target = countries.find((c) => c.slug === pref)
    ?? countries.find((c) => c.code.toLowerCase() === geoCode)
    ?? countries.find((c) => c.isDefault)
    ?? countries[0];
  if (!target) return null;
  const data = await getHomeData(target);
  const priceIndex = data.marketIndex.length ? data.marketIndex[data.marketIndex.length - 1].v : null;
  return (
    <SiteFrame country={target}>
      <RootLanding
        country={{ slug: target.slug, name: target.name, flag: target.flag }}
        stats={data.stats}
        priceIndex={priceIndex}
      />
    </SiteFrame>
  );
}
