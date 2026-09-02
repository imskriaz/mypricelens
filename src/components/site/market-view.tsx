"use client";

// MarketClient — the Market page (renamed from Exchange). Two URL-driven
// tabs: "Supply offers" (producer lots + bidding) and "Services" (provider
// services from every provider — transport, cold storage, wholesale…).
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Wheat, Boxes, MapPin, BadgeCheck, ChevronRight, Loader2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { fmtMoney } from "@/lib/format";
import { makeT, type Lang } from "@/lib/i18n";
import { ExchangeClient, type Offer } from "./exchange-view";
import { useUiModal } from "./modal-store";
import { AdSlot } from "./ad-slot";

export type ServiceCard = {
  id: string;
  title: string;
  description: string | null;
  emoji: string;
  unit: string;
  rate: number | null;
  rateNote: string | null;
  area: string | null;
  minOrder: string | null;
  status: string;
  provider: {
    kind: "SHOP" | "PROVIDER";
    id: string;
    slug: string;
    name: string;
    color?: string;
    emoji?: string;
    type?: string;
    website?: string;
    verified?: boolean;
  } | null;
  requests: number;
  createdAt: string;
};

export function MarketClient({
  countrySlug,
  countryName,
  flag,
  currencySymbol,
  initialOffers,
  initialServices,
  servicesSnapshot,
  signedIn,
  tab,
  lang = "en",
}: {
  countrySlug: string;
  countryName: string;
  flag: string;
  currencySymbol: string;
  initialOffers: Offer[];
  initialServices: ServiceCard[];
  servicesSnapshot: { total: number; providers: number };
  signedIn: boolean;
  tab: "offers" | "services";
  lang?: Lang;
}) {
  const router = useRouter();
  const [active, setActive] = useState<"offers" | "services">(tab);
  const { openUiModal } = useUiModal();
  const t = makeT(lang);

  const switchTab = (next: "offers" | "services") => {
    setActive(next);
    router.replace(`/${countrySlug}/market${next === "services" ? "?tab=services" : ""}`, { scroll: false });
  };

  return (
    <div className="space-y-4">
      {/* header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-bold tracking-tight sm:text-xl">
            <Wheat className="size-5 text-amber-600" /> {flag} {countryName} {t("nav.market")}
          </h1>
          <p className="mt-0.5 max-w-xl text-xs leading-relaxed text-muted-foreground sm:text-sm">
            {t("market.subtitle")}
          </p>
        </div>
      </div>

      {/* one compact tab row — tabs left, live context right */}
      <div className="flex items-center justify-between gap-2 border-b pb-2">
        <div className="flex items-center gap-1" role="tablist" aria-label="Market sections">
          <button
            role="tab"
            aria-selected={active === "offers"}
            onClick={() => switchTab("offers")}
            className={cn(
              "flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-semibold transition-colors",
              active === "offers" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent hover:text-foreground"
            )}
          >
            <Wheat className="size-3.5" /> Supply offers
            <span className={cn(
              "rounded-full px-1.5 text-[10px] font-bold tabular-nums",
              active === "offers" ? "bg-primary-foreground/20" : "bg-muted"
            )}>
              {initialOffers.filter((o) => o.status === "OPEN").length}
            </span>
          </button>
          <button
            role="tab"
            aria-selected={active === "services"}
            onClick={() => switchTab("services")}
            className={cn(
              "flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-semibold transition-colors",
              active === "services" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent hover:text-foreground"
            )}
          >
            <Boxes className="size-3.5" /> Services
            <span className={cn(
              "rounded-full px-1.5 text-[10px] font-bold tabular-nums",
              active === "services" ? "bg-primary-foreground/20" : "bg-muted"
            )}>
              {initialServices.length}
            </span>
          </button>
        </div>
        <span className="hidden text-[11px] font-medium text-muted-foreground sm:inline">
          {servicesSnapshot.providers} providers · {servicesSnapshot.total} services listed
        </span>
      </div>

      {active === "offers" ? (
        <ExchangeClient
          countrySlug={countrySlug}
          countryName={countryName}
          flag={flag}
          currencySymbol={currencySymbol}
          initialOffers={initialOffers}
          signedIn={signedIn}
          embedded
        />
      ) : (
        <ServicesList services={initialServices} countrySlug={countrySlug} currencySymbol={currencySymbol} />
      )}
    </div>
  );
}

// ---- services tab ----------------------------------------------------------
function ServicesList({
  services,
  countrySlug,
  currencySymbol,
}: {
  services: ServiceCard[];
  countrySlug: string;
  currencySymbol: string;
}) {
  const { openUiModal } = useUiModal();
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs leading-relaxed text-muted-foreground">
          What providers offer under services — rates, coverage and minimums, straight from the provider pages.
        </p>
        <Button
          size="sm"
          variant="outline"
          className="shrink-0 rounded-full"
          onClick={() => openUiModal("service-submit", {})}
        >
          <Plus className="mr-1 size-3.5" /> List a service
        </Button>
      </div>

      {services.length ? (
        <div className="grid gap-2.5 md:grid-cols-2">
          {services.map((s) => (
            <div key={s.id} className="flex flex-col gap-2.5 rounded-xl border bg-card p-3.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-[14px] font-bold leading-snug">
                    <span aria-hidden className="text-base">{s.emoji}</span>
                    <span className="truncate">{s.title}</span>
                  </p>
                  <p className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground">
                    {s.provider ? (
                      <>
                        <Link
                          href={`/${countrySlug}/providers/${s.provider.slug}`}
                          className="font-medium text-primary hover:underline"
                        >
                          {s.provider.name}
                        </Link>
                        {s.provider.verified ? (
                          <span title="Verified provider" className="text-primary"><BadgeCheck className="size-3" /></span>
                        ) : null}
                        <span className="opacity-50">·</span>
                      </>
                    ) : null}
                    {s.requests} request{s.requests === 1 ? "" : "s"}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  {s.rate != null && s.rate > 0 ? (
                    <p className="text-[15px] font-bold tabular-nums text-primary">
                      {fmtMoney(s.rate, { currencySymbol })}
                    </p>
                  ) : (
                    <p className="text-[13px] font-semibold text-muted-foreground">{s.rateNote ?? "on request"}</p>
                  )}
                  <p className="text-[10px] text-muted-foreground">{s.unit}</p>
                </div>
              </div>
              {s.description ? (
                <p className="line-clamp-2 text-[12px] leading-relaxed text-muted-foreground">{s.description}</p>
              ) : null}
              <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                {s.area ? (
                  <span className="flex items-center gap-1"><MapPin className="size-3" /> {s.area}</span>
                ) : null}
                {s.minOrder ? <span className="rounded-full bg-muted px-1.5 py-0.5 font-medium">min {s.minOrder}</span> : null}
                {s.rateNote && s.rate ? <span className="italic">{s.rateNote}</span> : null}
                <button
                  onClick={() =>
                    openUiModal("service-request", {
                      service: { id: s.id, title: s.title, providerName: s.provider?.name, unit: s.unit },
                    })
                  }
                  className="ml-auto rounded-full bg-primary px-3 py-1 text-[11px] font-semibold text-primary-foreground hover:opacity-90"
                >
                  Request service
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed py-12 text-center">
          <Boxes className="size-8 text-muted-foreground" />
          <p className="text-sm font-medium">No services listed yet</p>
          <p className="max-w-sm text-xs text-muted-foreground">
            Transport fleets, cold storage, wholesale lots — providers list what they offer and buyers send
            requests right here.
          </p>
        </div>
      )}

      <AdSlot placement="providers-mid" variant="card" className="md:col-span-2" />
    </div>
  );
}
