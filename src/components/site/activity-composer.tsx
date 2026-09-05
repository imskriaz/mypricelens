"use client";

import { MessageSquarePlus, Store } from "lucide-react";
import { useUiModal } from "@/components/site/modal-store";
import type { ActivityActor } from "@/lib/activity-social";
import { useSelectedActivityActor } from "@/components/site/social-identity-store";
import { SocialIdentityPicker } from "@/components/site/social-identity-picker";

export function ActivityComposer({
  countrySlug,
  actors,
}: {
  countrySlug: string;
  actors: ActivityActor[];
}) {
  const { openUiModal } = useUiModal();
  const actor = useSelectedActivityActor(countrySlug, actors);
  const open = (tab: "update" | "provider" = "update") => openUiModal("community-post", { country: countrySlug, page: `/${countrySlug}/activity`, tab });

  return (
    <section className="rounded-2xl border bg-card p-3 shadow-sm" aria-label="Create a market update">
      <div className="flex items-center gap-2.5">
        {actors.length ? <SocialIdentityPicker countrySlug={countrySlug} actors={actors} label="Posting as" compact className="shrink-0 px-1" /> : <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-lg" aria-hidden>👋</span>}
        <button
          type="button"
          onClick={() => open("update")}
          className="min-h-10 flex-1 rounded-full bg-muted/70 px-4 text-left text-[13px] text-muted-foreground transition-[background-color,color] hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {actor ? `Post as ${actor.name}…` : "Share a market update…"}
        </button>
      </div>
      <div className="mt-2 grid grid-cols-2 border-t pt-2">
        {[
          { icon: MessageSquarePlus, label: "Status update", tab: "update" as const },
          { icon: Store, label: "Shop / provider", tab: "provider" as const },
        ].map(({ icon: Icon, label, tab }) => (
          <button key={label} type="button" onClick={() => open(tab)} className="flex min-h-11 items-center justify-center gap-1.5 rounded-lg text-[11px] font-semibold text-muted-foreground hover:bg-accent hover:text-foreground">
            <Icon className="size-3.5 text-primary" /> {label}
          </button>
        ))}
      </div>
    </section>
  );
}
