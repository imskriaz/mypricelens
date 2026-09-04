"use client";

// CommunityGrid — member cards with trust badges + follow buttons.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { BadgeCheck, Package, UserRoundPlus, UserCheck } from "lucide-react";
import Link from "next/link";
import { useAuthModal } from "./auth-store";
import { cn } from "@/lib/utils";

export type Member = {
  id: string;
  handle: string | null;
  name: string;
  avatarEmoji: string;
  bio: string | null;
  reportCount: number;
  listedCount: number;
  followers: number;
  trust: { level: string; score: number } | null;
  countrySlugs: string[];
  viewerFollows?: boolean;
};

const LEVEL_STYLE: Record<string, string> = {
  TOP: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300",
  TRUSTED: "bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300",
  ACTIVE: "bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300",
  NEW: "bg-muted text-muted-foreground",
};

export function CommunityGrid({ members, countrySlug }: { members: Member[]; countrySlug: string }) {
  const router = useRouter();
  const { openAuth } = useAuthModal();
  const [followed, setFollowed] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(members.filter((m) => m.handle).map((m) => [m.handle!, !!m.viewerFollows]))
  );
  const [busy, setBusy] = useState<string | null>(null);

  const toggleFollow = async (handle: string | null) => {
    if (!handle) return;
    setBusy(handle);
    try {
      const res = await fetch("/api/follow", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ handle }),
      });
      if (res.status === 401) {
        openAuth({ mode: "login", intent: "to follow members" });
        return;
      }
      const json = await res.json();
      if (res.ok) {
        setFollowed((f) => ({ ...f, [handle]: json.following }));
        router.refresh();
      }
    } finally {
      setBusy(null);
    }
  };

  if (!members.length) {
    return (
      <div className="flex flex-col items-center gap-2.5 rounded-xl border border-dashed py-12 text-center">
        <UserRoundPlus className="size-8 text-muted-foreground" />
        <p className="text-sm font-medium">No members match</p>
        <p className="max-w-sm text-xs text-muted-foreground">
          Report a price on any product page — your public profile appears here with a trust badge.
        </p>
      </div>
    );
  }

  return (
    <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
      {members.map((m) => {
        const isFollowing = followed[m.handle ?? ""] ?? false;
        return (
          <div key={m.id} className="flex flex-col gap-2.5 rounded-xl border bg-card p-3.5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 items-start gap-2.5">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-xl" aria-hidden>
                  {m.avatarEmoji}
                </span>
                <div className="min-w-0">
                  {m.handle ? (
                    <Link href={`/u/${m.handle}`} className="block truncate text-[14px] font-bold hover:text-primary">
                      {m.name}
                    </Link>
                  ) : (
                    <p className="truncate text-[14px] font-bold">{m.name}</p>
                  )}
                  <p className="truncate text-[11px] text-muted-foreground">@{m.handle ?? "member"}</p>
                  {m.trust ? (
                    <span className={cn("mt-1 inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase", LEVEL_STYLE[m.trust.level] ?? LEVEL_STYLE.NEW)}>
                      <BadgeCheck className="size-2.5" /> {m.trust.level}
                    </span>
                  ) : null}
                </div>
              </div>
              {m.handle ? (
                <button
                  onClick={() => toggleFollow(m.handle)}
                  disabled={busy === m.handle}
                  className={cn(
                    "flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors",
                    isFollowing
                      ? "border-primary bg-primary text-primary-foreground"
                      : "bg-card hover:bg-accent"
                  )}
                >
                  {isFollowing ? <UserCheck className="size-3" /> : <UserRoundPlus className="size-3" />}
                  {isFollowing ? "Following" : "Follow"}
                </button>
              ) : null}
            </div>
            {m.bio ? <p className="line-clamp-2 text-[12px] leading-relaxed text-muted-foreground">{m.bio}</p> : null}
            <div className="mt-auto flex items-center gap-3 text-[11px] font-medium text-muted-foreground">
              <span>📄 {m.reportCount} reports</span>
              {m.listedCount > 0 ? (
                <span className="flex items-center gap-0.5"><Package className="size-3" /> {m.listedCount} listed</span>
              ) : null}
              <span className="ml-auto">👥 {m.followers}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
