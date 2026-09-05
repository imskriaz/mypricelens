"use client";

import { Check, ChevronDown } from "lucide-react";
import type { ActivityActor } from "@/lib/activity-social";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { activityActorKey, useSelectedActivityActor, useSocialIdentity } from "./social-identity-store";
import { cn } from "@/lib/utils";

export function SocialIdentityPicker({
  countrySlug,
  actors,
  label = "Commenting as",
  className,
  compact = false,
}: {
  countrySlug: string;
  actors: ActivityActor[];
  label?: string;
  className?: string;
  compact?: boolean;
}) {
  const selected = useSelectedActivityActor(countrySlug, actors);
  const select = useSocialIdentity((state) => state.select);
  if (!selected) return null;

  const identity = (
    <>
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-base" aria-hidden>{selected.emoji}</span>
      {!compact ? (
        <span className="min-w-0">
          <span className="block text-[10px] leading-tight text-muted-foreground">{label}</span>
          <span className="block max-w-40 truncate text-xs font-semibold">{selected.name}</span>
        </span>
      ) : null}
      {actors.length > 1 ? <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" /> : null}
    </>
  );

  if (actors.length === 1) {
    return <div className={cn("flex min-h-11 items-center gap-2 rounded-xl px-2", className)} aria-label={`${label}: ${selected.name}`}>{identity}</div>;
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className={cn("flex min-h-11 items-center gap-2 rounded-xl px-2 text-left hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", className)} aria-label={`${label}: ${selected.name}. Switch profile`}>
          {identity}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
          <DropdownMenuLabel className="text-[10px] uppercase tracking-wide text-muted-foreground">Choose how you appear</DropdownMenuLabel>
          {actors.map((actor) => (
            <DropdownMenuItem key={activityActorKey(actor)} onSelect={() => select(countrySlug, actor)} className="gap-2">
              <span className="flex size-8 items-center justify-center rounded-full bg-muted text-base" aria-hidden>{actor.emoji}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-semibold">{actor.name}</span>
                <span className="block text-[10px] capitalize text-muted-foreground">{actor.type.toLowerCase()}{actor.countrySlug ? ` · ${actor.countrySlug.toUpperCase()}` : ""}</span>
              </span>
              {activityActorKey(selected) === activityActorKey(actor) ? <Check className="size-3.5 text-primary" aria-label="Selected" /> : null}
            </DropdownMenuItem>
          ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
