import { getCountries, getDefaultCountry, getMegaMenuData } from "@/lib/market";
import { getCurrentUser } from "@/lib/auth";
import { getSiteConfig } from "@/lib/config";
import { getLang } from "@/lib/i18n-server";
import { Header } from "@/components/site/header";
import { Footer } from "@/components/site/footer";
import { ModalHost } from "@/components/site/modal-host";

export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  const country = await getDefaultCountry();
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
        countries={countries.map((item) => ({ slug: item.slug, name: item.name, code: item.code, flag: item.flag, currencySymbol: item.currencySymbol }))}
        activeCountry={{ slug: country.slug, name: country.name, code: country.code, flag: country.flag, currencySymbol: country.currencySymbol }}
        user={user ? { name: user.name, role: user.role, roles: user.roles } : null}
        siteName={String(config["site.name"] ?? "PriceLens")}
        maintenance={Boolean(config["site.maintenance"])}
        mega={mega}
        lang={lang}
      />
      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-3 pb-12 pt-4 sm:px-4">
        {children}
      </main>
      <Footer
        countries={countries.map((item) => ({ slug: item.slug, name: item.name, flag: item.flag }))}
        siteName={String(config["site.name"] ?? "PriceLens")}
        activeCountry={country.slug}
        lang={lang}
      />
      <ModalHost
        countries={countries.map((item) => ({ slug: item.slug, name: item.name, flag: item.flag }))}
        defaultCountry={country.slug}
        signedIn={Boolean(user)}
        userEmail={user?.email ?? null}
      />
    </div>
  );
}
