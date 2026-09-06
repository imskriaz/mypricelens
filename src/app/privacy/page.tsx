import type { Metadata } from "next";
import { SiteFrame } from "@/components/site/site-frame";
import { FooterModalLink } from "@/components/site/footer-modal-link";

export const metadata: Metadata = {
  title: "Privacy",
  description: "Learn how MyPriceLens uses your information and how to contact us about privacy.",
};

export default function PrivacyPage() {
  return <SiteFrame>
    <article className="max-w-3xl space-y-6 text-sm leading-relaxed">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">Privacy</h1>
        <p className="mt-2 text-muted-foreground">How your information is used when you visit MyPriceLens.</p>
      </header>
      <section className="space-y-2">
        <h2 className="text-base font-semibold">Information you share</h2>
        <p>When you create an account or contact us, we use the details you provide, such as your name, email address, phone number, and message, to help you use the site and receive replies.</p>
        <p>Price reports, reviews, posts, and public profile details may be visible to other people. Avoid sharing private information in public contributions.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-base font-semibold">Your preferences and activity</h2>
        <p>We use cookies and saved preferences to keep you signed in, remember your choices, and support features such as your basket and saved prices. We also record activity such as views and clicks to understand how listings and ads are used.</p>
        <p>You can sign out or clear saved site information in your browser settings. Doing so may reset preferences and items saved on that device.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-base font-semibold">Services and other websites</h2>
        <p>Services that deliver emails, text messages, or assistant replies may receive the information needed to provide those features. Product images and links may connect you to other websites, which have their own privacy practices.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-base font-semibold">Questions about your information</h2>
        <p>To ask about your information or request a correction or deletion, <FooterModalLink kind="support" label="contact us" />. Tell us what you need help with, and avoid including passwords or sign-in codes.</p>
      </section>
    </article>
  </SiteFrame>;
}
