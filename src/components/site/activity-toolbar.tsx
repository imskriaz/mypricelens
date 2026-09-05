"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Newspaper, Radio, SlidersHorizontal, Star } from "lucide-react";
import { IconRail } from "@/components/site/icon-rail";

const ALL_FILTERS = [
  ["all", "All activity"], ["price", "Provider prices"], ["report", "Community reports"],
  ["comment", "Comments"], ["post", "Status updates"], ["article", "Articles"], ["product", "Products"],
  ["provider", "Providers"], ["service", "Services"], ["offer", "Offers"],
] as const;

const VIEW_KINDS: Record<string, readonly string[]> = {
  pulse: ALL_FILTERS.map(([value]) => value),
  news: ["all", "price", "product", "provider", "service", "offer"],
  reviews: ["all", "report", "comment"],
};

export function ActivityToolbar({ countrySlug, view, kind }: { countrySlug: string; view: string; kind: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const setKind = (next: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (next === "all") params.delete("kind"); else params.set("kind", next);
    router.push(`/${countrySlug}/activity${params.size ? `?${params}` : ""}`, { scroll: false });
  };
  const filters = ALL_FILTERS.filter(([value]) => (VIEW_KINDS[view] ?? VIEW_KINDS.pulse).includes(value));
  const href = (nextView: string) => {
    const keepKind = kind !== "all" && (VIEW_KINDS[nextView] ?? VIEW_KINDS.pulse).includes(kind);
    return `/${countrySlug}/activity?view=${nextView}${keepKind ? `&kind=${encodeURIComponent(kind)}` : ""}`;
  };

  return (
    <div data-page-tabs className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
      <div className="pl-scroll min-w-0 overflow-x-auto pb-1">
        <IconRail
          label="Activity views"
          active={view}
          items={[
            { value: "pulse", label: "Pulse", href: href("pulse"), icon: <Radio className="size-4 shrink-0" aria-hidden /> },
            { value: "news", label: "News", href: href("news"), icon: <Newspaper className="size-4 shrink-0" aria-hidden /> },
            { value: "reviews", label: "Reviews", href: href("reviews"), icon: <Star className="size-4 shrink-0" aria-hidden /> },
          ]}
        />
      </div>
      <label className="flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border bg-card px-2.5 text-[11px] font-semibold text-muted-foreground shadow-sm">
        <SlidersHorizontal className="size-3.5 text-primary" aria-hidden />
        <span className="sr-only sm:not-sr-only">Filter</span>
        <select
          value={kind}
          onChange={(event) => setKind(event.target.value)}
          className="max-w-32 bg-transparent text-foreground outline-none"
          aria-label="Filter activity type"
        >
          {filters.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
    </div>
  );
}
