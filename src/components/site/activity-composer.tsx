"use client";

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
  const open = () => openUiModal("community-post", { country: countrySlug, page: `/${countrySlug}/activity`, tab: "update" });

  return (
    <section className="rounded-2xl border bg-card p-3 shadow-sm" aria-label="Create a market update">
      <div className="flex items-center gap-2.5">
        {actors.length ? <SocialIdentityPicker countrySlug={countrySlug} actors={actors} label="Posting as" compact className="shrink-0 px-1" /> : <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-lg" aria-hidden>👋</span>}
        <button
          type="button"
          onClick={open}
          className="min-h-10 flex-1 rounded-full bg-muted/70 px-4 text-left text-[13px] text-muted-foreground transition-[background-color,color] hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {actor ? `Post as ${actor.name}…` : "Share a market update…"}
        </button>
      </div>
    </section>
  );
}
