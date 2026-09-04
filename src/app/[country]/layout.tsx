import { notFound } from "next/navigation";
import { getCountries, getCountry, getMegaMenuData } from "@/lib/market";
import { getCurrentUser } from "@/lib/auth";
import { getSiteConfig } from "@/lib/config";
import { getLang } from "@/lib/i18n-server";
import { Header } from "@/components/site/header";
import { Footer } from "@/components/site/footer";
import { ModalHost } from "@/components/site/modal-host";

export default async function CountryLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ country: string }>;
}) {
  const { country: slug } = await params;
  const country = await getCountry(slug);
  if (!country) notFound();

  const [countries, user, config, mega, lang] = await Promise.all([
    getCountries(true),
    getCurrentUser(),
    getSiteConfig(),
    getMegaMenuData(country).catch(() => null),
    getLang(),
  ]);

  return (
    <div className="flex min-h-screen flex-col">
      <Header
        countries={countries.map((c) => ({ slug: c.slug, name: c.name, code: c.code, flag: c.flag, currencySymbol: c.currencySymbol }))}
        activeCountry={{ slug: country.slug, name: country.name, code: country.code, flag: country.flag, currencySymbol: country.currencySymbol }}
        user={user ? { name: user.name, role: user.role, roles: user.roles } : null}
        siteName={String(config["site.name"] ?? "PriceLens")}
        maintenance={Boolean(config["site.maintenance"])}
        mega={mega}
        lang={lang}
      />
      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-3 pb-12 pt-4 sm:px-4">{children}</main>
      <Footer countries={countries.map((c) => ({ slug: c.slug, name: c.name, flag: c.flag }))} siteName={String(config["site.name"] ?? "PriceLens")} activeCountry={country.slug} lang={lang} />
      <ModalHost
        countries={countries.map((c) => ({ slug: c.slug, name: c.name, flag: c.flag }))}
        defaultCountry={country.slug}
        signedIn={!!user}
        userEmail={user?.email ?? null}
      />
    </div>
  );
}
