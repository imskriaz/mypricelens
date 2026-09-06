import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { Activity, Boxes, BookOpen, MessageCircle, PackageSearch, Radio, RefreshCw, Users, Wheat, Wrench } from "lucide-react";
import { getCountry } from "@/lib/market";
import { getPublicActivity, type PublicActivityItem } from "@/lib/activity";
import { timeAgo } from "@/lib/format";
import { getCurrentUser } from "@/lib/auth";
import { ActivityComposer } from "@/components/site/activity-composer";
import { ActivityToolbar } from "@/components/site/activity-toolbar";
import { ActivitySocialActions } from "@/components/site/activity-social-actions";
import { listActivityActors } from "@/lib/activity-social";
import { CountryFlag } from "@/components/site/country-flag";

type Params = {
  params: Promise<{ country: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const kindMeta: Record<PublicActivityItem["kind"], { label: string; icon: typeof Activity }> = {
  price: { label: "Provider price", icon: RefreshCw },
  report: { label: "Community report", icon: Users },
  comment: { label: "Comment", icon: MessageCircle },
  product: { label: "Product", icon: PackageSearch },
  provider: { label: "Provider", icon: Boxes },
  service: { label: "Service", icon: Wrench },
  offer: { label: "Offer", icon: Wheat },
  post: { label: "Status update", icon: Radio },
  article: { label: "Article", icon: BookOpen },
};

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { country: slug } = await params;
  const country = await getCountry(slug);
  if (!country) return {};
  return {
    title: `Activity — ${country.name}`,
    description: `A chronological pulse of price, product, provider, service, offer, and community activity in ${country.name}.`,
  };
}

const read = (value: string | string[] | undefined) => Array.isArray(value) ? value[0] : value;

export default async function ActivityPage({ params, searchParams }: Params) {
  const { country: slug } = await params;
  const query = await searchParams;
  const country = await getCountry(slug);
  if (!country) notFound();
  const viewer = await getCurrentUser();
  const requestedView = read(query.view);
  if (requestedView === "news") redirect(`/${slug}/activity?view=articles`);
  if (requestedView === "reviews") redirect(`/${slug}/activity`);
  const view = requestedView === "articles" ? "articles" : "pulse";
  const requestedKind = read(query.kind) ?? "all";
  const viewKinds: PublicActivityItem["kind"][] | undefined = view === "articles" ? ["article"] : undefined;
  const allowedKinds = viewKinds ?? Object.keys(kindMeta) as PublicActivityItem["kind"][];
  const kind = requestedKind === "all" || allowedKinds.includes(requestedKind as PublicActivityItem["kind"])
    ? requestedKind
    : "all";
  const focusValue = read(query.item);
  const focusMatch = focusValue?.match(/^(PRICE|REPORT|COMMENT|PRODUCT|PROVIDER|SERVICE|OFFER|POST|ARTICLE):(.+)$/);
  const focus = focusMatch ? { targetType: focusMatch[1] as PublicActivityItem["targetType"], targetId: focusMatch[2] } : undefined;
  const queryKinds = kind === "all" ? viewKinds : [kind as PublicActivityItem["kind"]];
  const [items, activityActors] = await Promise.all([
    getPublicActivity(country.id, country.slug, country.currencySymbol, 100, viewer?.id, queryKinds, focus),
    viewer ? listActivityActors(viewer.id, country.id, country.slug) : Promise.resolve([]),
  ]);
  const articleItems = items.filter((item) => item.kind === "article");
  const feedItems = view === "articles" ? [] : kind === "all" ? items.filter((item) => item.kind !== "article") : items;

  return (
    <div className="w-full min-w-0 space-y-5">
      <div>
        <h1 className="flex items-center gap-2 text-lg font-bold tracking-tight sm:text-xl">
          <Activity className="size-5 text-primary" /> <CountryFlag flag={country.flag} code={country.code} slug={country.slug} /> Activity
        </h1>
        <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground sm:text-sm">
          What changed across prices, products, providers, services, offers, articles, and the community—newest first.
        </p>
      </div>

      <ActivityToolbar countrySlug={country.slug} view={view} kind={kind} />
      <ActivityComposer countrySlug={country.slug} actors={activityActors} />

      {articleItems.length ? (
        <section aria-labelledby="activity-articles-heading" className="space-y-3">
          <div className="flex items-end justify-between gap-3">
            <div>
              <h2 id="activity-articles-heading" className="flex items-center gap-2 text-base font-bold"><BookOpen className="size-4 text-primary" /> Articles</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">User submitted and automatically collected market articles.</p>
            </div>
            {view !== "articles" && kind === "all" ? <Link href={`/${country.slug}/activity?view=articles`} className="text-xs font-semibold text-primary hover:underline">See all</Link> : null}
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            {articleItems.map((item) => (
              <Link key={item.id} id={item.id} href={item.href} target={/^https?:\/\//.test(item.href) ? "_blank" : undefined} rel={/^https?:\/\//.test(item.href) ? "noopener noreferrer" : undefined} className="group overflow-hidden rounded-xl border bg-card transition-shadow hover:shadow-md">
                  {item.imageUrl ? <img src={item.imageUrl} alt="" width={400} height={128} className="h-32 w-full object-cover" loading="lazy" decoding="async" referrerPolicy="no-referrer" /> : <div className="flex h-20 items-center justify-center bg-primary/5"><BookOpen className="size-6 text-primary/60" /></div>}
                <div className="p-3">
                  <p className="line-clamp-2 text-sm font-bold group-hover:text-primary">{item.title}</p>
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">{item.detail}</p>
                  <p className="mt-2 text-[10px] text-muted-foreground">{item.actor} · {timeAgo(item.occurredAt)}</p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      {feedItems.length ? (
        <ol className="overflow-hidden rounded-xl border bg-card">
          {feedItems.map((item) => {
            const meta = kindMeta[item.kind];
            const Icon = meta.icon;
            return (
              <li key={item.id} id={item.id} className="border-b last:border-0">
                <article data-activity-kind={item.kind} className="px-3 py-3 hover:bg-accent/30 sm:px-4">
                  <div className="flex min-w-0 gap-3">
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
                    <ActivitySocialActions
                      countrySlug={country.slug}
                      targetType={item.targetType}
                      targetId={item.targetId}
                      href={`/${country.slug}/activity?item=${item.targetType}:${encodeURIComponent(item.targetId)}#${item.id}`}
                      proofHref={item.proofHref}
                      initial={item.social}
                      actors={activityActors}
                    />
                  </div>
                  </div>
                </article>
              </li>
            );
          })}
        </ol>
      ) : !articleItems.length ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed py-12 text-center">
          <Activity className="size-8 text-muted-foreground" />
          <p className="text-sm font-medium">Nothing matches this view</p>
          <p className="max-w-sm text-xs text-muted-foreground">Try Pulse or choose a different activity filter.</p>
          <Link href={`/${country.slug}/marketplace/products`} className="rounded-full bg-primary px-3 py-1.5 text-[12px] font-semibold text-primary-foreground">
            Browse products
          </Link>
        </div>
      ) : null}
    </div>
  );
}
