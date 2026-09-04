import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { Activity, Boxes, MessageCircle, PackageSearch, RefreshCw, Users, Wheat, Wrench } from "lucide-react";
import { getCountry } from "@/lib/market";
import { getPublicActivity, type PublicActivityItem } from "@/lib/activity";
import { timeAgo } from "@/lib/format";

type Params = { params: Promise<{ country: string }> };

const kindMeta: Record<PublicActivityItem["kind"], { label: string; icon: typeof Activity }> = {
  price: { label: "Provider price", icon: RefreshCw },
  report: { label: "Community report", icon: Users },
  comment: { label: "Comment", icon: MessageCircle },
  product: { label: "Product", icon: PackageSearch },
  provider: { label: "Provider", icon: Boxes },
  service: { label: "Service", icon: Wrench },
  offer: { label: "Offer", icon: Wheat },
};

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { country: slug } = await params;
  const country = await getCountry(slug);
  if (!country) return {};
  return {
    title: `Activity — ${country.name}`,
    description: `A live chronological feed of price, product, provider, service, offer, and community activity in ${country.name}.`,
  };
}

export default async function ActivityPage({ params }: Params) {
  const { country: slug } = await params;
  const country = await getCountry(slug);
  if (!country) notFound();
  const items = await getPublicActivity(country.id, country.slug, country.currencySymbol);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <header>
        <h1 className="flex items-center gap-2 text-lg font-bold tracking-tight sm:text-xl">
          <Activity className="size-5 text-primary" /> {country.flag} Activity
        </h1>
        <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground sm:text-sm">
          What changed across prices, products, providers, services, offers, and the community—newest first.
        </p>
      </header>

      {items.length ? (
        <ol className="overflow-hidden rounded-xl border bg-card">
          {items.map((item) => {
            const meta = kindMeta[item.kind];
            const Icon = meta.icon;
            return (
              <li key={item.id} className="border-b last:border-0">
                <article className="flex min-w-0 gap-3 px-3 py-3 hover:bg-accent/40 sm:px-4">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-base" aria-hidden>
                    {item.emoji}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[13px]">
                      {item.actorHref ? (
                        <Link href={item.actorHref} className="font-bold hover:text-primary hover:underline">{item.actor}</Link>
                      ) : (
                        <span className="font-bold">{item.actor}</span>
                      )}
                      <Link href={item.href} className="min-w-0 font-medium hover:text-primary hover:underline">
                        {item.title}
                      </Link>
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-[12px] leading-relaxed text-muted-foreground">{item.detail}</p>
                    <div className="mt-1.5 flex items-center gap-2 text-[10px] font-medium text-muted-foreground">
                      <span className="flex items-center gap-1"><Icon className="size-3" /> {meta.label}</span>
                      <span aria-hidden>·</span>
                      <time dateTime={item.occurredAt.toISOString()}>{timeAgo(item.occurredAt)}</time>
                    </div>
                  </div>
                </article>
              </li>
            );
          })}
        </ol>
      ) : (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed py-12 text-center">
          <Activity className="size-8 text-muted-foreground" />
          <p className="text-sm font-medium">No activity yet</p>
          <p className="max-w-sm text-xs text-muted-foreground">New price updates and community contributions will appear here.</p>
          <Link href={`/${country.slug}/marketplace/products`} className="rounded-full bg-primary px-3 py-1.5 text-[12px] font-semibold text-primary-foreground">
            Browse products
          </Link>
        </div>
      )}
    </div>
  );
}
