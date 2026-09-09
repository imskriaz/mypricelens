import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import {
  Bell, ClipboardList, Gavel, Globe2, Heart, LayoutDashboard, PackagePlus, Store, Users, Wheat, Calculator,
} from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { getUserActivity, getUserFavorites, getReporterTrustFull, getCountry } from "@/lib/market";
import { db } from "@/lib/db";
import { fmtMoney, timeAgo } from "@/lib/format";
import { StatusBadge, EmojiTile, SectionHeader } from "@/components/site/shared";
import { AccountTabs, type AccountTab } from "@/components/site/account-tabs";
import { DashboardContent } from "@/components/site/dashboard-content";
import { ToolsContent } from "@/components/site/tools-content";
import { CountryFlag } from "@/components/site/country-flag";
import { MyServiceRequests } from "@/components/site/my-service-requests";
import { SubmitProviderButton } from "@/components/site/submit-provider-button";

export const metadata: Metadata = { title: "My activity" };

export default async function MePage({ params }: { params: Promise<{ section: string; subsection?: string[] }> }) {
  const { section, subsection } = await params;
  if (section !== "activity" && section !== "dashboard" && section !== "tools") notFound();
  const activeTab: AccountTab = section;
  const toolsTab = subsection?.[0] === "tracker" ? "tracker" : "budget";
  if (subsection?.length && (activeTab !== "tools" || !["budget", "tracker"].includes(subsection[0]))) notFound();
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/me/${section}${subsection?.length ? `/${subsection.join("/")}` : ""}`)}`);

  const [{ reports, listed, submissions }, favorites, myOffers, myBids, ownedShops] = await Promise.all([
    getUserActivity(user.id),
    getUserFavorites(user.id),
    db.producerOffer.findMany({
      where: { producerId: user.id },
      orderBy: { createdAt: "desc" },
      include: { bids: { orderBy: { price: "desc" } }, country: { select: { slug: true, flag: true, currencySymbol: true } } },
      take: 20,
    }),
    db.producerBid.findMany({
      where: { bidderId: user.id },
      orderBy: { createdAt: "desc" },
      include: { offer: { include: { country: { select: { slug: true, flag: true, currencySymbol: true } } } } },
      take: 20,
    }),
    db.shop.findMany({
      where: { ownerId: user.id },
      include: { country: { select: { slug: true, flag: true } } },
    }),
  ]);

  const followers = await db.follow.count({ where: { followingId: user.id } });
  const mainCountrySlug = reports[0]?.product.country.slug ?? ownedShops[0]?.country.slug ?? "bd";

  // reporter trust for the user's reporting country (first report wins;
  // defaults to BD for members who haven't reported yet)
  const trustCountry = await getCountry(reports[0]?.product.country.slug ?? "bd");
  const trust = trustCountry ? (await getReporterTrustFull(trustCountry)).get(user.id) ?? null : null;

  return (
    <div className="w-full min-w-0 space-y-5">
      <AccountTabs activeTab={activeTab} />
      {activeTab === "activity" ? <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-lg font-bold text-primary">
            {user.name.slice(0, 1).toUpperCase()}
          </span>
          <div>
            <h1 className="text-lg font-bold tracking-tight">{user.name}</h1>
            <p className="text-xs text-muted-foreground">
              {user.email} ·{" "}
              {user.roles.some((role) => ["MODERATOR", "ADMIN", "SUPER_ADMIN"].includes(role)) ? (
                <Link href="/admin" className="font-semibold text-primary hover:underline">Admin</Link>
              ) : (
                <span className="font-semibold text-primary">Community member</span>
              )}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
          {user.capabilities.shopOwner ? <span className="rounded-full bg-primary/10 px-2.5 py-1 text-primary">Shop owner</span> : null}
          {user.capabilities.claimedProvider ? <span className="rounded-full bg-primary/10 px-2.5 py-1 text-primary">Claimed provider</span> : null}
          {user.capabilities.producer ? <span className="rounded-full bg-primary/10 px-2.5 py-1 text-primary">Producer</span> : null}
        </div>
      </div> : null}

      {activeTab === "dashboard" ? <DashboardContent user={user} /> : null}
      {activeTab === "tools" ? <ToolsContent user={user} initialTab={toolsTab} /> : null}
      {activeTab === "activity" ? <>

      {/* smart tools + public profile shortcuts */}
      <div className="mb-6 grid gap-2.5 sm:grid-cols-3">
        <Link href="/me/tools/budget" className="flex items-center gap-3 rounded-2xl border bg-card p-4 hover:shadow-sm">
          <span className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Calculator className="size-5" />
          </span>
          <span>
            <span className="block text-sm font-bold">Smart tools</span>
            <span className="block text-[11px] text-muted-foreground">Monthly budget planner + cost tracker</span>
          </span>
        </Link>
        {user.handle ? (
          <Link href={`/u/${user.handle}`} className="flex items-center gap-3 rounded-2xl border bg-card p-4 hover:shadow-sm">
            <span className="flex size-10 items-center justify-center rounded-xl bg-muted text-xl" aria-hidden>
              {user.avatarEmoji}
            </span>
            <span>
              <span className="block text-sm font-bold">Public profile</span>
              <span className="block text-[11px] text-muted-foreground">/u/{user.handle} · {followers} follower{followers === 1 ? "" : "s"}</span>
            </span>
          </Link>
        ) : null}
        <Link href={`/${mainCountrySlug}/community/people`} className="flex items-center gap-3 rounded-2xl border bg-card p-4 hover:shadow-sm">
          <span className="flex size-10 items-center justify-center rounded-xl bg-muted">
            <Users className="size-5 text-primary" />
          </span>
          <span>
            <span className="block text-sm font-bold">Community</span>
            <span className="block text-[11px] text-muted-foreground">Follow reporters · trust levels</span>
          </span>
        </Link>
      </div>

      {/* shop-owner shortcut */}
      {ownedShops.length ? (
        <div className="mb-6 rounded-2xl border border-sky-200 bg-sky-50/60 p-4 dark:border-sky-900 dark:bg-sky-950/30">
          <p className="flex items-center gap-2 text-sm font-bold">
            <Store className="size-4 text-sky-600" /> Your shops
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {ownedShops.map((s) => (
              <Link
                key={s.id}
                href="/me/dashboard"
                className="flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-semibold hover:shadow-sm dark:bg-card"
              >
                <LayoutDashboard className="size-3 text-primary" /> <CountryFlag flag={s.country.flag} slug={s.country.slug} /> {s.name} — open dashboard
              </Link>
            ))}
          </div>
        </div>
      ) : null}

      <div className="mb-6 grid grid-cols-3 gap-2.5 sm:grid-cols-6">
        {[
          { label: "Watching", value: favorites.length, icon: <Heart className="size-3.5" /> },
          { label: "Price reports", value: reports.length, icon: <Users className="size-3.5" /> },
          { label: "Products listed", value: listed.length, icon: <PackagePlus className="size-3.5" /> },
          { label: "Submissions", value: submissions.length, icon: <Globe2 className="size-3.5" /> },
          { label: "My offers", value: myOffers.length, icon: <Wheat className="size-3.5" /> },
          { label: "My bids", value: myBids.length, icon: <Gavel className="size-3.5" /> },
        ].map((s) => (
          <div key={s.label} className="col-span-1 rounded-xl border p-3 sm:col-span-1">
            <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              {s.icon} {s.label}
            </div>
            <div className="text-xl font-bold tabular-nums">{s.value}</div>
          </div>
        ))}
      </div>

      <TrustCard
        trust={trust}
        reportCount={reports.length}
        countryFlag={reports[0]?.product.country.flag ?? "🌍"}
      />

      {/* watching (favorites) */}
      <section className="mb-8">
        <SectionHeader
          title="Watching for price alerts"
          subtitle="We notify you (bell icon) when any of these changes at a listed shop"
          icon={<Bell className="size-4.5 text-rose-500" />}
        />
        {favorites.length ? (
          <div className="grid gap-1.5 sm:grid-cols-2">
            {favorites.map((f) => (
              <Link
                key={f.id}
                href={`/${f.product.country.slug}/marketplace/products/${f.product.slug}`}
                className="flex items-center gap-3 rounded-xl border p-2.5 hover:shadow-md"
              >
                <EmojiTile emoji={f.product.emoji} size="sm" />
                <div className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold">{f.product.name}</span>
                  <span className="block truncate text-[11px] text-muted-foreground">
                    <CountryFlag flag={f.product.country.flag} slug={f.product.country.slug} /> {f.product.category.emoji} {f.product.category.name} · watching {timeAgo(f.createdAt)}
                  </span>
                </div>
                <Heart className="size-4 shrink-0 fill-rose-500 text-rose-500" />
              </Link>
            ))}
          </div>
        ) : (
          <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
            Not watching anything yet — tap the ♥ / Watch price button on any product page.
          </p>
        )}
      </section>

      {/* my producer offers */}
      {myOffers.length ? (
        <section className="mb-8">
          <SectionHeader
            title="My supply offers"
            subtitle="Market supply listings and their bids"
            icon={<Wheat className="size-4.5 text-amber-600" />}
          />
          <div className="space-y-1.5">
            {myOffers.map((o) => (
              <div key={o.id} className="flex items-center justify-between gap-2 rounded-xl border p-2.5">
                <div className="min-w-0">
                  <Link href={`/${o.country.slug}/marketplace/offers`} className="block truncate text-[13px] font-semibold hover:text-primary">
                    {o.title}
                  </Link>
                  <span className="block truncate text-[11px] text-muted-foreground">
                    <CountryFlag flag={o.country.flag} slug={o.country.slug} /> {fmtMoney(o.askingPrice, { currencySymbol: o.country.currencySymbol })}/{o.unit} · {o.quantity.toLocaleString()} {o.unit} ·
                    {" "}{o.bids.length} bid{o.bids.length === 1 ? "" : "s"}{o.bids.length ? ` · best ${fmtMoney(Math.max(...o.bids.map((b) => b.price)), { currencySymbol: o.country.currencySymbol })}` : ""} · {timeAgo(o.createdAt)}
                  </span>
                </div>
                <StatusBadge status={o.status} />
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* my bids */}
      {myBids.length ? (
        <section className="mb-8">
          <SectionHeader
            title="My bids on supply"
            subtitle="Bids you placed in the Market"
            icon={<Gavel className="size-4.5 text-primary" />}
          />
          <div className="space-y-1.5">
            {myBids.map((b) => (
              <div key={b.id} className="flex items-center justify-between gap-2 rounded-xl border p-2.5">
                <div className="min-w-0">
                  <Link href={`/${b.offer.country.slug}/marketplace/offers`} className="block truncate text-[13px] font-semibold hover:text-primary">
                    {b.offer.title}
                  </Link>
                  <span className="block truncate text-[11px] text-muted-foreground">
                    <CountryFlag flag={b.offer.country.flag} slug={b.offer.country.slug} /> {fmtMoney(b.price, { currencySymbol: b.offer.country.currencySymbol })}/{b.offer.unit} × {b.quantity} {b.offer.unit} · {timeAgo(b.createdAt)}
                  </span>
                </div>
                <StatusBadge status={b.status === "PLACED" ? "PENDING" : b.status === "WON" ? "SUCCESS" : "REJECTED"} />
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* my listed products */}
      <MyServiceRequests userId={user.id} />

      <section className="mb-8">
        <SectionHeader title="Products I listed" subtitle="Products you added for the community" icon={<PackagePlus className="size-4.5 text-amber-600" />} />
        {listed.length ? (
          <div className="space-y-1.5">
            {listed.map((p) => (
              <div key={p.id} className="flex items-center gap-3 rounded-xl border p-2.5">
                <EmojiTile emoji={p.emoji} size="sm" />
                <div className="min-w-0 flex-1">
                  <Link href={`/${p.country.slug}/marketplace/products/${p.slug}`} className="block truncate text-[13px] font-semibold hover:text-primary">
                    {p.name}
                  </Link>
                  <span className="text-[11px] text-muted-foreground">
                    <CountryFlag flag={p.country.flag} slug={p.country.slug} /> {p.category.emoji} {p.category.name} · listed {timeAgo(p.createdAt)}
                  </span>
                </div>
                <StatusBadge status={p.status} />
              </div>
            ))}
          </div>
        ) : (
          <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
            You haven&apos;t listed a product yet. Find “List a product” on any country&apos;s products page.
          </p>
        )}
      </section>

      {/* my reports */}
      <section className="mb-8">
        <SectionHeader title="My price reports" subtitle="Prices you shared with the community" icon={<ClipboardList className="size-4.5 text-amber-600" />} />
        {reports.length ? (
          <div className="max-h-96 space-y-1.5 overflow-y-auto rounded-xl border p-2">
            {reports.map((r) => (
              <div key={r.id} className="flex items-center justify-between gap-2 rounded-lg bg-muted/40 px-2.5 py-2 text-sm">
                <span className="min-w-0">
                  <Link href={`/${r.product.country.slug}/marketplace/products/${r.product.slug}`} className="font-medium hover:text-primary">
                    {r.product.emoji} {r.product.name}
                  </Link>
                  <span className="block truncate text-[11px] text-muted-foreground">
                    {r.shop ? r.shop.name : r.storeName || "local market"} · {timeAgo(r.createdAt)}{r.note ? ` · “${r.note}”` : ""}
                  </span>
                </span>
                <span className="font-bold tabular-nums text-amber-700 dark:text-amber-300">
                  {fmtMoney(r.price, { currencySymbol: r.product.country.currencySymbol })}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
            No reports yet. Open any product page and hit “Report the price you paid”.
          </p>
        )}
      </section>

      {/* my source submissions */}
      <section>
        <SectionHeader title="Websites I suggested" subtitle="Follow the websites you suggested" icon={<Globe2 className="size-4.5 text-primary" />} />
        {submissions.length ? (
          <div className="space-y-1.5">
            {submissions.map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-2 rounded-xl border p-2.5">
                <div className="min-w-0">
                  <span className="block truncate text-[13px] font-semibold">{s.siteName}</span>
                  <span className="block truncate text-[11px] text-muted-foreground">
                    <CountryFlag flag={s.country.flag} slug={s.country.slug} /> {s.siteUrl.replace(/^https?:\/\//, "")} · {timeAgo(s.createdAt)}
                    {s.reviewNote ? ` · ${s.reviewNote}` : ""}
                  </span>
                </div>
                <StatusBadge status={s.status} />
              </div>
            ))}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
            <span>No suggestions yet.</span><SubmitProviderButton type="shop" label="Submit a shop" />
          </div>
        )}
      </section>
      </> : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Community reporter trust card — volume + agreement with consensus
// ---------------------------------------------------------------------------
function TrustCard({
  trust,
  reportCount,
  countryFlag,
}: {
  trust: { level: string; score: number; reports: number; agreeRate: number | null } | null;
  reportCount: number;
  countryFlag: string;
}) {
  const level = trust?.level ?? "NEW";
  const score = trust?.score ?? 0;
  const agreeRate = trust?.agreeRate;
  const pct = level === "NEW" ? 8 : level === "ACTIVE" ? 35 : level === "TRUSTED" ? 70 : 92;
  const nReports = trust?.reports ?? reportCount;
  const badgeText =
    level === "TOP" ? "top reporter badge shows on your reports" :
    level === "TRUSTED" ? "trusted reporter badge shows on your reports" :
    level === "ACTIVE" ? "active reporter badge shows on your reports" : "";
  const detail =
    reportCount === 0
      ? "Report a price on any product page to start building trust — trusted reporters get a badge next to their reports."
      : `${nReports} report${nReports === 1 ? "" : "s"}${agreeRate != null ? ` · ${Math.round(agreeRate * 100)}% agree with the community consensus` : ""}${badgeText ? ` · ${badgeText}` : ""}.`;

  return (
    <div className="mb-6 rounded-2xl border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-bold">
          <Users className="size-4 text-amber-600" /> Community reporter trust
          <span className="text-muted-foreground">· {countryFlag}</span>
        </p>
        <span className="text-sm font-bold tabular-nums text-amber-600">{score}/100</span>
      </div>

      <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-gradient-to-r from-amber-400 to-amber-600" style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[10px] text-muted-foreground">
        {["NEW", "ACTIVE", "TRUSTED", "TOP"].map((lbl) => (
          <span key={lbl} className={level === lbl ? "font-bold text-foreground" : undefined}>
            {lbl}{level === lbl ? " ✓" : ""}
          </span>
        ))}
      </div>

      <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{detail}</p>
    </div>
  );
}
