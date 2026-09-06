import type { Metadata } from "next";
import { SiteFrame } from "@/components/site/site-frame";
import { FooterModalLink } from "@/components/site/footer-modal-link";

export const metadata: Metadata = {
  title: "Donate",
  description: "Learn how to support MyPriceLens.",
};

export default function DonatePage() {
  return <SiteFrame>
    <article className="max-w-2xl space-y-5 text-sm leading-relaxed">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">Support MyPriceLens</h1>
        <p className="mt-2 text-muted-foreground">Your support helps us keep price comparisons and community listings available.</p>
      </header>
      <section className="rounded-2xl border p-5">
        <h2 className="text-base font-semibold">Want to help?</h2>
        <p className="mt-2 text-muted-foreground">We are preparing donation options for this project. If you would like to support the work or discuss a partnership, <FooterModalLink kind="support" label="contact us" />.</p>
      </section>
    </article>
  </SiteFrame>;
}
