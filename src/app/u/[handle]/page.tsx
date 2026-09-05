import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { BadgeCheck, MapPin, Package, Users } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { getPublicProfile } from "@/lib/social";
import { fmtMoney, timeAgo } from "@/lib/format";
import { FollowButton } from "@/components/site/follow-button";
import { AdSlot } from "@/components/site/ad-slot";
import { SiteFrame } from "@/components/site/site-frame";

type Params = { params: Promise<{ handle: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { handle } = await params;
  const profile = await getPublicProfile(handle, null);
  if (!profile) return {};
  return {
    title: `${profile.name} (@${profile.handle}) — community profile`,
    description: profile.bio ?? `${profile.reportCount} community price reports from ${profile.name}.`,
  };
}

export default async function ProfilePage({ params }: Params) {
  const { handle } = await params;
  const viewer = await getCurrentUser();
  const profile = await getPublicProfile(handle, viewer?.id ?? null);
  if (!profile) notFound();

  const trustLevel = profile.trust?.level ?? "NEW";

  return (
    <SiteFrame><main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-3xl space-y-5">
      {/* header card */}
      <div className="rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3.5">
            <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-muted text-3xl" aria-hidden>
              {profile.avatarEmoji}
            </span>
            <div className="min-w-0">
              <h1 className="flex flex-wrap items-center gap-2 text-xl font-bold tracking-tight">
                {profile.name}
                <span className={cnBadge(trustLevel)}>
                  <BadgeCheck className="size-3" /> {trustLevel}
                </span>
              </h1>
              <p className="mt-0.5 text-xs text-muted-foreground">@{profile.handle} · member profile</p>
              {profile.bio ? <p className="mt-1.5 max-w-md text-sm leading-relaxed text-foreground/90">{profile.bio}</p> : null}
            </div>
          </div>
          {viewer?.id !== profile.id ? (
            <FollowButton handle={profile.handle!} initialFollowing={profile.viewerFollows} />
          ) : (
            <Link href="/me/activity" className="rounded-full border bg-card px-3 py-1.5 text-[11px] font-semibold hover:bg-accent">
              Edit my profile
            </Link>
          )}
        </div>

        {/* stat tiles */}
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            { label: "price reports", value: profile.reportCount, icon: "📄" },
            { label: "listed products", value: profile.listedCount, icon: "📦" },
            { label: "followers", value: profile.followers, icon: "👥" },
            { label: "following", value: profile.following, icon: "🔗" },
          ].map((s) => (
            <div key={s.label} className="rounded-xl border bg-muted/30 px-3 py-2.5 text-center">
              <p className="text-lg font-bold tabular-nums leading-none">{s.value}</p>
              <p className="mt-1 text-[10px] font-medium text-muted-foreground">
                {s.icon} {s.label}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* recent public reports */}
      <section className="space-y-2.5">
        <h2 className="text-sm font-bold uppercase tracking-wide">Recent price reports</h2>
        {profile.recentReports.length ? (
          <div className="space-y-1.5">
            {profile.recentReports.map((r) => (
              <Link
                key={r.id}
                href={`/${r.product.countrySlug}/marketplace/products/${r.product.slug}`}
                className="flex items-center gap-3 rounded-xl border bg-card px-3 py-2.5 hover:bg-accent/60"
              >
                <span className="text-xl" aria-hidden>{r.product.emoji}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold">{r.product.name}</span>
                  <span className="block text-[11px] text-muted-foreground">
                    {r.channel === "store" ? "🛍️ in-store" : "💻 online"}
                    {r.storeName ? ` · ${r.storeName}` : ""}
                    {r.location ? (
                      <>
                        <MapPin className="ml-1 inline size-2.5" /> {r.location}
                      </>
                    ) : null}
                    {" · "}
                    {timeAgo(r.createdAt)}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block text-[14px] font-bold tabular-nums">
                    {fmtMoney(r.price, { currencySymbol: r.product.currencySymbol })}
                  </span>
                  <span className="block text-[10px] text-muted-foreground">{r.product.unit}</span>
                </span>
              </Link>
            ))}
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed py-8 text-center">
            <Package className="size-6 text-muted-foreground" />
            <p className="text-sm font-medium">No public reports yet</p>
            <p className="text-xs text-muted-foreground">Price reports appear on product pages — and here.</p>
          </div>
        )}
      </section>

      <AdSlot placement="product-aside" variant="banner" />

      <p className="text-center text-[11px] leading-relaxed text-muted-foreground">
        Profiles show only public activity.{" "}
        <Link href="/support" className="font-semibold text-primary hover:underline">
          Report a profile issue
        </Link>
        .
      </p>
    </main></SiteFrame>
  );
}

function cnBadge(level: string) {
  const styles: Record<string, string> = {
    TOP: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300",
    TRUSTED: "bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300",
    ACTIVE: "bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300",
  };
  return `flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${styles[level] ?? "bg-muted text-muted-foreground"}`;
}
