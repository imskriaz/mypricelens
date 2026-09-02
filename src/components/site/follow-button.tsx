"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { UserRoundPlus, UserCheck, Loader2 } from "lucide-react";
import { useAuthModal } from "./auth-store";
import { cn } from "@/lib/utils";

export function FollowButton({ handle, initialFollowing }: { handle: string; initialFollowing: boolean }) {
  const router = useRouter();
  const { openAuth } = useAuthModal();
  const [following, setFollowing] = useState(initialFollowing);
  const [busy, setBusy] = useState(false);

  const toggle = async () => {
    setBusy(true);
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
        setFollowing(json.following);
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      onClick={toggle}
      disabled={busy}
      className={cn(
        "flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-semibold transition-colors",
        following ? "bg-primary text-primary-foreground hover:opacity-90" : "border bg-card hover:bg-accent"
      )}
    >
      {busy ? <Loader2 className="size-3.5 animate-spin" /> : following ? <UserCheck className="size-3.5" /> : <UserRoundPlus className="size-3.5" />}
      {following ? "Following" : "Follow"}
    </button>
  );
}
