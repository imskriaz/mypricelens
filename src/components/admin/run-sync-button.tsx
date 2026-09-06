"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

export function RunSyncButton({
  shopId,
  shopName,
  all,
  size = "sm",
  className,
}: {
  shopId?: string;
  shopName?: string;
  all?: boolean;
  size?: "sm" | "default";
  className?: string;
}) {
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();
  const router = useRouter();

  const run = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/sync", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(shopId ? { shopId } : {}),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Could not update prices");
      const r = json.results?.[0];
      toast({
        title: r?.published
          ? `Published ${shopName ?? "provider"} prices`
          : r?.mode === "simulation"
            ? `Completed private ${shopName ?? "provider"} test`
          : all
            ? `Completed ${json.results.length} shop run${json.results.length === 1 ? "" : "s"}`
            : `No prices published for ${shopName ?? "provider"}`,
        description: r
          ? `${r.status} — ${r.message}`
          : "No shops to update",
        variant: r?.status === "FAILED" ? "destructive" : undefined,
      });
      router.refresh();
    } catch (e) {
      toast({ title: "Could not update prices", description: (e as Error).message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button onClick={run} disabled={busy} size={size} variant="outline" className={cn("rounded-full", className)}>
      {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Play className="size-3.5" />}
      {all ? "Update all shops" : "Update now"}
    </Button>
  );
}
