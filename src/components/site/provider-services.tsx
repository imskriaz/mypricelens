"use client";

// ProviderServices — service cards on a provider's public page with the
// "Request service" action (opens the shared modal).
import { Wrench, MapPin, BadgeCheck, Plus, Loader2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useUiModal } from "./modal-store";
import { fmtMoney } from "@/lib/format";
import { useAuthModal } from "./auth-store";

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
  provider: { kind: "SHOP" | "PROVIDER"; id: string; slug: string; name: string; verified?: boolean } | null;
  requests: number;
  createdAt: string;
};

export function ProviderServices({
  services,
  countrySlug,
  currencySymbol,
}: {
  services: ServiceCard[];
  countrySlug: string;
  currencySymbol?: string;
}) {
  const { openUiModal } = useUiModal();
  const { openAuth } = useAuthModal();
  const [busy, setBusy] = useState(false);
  void busy;
  void setBusy;
  void openAuth;

  if (!services.length) {
    return (
      <div className="flex flex-col items-center gap-2.5 rounded-xl border border-dashed py-10 text-center">
        <Wrench className="size-7 text-muted-foreground" />
        <p className="text-sm font-medium">No services listed yet</p>
        <p className="max-w-sm text-xs leading-relaxed text-muted-foreground">
          Owners list what they offer — rates, coverage, minimums. Ask for something specific with a request.
        </p>
        <Button
          size="sm"
          variant="outline"
          className="rounded-full"
          onClick={() => openUiModal("support", { page: `/${countrySlug}/community/shops` })}
        >
          <Plus className="mr-1 size-3.5" /> Contact the team about this provider
        </Button>
        <p className="text-[10px] text-muted-foreground">
          (Owners list services with rates; our team can connect you in the meantime.)
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {services.map((s) => (
        <div key={s.id} className="rounded-xl border bg-card p-3.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="flex items-center gap-2 text-[14px] font-bold leading-snug">
                <span aria-hidden className="text-base">{s.emoji}</span> {s.title}
              </p>
              {s.description ? (
                <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">{s.description}</p>
              ) : null}
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                {s.area ? (
                  <span className="flex items-center gap-1"><MapPin className="size-3" /> {s.area}</span>
                ) : null}
                {s.minOrder ? <span className="rounded-full bg-muted px-1.5 py-0.5 font-medium">min {s.minOrder}</span> : null}
                <span className="rounded-full bg-muted px-1.5 py-0.5 font-medium">{s.unit}</span>
              </div>
            </div>
            <div className="shrink-0 text-right">
              {s.rate != null && s.rate > 0 ? (
                <p className="text-[16px] font-bold tabular-nums text-primary">{fmtMoney(s.rate!, { currencySymbol: currencySymbol ?? "৳" })}</p>
              ) : (
                <p className="text-[13px] font-semibold text-muted-foreground">{s.rateNote ?? "on request"}</p>
              )}
              <button
                onClick={() =>
                  openUiModal("service-request", {
                    service: { id: s.id, title: s.title, providerName: s.provider?.name ?? undefined, unit: s.unit },
                  })
                }
                className="mt-1.5 rounded-full bg-primary px-3 py-1 text-[11px] font-semibold text-primary-foreground hover:opacity-90"
              >
                Request this service
              </button>
            </div>
          </div>
        </div>
      ))}
      <p className="pt-1 text-center text-[11px] text-muted-foreground">
        <BadgeCheck className="mr-1 inline size-3 text-primary" />
        Requests go straight to the provider — they reply by email. Also listed in the{" "}
        <Link href={`/${countrySlug}/marketplace/services`} className="font-semibold text-primary hover:underline">
          Market services tab
        </Link>
        .
      </p>
    </div>
  );
}
