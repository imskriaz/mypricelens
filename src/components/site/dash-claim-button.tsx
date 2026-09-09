"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

/** Submit an ownership claim. Dashboard access follows the approved shop record. */
export function DashClaimButton({ shopId }: { shopId: string }) {
  const router = useRouter();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);

  const claim = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/dash", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "claimShop", shopId }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed");
      toast({ title: "Claim submitted", description: "An admin will verify the shop before owner access is granted." });
      router.refresh();
    } catch (err) {
      toast({ title: "Could not claim", description: (err as Error).message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      onClick={claim}
      disabled={busy}
      className="flex shrink-0 items-center gap-1 rounded-full bg-primary px-3 py-1.5 text-[11px] font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
    >
      {busy ? <Loader2 className="size-3 animate-spin" /> : <Plus className="size-3" />} Claim
    </button>
  );
}
