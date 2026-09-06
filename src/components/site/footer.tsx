import Link from "next/link";
import { FooterModalLink } from "./footer-modal-link";
import { type Lang } from "@/lib/i18n";
import { BrandMark } from "./brand-mark";
import { CountryFlag } from "./country-flag";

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
  const bn = lang === "bn";
  return (
    <footer className="mt-auto border-t bg-muted/30">
      <div data-site-container className="mx-auto w-full max-w-6xl px-3 py-8 sm:px-4">
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <div className="flex items-center gap-2 font-bold">
              <BrandMark className="size-7 shrink-0" />
              {siteName}
            </div>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              Compare prices, discover local businesses, and share what you find.
            </p>
          </div>
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Countries</p>
            <ul className="space-y-1 text-sm">
              {countries.map((ct) => (
                <li key={ct.slug}>
                  <Link href={`/${ct.slug}`} className="hover:text-primary">
                    <CountryFlag flag={ct.flag} slug={ct.slug} /> {ct.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Explore</p>
            <ul className="space-y-1 text-sm">
              <li><Link href={`/${c}/trends/overview`} className="hover:text-primary">Trends</Link></li>
              <li><Link href={`/${c}/marketplace/products`} className="hover:text-primary">Marketplace</Link></li>
              <li><Link href={`/${c}/community`} className="hover:text-primary">Community</Link></li>
              <li><Link href={`/${c}/activity`} className="hover:text-primary">Activity</Link></li>
            </ul>
          </div>
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Community &amp; support</p>
            <ul className="space-y-1 text-sm">
              <li><FooterModalLink kind="submit-source" label="Submit a provider" /></li>
              <li><FooterModalLink kind="feedback" label="Feedback &amp; ideas" /></li>
              <li><FooterModalLink kind="support" label="Contact support" /></li>
              <li><Link href="/support" className="hover:text-primary">My tickets</Link></li>
            </ul>
          </div>
        </div>
        <div className="mt-6 flex flex-col gap-3 border-t pt-4 text-xs leading-relaxed text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} {siteName}. {bn ? "সর্বস্বত্ব সংরক্ষিত।" : "All rights reserved."}</p>
          <nav aria-label={bn ? "তথ্য ও যোগাযোগ" : "Information and contact"} className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <Link href="/privacy" className="hover:text-primary hover:underline">{bn ? "গোপনীয়তা" : "Privacy"}</Link>
            <Link href="/terms" className="hover:text-primary hover:underline">{bn ? "ব্যবহারের শর্ত" : "Terms"}</Link>
            <Link href="/donate" className="hover:text-primary hover:underline">{bn ? "সহায়তা করুন" : "Donate"}</Link>
            <FooterModalLink kind="support" label={bn ? "যোগাযোগ" : "Contact"} />
          </nav>
        </div>
      </div>
    </footer>
  );
}
