"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BadgeCheck, HandMetal, Loader2, ShieldQuestion } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useAuthModal } from "./auth-store";
import { cn } from "@/lib/utils";

// Claim a provider directory listing (manufacturers, cold storage,
// distributors…). Signed-in only — guests get the passwordless modal.
// On success the claim is PENDING for admin review and a PARTNERSHIP ticket
// opens automatically (see /api/providers/claim).
export function ClaimButton({
  providerId,
  providerName,
  signedIn,
  claimStatus,
  claimedBy,
}: {
  providerId: string;
  providerName: string;
  signedIn: boolean;
  claimStatus: string | null;
  claimedBy: string | null;
}) {
  const { toast } = useToast();
  const { openAuth } = useAuthModal();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  if (claimStatus === "APPROVED") {
    return (
      <span
        className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
        title={claimedBy ? `Claimed by ${claimedBy} — verified by staff` : "Claimed & verified"}
      >
        <BadgeCheck className="size-3" /> claimed
      </span>
    );
  }
  if (claimStatus === "PENDING") {
    return (
      <span
        className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
        title="A claim for this listing is under review by staff"
      >
        <ShieldQuestion className="size-3" /> claim pending
      </span>
    );
  }

  const claim = async () => {
    if (!signedIn) {
      openAuth({ mode: "login", intent: `claim ${providerName}` });
      toast({
        title: "Sign in to claim a listing",
        description: "One email code — no password. Your claim is then reviewed by staff.",
      });
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/providers/claim", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ providerId }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed");
      toast({
        title: "Claim submitted",
        description: "Staff verify the contact email, then the listing shows as claimed. A ticket with your claim was opened — check Support.",
      });
      router.refresh();
    } catch (err) {
      toast({ title: "Could not submit claim", description: (err as Error).message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      onClick={claim}
      disabled={busy}
      className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-50"
      title={`Claim "${providerName}" — for owners/operators of this business`}
    >
      {busy ? <Loader2 className="size-3 animate-spin" /> : <HandMetal className="size-3" />}
      claim listing
    </button>
  );
}

export function VerifiedBadge() {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold uppercase text-sky-700 dark:bg-sky-950/60 dark:text-sky-300"
      title="Details verified by the MyPriceLens team"
    >
      <BadgeCheck className="size-3" /> verified
    </span>
  );
}
