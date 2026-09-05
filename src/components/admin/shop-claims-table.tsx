"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

export function ShopClaimsTable({ claims }: { claims: { id: string; shopId: string; shopName: string; userName: string; userEmail: string; createdAt: string }[] }) {
  const router = useRouter(); const { toast } = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [pendingRejection, setPendingRejection] = useState<typeof claims[number] | null>(null);
  const act = async (claim: typeof claims[number], action: "approveClaim" | "rejectClaim") => {
    setBusy(claim.id);
    try {
      const res = await fetch(`/api/admin/shops/${claim.shopId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ action }) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Could not update the claim");
      toast({ title: action === "approveClaim" ? "Claim approved" : "Claim rejected" });
      if (action === "rejectClaim") setPendingRejection(null);
      router.refresh();
    } catch (error) {
      toast({ title: "Claim update failed", description: error instanceof Error ? error.message : "Try again.", variant: "destructive" });
    } finally {
      setBusy(null);
    }
  };
  if (!claims.length) return <p className="rounded-xl border border-dashed p-5 text-sm text-muted-foreground">No pending shop claims.</p>;
  return (
    <>
      <div className="space-y-2">
        {claims.map((c) => (
          <div key={c.id} className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-3">
            <div className="min-w-0 flex-[1_1_14rem]">
              <p className="text-sm font-semibold">{c.shopName}</p>
              <p className="break-words text-xs text-muted-foreground">
                {c.userName} · {c.userEmail} · {new Date(c.createdAt).toLocaleDateString()}
              </p>
            </div>
            <div className="flex shrink-0 gap-2">
              <Button type="button" size="sm" className="rounded-full" disabled={busy !== null} onClick={() => act(c, "approveClaim")}>Approve</Button>
              <Button type="button" size="sm" variant="outline" className="rounded-full" disabled={busy !== null} onClick={() => setPendingRejection(c)}>Reject</Button>
            </div>
          </div>
        ))}
      </div>
      <ConfirmDialog
        open={pendingRejection !== null}
        onOpenChange={(open) => !open && setPendingRejection(null)}
        title="Reject ownership claim?"
        description={`${pendingRejection?.userName ?? "This user"} will not receive ownership of ${pendingRejection?.shopName ?? "this shop"}.`}
        confirmLabel="Reject claim"
        onConfirm={() => pendingRejection ? act(pendingRejection, "rejectClaim") : undefined}
        busy={pendingRejection ? busy === pendingRejection.id : false}
      />
    </>
  );
}
