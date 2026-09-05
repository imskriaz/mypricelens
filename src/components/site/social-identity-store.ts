"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { ActivityActor } from "@/lib/activity-social";

type SocialIdentityState = {
  selectedKey: string | null;
  select: (countrySlug: string, actor: ActivityActor) => void;
  clear: () => void;
};

export const activityActorKey = (actor: Pick<ActivityActor, "type" | "id">) => `${actor.type}:${actor.id}`;

export const useSocialIdentity = create<SocialIdentityState>()(
  persist(
    (set) => ({
      selectedKey: null,
      select: (_countrySlug, actor) => set({ selectedKey: activityActorKey(actor) }),
      clear: () => set({ selectedKey: null }),
    }),
    {
      name: "pricelens-social-identity-v2",
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ selectedKey: state.selectedKey }),
    },
  ),
);

export function useSelectedActivityActor(countrySlug: string, actors: ActivityActor[]) {
  void countrySlug;
  const selectedKey = useSocialIdentity((state) => state.selectedKey);
  return actors.find((actor) => activityActorKey(actor) === selectedKey) ?? actors[0] ?? null;
}
