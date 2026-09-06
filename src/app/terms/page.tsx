import type { Metadata } from "next";
import { SiteFrame } from "@/components/site/site-frame";
import { FooterModalLink } from "@/components/site/footer-modal-link";

export const metadata: Metadata = {
  title: "Terms",
  description: "Guidelines for comparing prices, sharing reports, and using the MyPriceLens community.",
};

export default function TermsPage() {
  return <SiteFrame>
    <article className="max-w-3xl space-y-6 text-sm leading-relaxed">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">Terms</h1>
        <p className="mt-2 text-muted-foreground">Guidelines for using MyPriceLens.</p>
      </header>
      <section className="space-y-2">
        <h2 className="text-base font-semibold">Comparing prices</h2>
        <p>MyPriceLens helps you compare prices and discover products, services, and businesses. Prices and availability can change. Confirm the final price, delivery charges, and purchase terms with the seller before buying.</p>
        <p>Shop prices and community reports are shown separately. Community reports reflect what people share and may differ from a seller&apos;s current price. Any sample prices are examples for exploring the site.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-base font-semibold">Sharing with the community</h2>
        <p>Share accurate information, treat others respectfully, and post only content you have permission to share. Do not submit misleading prices, spam, private information about others, or harmful content.</p>
        <p>Contributions may be reviewed, corrected, or removed when they do not follow these guidelines.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-base font-semibold">Accounts and marketplace activity</h2>
        <p>Keep your account details up to date and protect your password and sign-in codes. When contacting a provider or arranging a purchase, agree on the details directly with the other party.</p>
        <p>Links to other websites take you to services with their own terms. Review those terms before sharing information or making a purchase.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-base font-semibold">Need help?</h2>
        <p>If you find an incorrect price, unsuitable content, or an account problem, <FooterModalLink kind="support" label="contact us" /> so we can review it.</p>
      </section>
    </article>
  </SiteFrame>;
}
