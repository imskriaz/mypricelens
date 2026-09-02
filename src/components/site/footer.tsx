import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { FooterModalLink } from "./footer-modal-link";
import { makeT, type Lang } from "@/lib/i18n";
import { BrandMark } from "./brand-mark";

// Footer — in-site CTAs stay on the page: the submit-provider / support /
// feedback links open MODALS (ModalHost lives in the country layout) instead
// of navigating to standalone pages.
export function Footer({
  countries,
  siteName,
  activeCountry,
  lang = "en",
}: {
  countries: { slug: string; name: string; flag: string }[];
  siteName: string;
  activeCountry?: string;
  lang?: Lang;
}) {
  const c = activeCountry ?? countries[0]?.slug ?? "bd";
  const t = makeT(lang);
  return (
    <footer className="mt-auto border-t bg-muted/30">
      <div className="mx-auto max-w-6xl px-4 py-8">
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <div className="flex items-center gap-2 font-bold">
              <BrandMark className="size-7 shrink-0" />
              {siteName}
            </div>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              Market intelligence and marketplace — provider snapshots and community
              reports stay separate, so every price has a clear source.
            </p>
          </div>
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Countries</p>
            <ul className="space-y-1 text-sm">
              {countries.map((ct) => (
                <li key={ct.slug}>
                  <Link href={`/${ct.slug}`} className="hover:text-primary">
                    {ct.flag} {ct.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Explore</p>
            <ul className="space-y-1 text-sm">
              <li><Link href={`/${c}/products`} className="hover:text-primary">Products</Link></li>
              <li><Link href={`/${c}/trends?tab=changes`} className="hover:text-primary">Price changes</Link></li>
              <li><Link href={`/${c}/trends`} className="hover:text-primary">Market trends</Link></li>
              <li><Link href={`/${c}/market`} className="hover:text-primary">Market — supply &amp; services</Link></li>
              <li><Link href={`/${c}/providers`} className="hover:text-primary">Providers</Link></li>
              <li><Link href={`/${c}/community`} className="hover:text-primary">Community</Link></li>
              <li><Link href="/tools" className="hover:text-primary">Smart tools</Link></li>
            </ul>
          </div>
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Community &amp; support</p>
            <ul className="space-y-1 text-sm">
              <li><FooterModalLink kind="submit-source" label="Submit a provider" /></li>
              <li><FooterModalLink kind="feedback" label="Feedback &amp; ideas" /></li>
              <li><FooterModalLink kind="support" label="Contact support" /></li>
              <li><Link href="/support" className="hover:text-primary">My tickets</Link></li>
              <li><Link href="/login" className="hover:text-primary">Sign in / create account</Link></li>
              <li><Link href="/admin" className="flex items-center gap-1 hover:text-primary"><ShieldCheck className="size-3.5" /> Admin console</Link></li>
            </ul>
          </div>
        </div>
        <div className="mt-6 border-t pt-4 text-[11px] leading-relaxed text-muted-foreground">
          {t("footer.dataPolicy")}{" "}
          Prices are informational — confirm on the shop page before buying.
          Product images hotlink the shops&apos; own CDNs (never stored here). Data is stored in PostgreSQL.
        </div>
      </div>
    </footer>
  );
}
