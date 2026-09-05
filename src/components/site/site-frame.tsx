import { cookies } from "next/headers";
import { Suspense } from "react";
import { getCountries, getCountry, getDefaultCountry, getMegaMenuData, type CountryRow } from "@/lib/market";
import { getCurrentUser } from "@/lib/auth";
import { getSiteConfig } from "@/lib/config";
import { getLang } from "@/lib/i18n-server";
import { listActivityActors } from "@/lib/activity-social";
import { Header } from "./header";
import { Footer } from "./footer";
import { ModalHost } from "./modal-host";

/** One website shell and content grid for public, account and admin routes. */
export async function SiteFrame({ children, country: selectedCountry, publicOnly = false }: {
  children: React.ReactNode;
  country?: CountryRow;
  /** Offline shell is cached and must never contain account information. */
  publicOnly?: boolean;
}) {
  const savedCountry = !selectedCountry && !publicOnly ? (await cookies()).get("pl_country")?.value : undefined;
  const country = selectedCountry ?? (savedCountry ? await getCountry(savedCountry) : null) ?? await getDefaultCountry();
  const [countries, user, config, mega, lang] = await Promise.all([
    getCountries(true), publicOnly ? Promise.resolve(null) : getCurrentUser(), getSiteConfig(),
    getMegaMenuData(country).catch(() => null), getLang(),
  ]);
  const actors = user ? await listActivityActors(user.id, country.id, country.slug) : [];
  const countryItems = countries.map((c) => ({ slug: c.slug, name: c.name, flag: c.flag }));
  return <div className="flex min-h-screen flex-col">
    <Header countries={countries.map((c) => ({ slug: c.slug, name: c.name, code: c.code, flag: c.flag, currencySymbol: c.currencySymbol }))}
      activeCountry={{ slug: country.slug, name: country.name, code: country.code, flag: country.flag, currencySymbol: country.currencySymbol }}
      user={user ? { name: user.name, role: user.role, roles: user.roles } : null} activityActors={actors}
      siteName={String(config["site.name"] ?? "MyPriceLens")} maintenance={Boolean(config["site.maintenance"])} mega={mega} lang={lang} />
    <main id="main-content" tabIndex={-1} data-site-container className="mx-auto w-full max-w-6xl flex-1 px-3 pb-12 pt-4 sm:px-4">
      <div data-site-content className="min-w-0 w-full">{children}</div>
    </main>
    <Footer countries={countryItems} siteName={String(config["site.name"] ?? "MyPriceLens")} activeCountry={country.slug} lang={lang} />
    <Suspense fallback={null}>
      <ModalHost countries={countryItems} defaultCountry={country.slug} signedIn={!!user} userEmail={user?.email ?? null} activityActors={actors} />
    </Suspense>
  </div>;
}
