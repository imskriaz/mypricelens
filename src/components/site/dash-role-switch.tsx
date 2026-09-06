"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Store, Wheat, UserRound, ShieldCheck } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

// Claim an unowned shop from /me/dashboard (self-service link for shop owners)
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

const ROLE_META = [
  { value: "USER", label: "Shopper", icon: UserRound, hint: "report prices, watch items, cart" },
  { value: "SHOP_OWNER", label: "Shop owner", icon: Store, hint: "run a shop — compare prices and manage listings" },
  { value: "PRODUCER", label: "Producer", icon: Wheat, hint: "list supply & take bids in the Market" },
  { value: "ADMIN", label: "Admin", icon: ShieldCheck, hint: "team tools" },
] as const;

// Multi-role switcher — the SAME user can be a customer, admin and shop
// owner. Granted roles are switchable (active role changes instantly);
// missing roles can be self-granted (shop owner / producer; ADMIN only via
// the users console).
export function DashRoleSwitch({
  currentRole,
  grantedRoles,
  showGrant = true,
}: {
  currentRole: string;
  grantedRoles?: string[];
  showGrant?: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [role, setRole] = useState(currentRole);
  const [roles, setRoles] = useState<string[]>(grantedRoles ?? [currentRole]);
  const [busy, setBusy] = useState<string | null>(null);

  const call = async (body: Record<string, string>) => {
    const res = await fetch("/api/me", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error ?? "Failed");
    router.refresh();
    return json;
  };

  const change = async (value: string) => {
    setBusy(value);
    try {
      await call({ role: value });
      setRole(value);
      toast({
        title: `Active role: ${ROLE_META.find((r) => r.value === value)?.label ?? value}`,
        description:
          value === "SHOP_OWNER"
            ? "Your shop tools are in the Shop dashboard tab — price comparisons, connections, and services."
            : value === "PRODUCER"
              ? "List supply in any country's Market."
              : value === "ADMIN"
                ? "Team tools are available from your profile menu."
                : "Back to shopping.",
      });
    } catch (err) {
      toast({ title: "Could not switch", description: (err as Error).message, variant: "destructive" });
    } finally {
      setBusy(null);
    }
  };

  const grant = async (value: string) => {
    setBusy("grant:" + value);
    try {
      await call({ grant: value });
      setRoles((r) => [...new Set([...r, value])]);
      setRole(value);
      toast({
        title: "Role added to your account",
        description: `${ROLE_META.find((r) => r.value === value)?.label} is now one of your roles — switch anytime.`,
      });
    } catch (err) {
      toast({ title: "Could not add", description: (err as Error).message, variant: "destructive" });
    } finally {
      setBusy(null);
    }
  };

  const granted = new Set(roles);

  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Account roles">
      {ROLE_META.filter((r) => granted.has(r.value)).map((r) => (
        <button
          key={r.value}
          onClick={() => change(r.value)}
          disabled={busy != null || role === r.value}
          title={r.hint}
          className={cn(
            "flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold",
            role === r.value ? "border-primary bg-primary text-primary-foreground" : "bg-card text-muted-foreground hover:bg-accent",
            busy === r.value && "opacity-60"
          )}
        >
          {busy === r.value ? <Loader2 className="size-3 animate-spin" /> : <r.icon className="size-3" />}
          <span className="hidden sm:inline">{r.label}</span>
          {granted.size > 1 && role === r.value ? (
            <span className="hidden rounded-full bg-primary-foreground/20 px-1 text-[9px] font-bold uppercase md:inline">active</span>
          ) : null}
        </button>
      ))}
      {showGrant
        ? ROLE_META.filter((r) => !granted.has(r.value) && r.value !== "ADMIN").map((r) => (
            <button
              key={r.value}
              onClick={() => grant(r.value)}
              disabled={busy != null}
              title={r.hint}
              className="flex items-center gap-1.5 rounded-full border border-dashed px-3 py-1.5 text-[11px] font-semibold text-muted-foreground hover:bg-accent"
            >
              {busy === "grant:" + r.value ? <Loader2 className="size-3 animate-spin" /> : <Plus className="size-3" />}
              <span className="hidden sm:inline">Become a {r.label.toLowerCase()}</span>
              <span className="sm:hidden">{r.label}</span>
            </button>
          ))
        : null}
    </div>
  );
}
