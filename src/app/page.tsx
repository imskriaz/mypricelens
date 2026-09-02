import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getCountries } from "@/lib/market";

// `/` resolves the visitor's preferred (or default) country slug, e.g. /bd
export default async function RootPage() {
  const countries = await getCountries(true);
  const jar = await cookies();
  const pref = jar.get("pl_country")?.value;
  const target = countries.find((c) => c.slug === pref) ?? countries.find((c) => c.isDefault) ?? countries[0];
  redirect(target ? `/${target.slug}` : "/bd");
}
