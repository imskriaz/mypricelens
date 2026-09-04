import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Globe2, ShieldCheck, Workflow, Fingerprint } from "lucide-react";
import { getCountries, getDefaultCountry } from "@/lib/market";
import { getSiteConfig } from "@/lib/config";
import { getCurrentUser } from "@/lib/auth";
import { SubmitSourceForm } from "@/components/site/submit-source-form";
import { resolveProviderType, providerTypeMeta } from "@/lib/providers";

export const metadata: Metadata = {
  title: "Submit a provider",
  description:
    "Suggest a provider for PriceLens — an online shop to track daily, or a manufacturer, wholesaler or transport company for the provider directory. Public form, admin-reviewed.",
};

export default async function SubmitSourcePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [countries, config, user, sp] = await Promise.all([getCountries(true), getSiteConfig(), getCurrentUser(), searchParams]);
  const fallback = await getDefaultCountry();
  const jar = await cookies();
  const enabled = Boolean(config["intake.publicSourceForm"]);
  const defaultCountry = countries.find((c) => c.slug === jar.get("pl_country")?.value)?.slug ?? fallback?.slug ?? "bd";

  const typeRaw = Array.isArray(sp.type) ? sp.type[0] : sp.type;
  const providerType = resolveProviderType(typeRaw);
  const meta = providerTypeMeta(providerType);

  return (
    <main id="main-content" tabIndex={-1} className="mx-auto max-w-3xl px-4 py-8">
      <div className="mb-6">
        <h1 className="text-xl font-bold tracking-tight sm:text-2xl">{meta.submitTitle}</h1>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
          {providerType === "SHOP" ? (
            <>
              Know a shop that should be here? Tell us about it. Approved sources join the daily sync rotation —
              their prices appear as clearly-labelled <span className="font-semibold text-emerald-600 dark:text-emerald-400">Auto</span> snapshots,
              always kept separate from community reports.
            </>
          ) : (
            <>
              Add a {meta.label} to the provider directory — the map of who makes, moves and trades the groceries
              we track. Listings go live after a quick admin review, with a link back to their site.
            </>
          )}
        </p>
      </div>

      <div className="mb-6 grid gap-2.5 sm:grid-cols-3">
        {[
          { icon: <Globe2 className="size-4 text-primary" />, title: "Anyone can submit", text: "No account needed — just your contact details so we can follow up." },
          providerType === "SHOP"
            ? { icon: <Fingerprint className="size-4 text-primary" />, title: "Deterministic matching", text: "New shops are matched to the canonical catalog by matchKey — no duplicate products." }
            : { icon: <Globe2 className="size-4 text-primary" />, title: "Free directory listing", text: `${meta.label}s get a public card with their site, focus and location.` },
          { icon: <Workflow className="size-4 text-primary" />, title: "Admin-reviewed", text: providerType === "SHOP" ? "We verify public pricing, configure an adapter, and monitor every daily run." : "We verify the company details, then the listing goes live on the Providers page." },
        ].map((x) => (
          <div key={x.title} className="rounded-xl border p-3">
            <div className="flex items-center gap-1.5 text-xs font-bold">{x.icon} {x.title}</div>
            <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{x.text}</p>
          </div>
        ))}
      </div>

      {enabled ? (
        <SubmitSourceForm
          countries={countries.map((c) => ({ slug: c.slug, name: c.name, flag: c.flag }))}
          defaultCountry={defaultCountry}
          signedIn={!!user}
          providerType={providerType}
        />
      ) : (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed p-10 text-center">
          <ShieldCheck className="size-8 text-muted-foreground" />
          <p className="text-sm font-medium">Public submissions are currently closed</p>
          <p className="text-xs text-muted-foreground">The site admin can re-open the intake form from /admin/config.</p>
        </div>
      )}
    </main>
  );
}
