"use client";

import Link from "next/link";
import { BadgeCheck, Boxes, MapPin, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { fmtMoney } from "@/lib/format";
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

export function SubmitServiceButton() {
  const { openUiModal } = useUiModal();
  return (
    <Button
      type="button"
      size="sm"
      className="rounded-full"
      onClick={() => openUiModal("service-submit", {})}
    >
      <Plus className="size-3.5 sm:mr-1" />
      <span className="hidden sm:inline">Submit service</span>
      <span className="sr-only sm:hidden">Submit service</span>
    </Button>
  );
}

export function ServicesList({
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
      <p className="text-xs leading-relaxed text-muted-foreground">
        Rates, coverage, and minimums come directly from provider listings. Send a request to start a private thread.
      </p>

      {services.length ? (
        <div className="grid gap-2.5 md:grid-cols-2">
          {services.map((service) => (
            <article key={service.id} className="flex min-w-0 flex-col gap-2.5 rounded-xl border bg-card p-3.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="flex items-center gap-2 text-[14px] font-bold leading-snug">
                    <span aria-hidden className="text-base">{service.emoji}</span>
                    <span className="truncate">{service.title}</span>
                  </h2>
                  <p className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground">
                    {service.provider ? (
                      <>
                        <Link
                          href={`/${countrySlug}/community/${service.provider.slug}`}
                          className="font-medium text-primary hover:underline"
                        >
                          {service.provider.name}
                        </Link>
                        {service.provider.verified ? (
                          <span title="Verified provider" className="text-primary"><BadgeCheck className="size-3" /></span>
                        ) : null}
                        <span className="opacity-50">·</span>
                      </>
                    ) : null}
                    {service.requests} request{service.requests === 1 ? "" : "s"}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  {service.rate != null && service.rate > 0 ? (
                    <p className="text-[15px] font-bold tabular-nums text-primary">
                      {fmtMoney(service.rate, { currencySymbol })}
                    </p>
                  ) : (
                    <p className="text-[13px] font-semibold text-muted-foreground">{service.rateNote ?? "On request"}</p>
                  )}
                  <p className="text-[10px] text-muted-foreground">{service.unit}</p>
                </div>
              </div>
              {service.description ? (
                <p className="line-clamp-2 text-[12px] leading-relaxed text-muted-foreground">{service.description}</p>
              ) : null}
              <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                {service.area ? (
                  <span className="flex items-center gap-1"><MapPin className="size-3" /> {service.area}</span>
                ) : null}
                {service.minOrder ? <span className="rounded-full bg-muted px-1.5 py-0.5 font-medium">min {service.minOrder}</span> : null}
                {service.rateNote && service.rate ? <span className="italic">{service.rateNote}</span> : null}
                <button
                  type="button"
                  onClick={() => openUiModal("service-request", {
                    service: { id: service.id, title: service.title, providerName: service.provider?.name, unit: service.unit },
                  })}
                  className="ml-auto rounded-full bg-primary px-3 py-1 text-[11px] font-semibold text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Request service
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed py-12 text-center">
          <Boxes className="size-8 text-muted-foreground" />
          <p className="text-sm font-medium">No services listed yet</p>
          <p className="max-w-sm text-xs text-muted-foreground">
            Transport, storage, wholesale, and delivery providers can submit the first service.
          </p>
          <SubmitServiceButton />
        </div>
      )}

      <AdSlot placement="providers-mid" variant="card" className="md:col-span-2" />
    </div>
  );
}
