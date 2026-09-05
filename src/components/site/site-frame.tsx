import { getCountries, getDefaultCountry, getMegaMenuData } from "@/lib/market";
import { getCurrentUser } from "@/lib/auth";
import { getSiteConfig } from "@/lib/config";
import { getLang } from "@/lib/i18n-server";
import { listActivityActors } from "@/lib/activity-social";
import { Header } from "./header";
import { Footer } from "./footer";
import { ModalHost } from "./modal-host";

/** Shared frame for routes outside the country/account layouts. */
export async function SiteFrame({ children }: { children: React.ReactNode }) {
  const country = await getDefaultCountry();
  const [countries, user, config, mega, lang] = await Promise.all([
    getCountries(true), getCurrentUser(), getSiteConfig(),
    getMegaMenuData(country).catch(() => null), getLang(),
  ]);
  const actors = user ? await listActivityActors(user.id, country.id, country.slug) : [];
  const countryItems = countries.map((c) => ({ slug: c.slug, name: c.name, flag: c.flag }));
  return <div className="flex min-h-screen flex-col">
    <Header countries={countries.map((c) => ({ slug: c.slug, name: c.name, code: c.code, flag: c.flag, currencySymbol: c.currencySymbol }))}
      activeCountry={{ slug: country.slug, name: country.name, code: country.code, flag: country.flag, currencySymbol: country.currencySymbol }}
      user={user ? { name: user.name, role: user.role, roles: user.roles } : null} activityActors={actors}
      siteName={String(config["site.name"] ?? "PriceLens")} maintenance={Boolean(config["site.maintenance"])} mega={mega} lang={lang} />
    <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-3 pb-12 pt-4 sm:px-4">{children}</main>
    <Footer countries={countryItems} siteName={String(config["site.name"] ?? "PriceLens")} activeCountry={country.slug} lang={lang} />
    <ModalHost countries={countryItems} defaultCountry={country.slug} signedIn={!!user} userEmail={user?.email ?? null} activityActors={actors} />
  </div>;
}
