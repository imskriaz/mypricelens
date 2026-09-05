"use client";

import { useState } from "react";
import { Loader2, MapPin, Send, ShoppingCart, Store } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { fmtMoney } from "@/lib/format";
import { GuestFields, OtpInlineChallenge, emptyGuest, type GuestState } from "./guest-fields";

type ShopOption = { id: string; name: string };

// Community price report form — tabbed price posting.
//   "In-store" tab → store name + location are FREE-TEXT, both OPTIONAL
//   "Online" tab   → pick a tracked provider shop
// One common submit handler; guests confirm email ownership with a
// passwordless code before the report and account are created.
export function ReportPriceForm({
  productId,
  productSlug,
  countrySlug,
  currencySymbol,
  shops,
  signedIn,
  lastConsensus,
}: {
  productId: string;
  productSlug: string;
  countrySlug: string;
  currencySymbol: string;
  shops: ShopOption[];
  signedIn: boolean;
  lastConsensus: number | null;
}) {
  const { toast } = useToast();
  const [price, setPrice] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [guest, setGuest] = useState<GuestState>(emptyGuest);
  const [tab, setTab] = useState<string>("store");
  // in-store (free text, optional)
  const [storeName, setStoreName] = useState("");
  const [location, setLocation] = useState("");
  // online
  const [shopId, setShopId] = useState<string>(shops[0]?.id ?? "none");
  // OTP challenge state for guest email confirmation.
  const [otp, setOtp] = useState<{ email: string; devCode: string | null; code: string } | null>(null);

  const payloadFor = () => {
    const value = Number(price);
    const body: Record<string, unknown> = {
      productId,
      price: value,
      channel: tab,
      note: note.trim() || null,
      ...(signedIn ? {} : otp ? { name: guest.name, email: otp.email, phone: guest.phone } : guest),
    };
    if (tab === "store") {
      body.storeName = storeName.trim() || null;
      body.location = location.trim() || null;
    } else {
      body.shopId = shopId === "none" ? null : shopId;
    }
    return { value, body };
  };

  // one common handler for both channels — data fetching differs per website,
  // submissions don't have to.
  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const { value, body } = payloadFor();
    if (!value || value <= 0) {
      toast({ title: "Enter a valid price", variant: "destructive" });
      return;
    }
    if (tab === "online" && shops.length === 0) {
      toast({ title: "No tracked shops yet", description: "Use the In-store tab to report a local price.", variant: "destructive" });
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();

      // passwordless email challenge, then retry as the verified user
      if (json.otpRequired) {
        setOtp({ email: json.email, devCode: json.devCode ?? null, code: "" });
        toast({ title: "Confirm your email", description: json.devCode ? `Demo account development code: ${json.devCode}` : "We sent a one-time code — enter it to finish your report." });
        return;
      }
      if (!res.ok) throw new Error(json.error ?? "Failed");

      toast({
        title: json.accountCreated ? "Price reported — account confirmed!" : "Price reported — thank you!",
        description: json.accountCreated
          ? `We signed you in as ${guest.email}. ${fmtMoney(value, { currencySymbol })} joined the community pool (kept separate from provider snapshots).`
          : `${fmtMoney(value, { currencySymbol })} added to the community pool (kept separate from provider snapshots).`,
      });
      setPrice("");
      setNote("");
      setStoreName("");
      setLocation("");
      setGuest(emptyGuest);
      setOtp(null);
      // full reload so guests see their signed-in header state and fresh consensus
      window.location.reload();
    } catch (err) {
      toast({ title: "Could not submit", description: (err as Error).message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  // verify the one-time code, then re-submit the report signed-in
  const verifyOtp = async () => {
    if (!otp || otp.code.length !== 6) return;
    setBusy(true);
    try {
      const res = await fetch("/api/auth/otp/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: otp.email, code: otp.code }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed");
      setOtp(null);
      await submit();
    } catch (err) {
      toast({ title: "Code didn't match", description: (err as Error).message, variant: "destructive" });
      setOtp((o) => (o ? { ...o, code: "" } : o));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3 rounded-xl border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold">Report the price you paid</p>
        {lastConsensus != null ? (
          <span className="text-[11px] text-muted-foreground">current consensus {fmtMoney(lastConsensus, { currencySymbol })}</span>
        ) : null}
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="grid h-9 w-full grid-cols-2 rounded-full p-1">
          <TabsTrigger value="store" className="rounded-full text-xs font-medium data-[state=active]:shadow-sm">
            <Store className="mr-1.5 size-3.5" /> In-store
          </TabsTrigger>
          <TabsTrigger value="online" className="rounded-full text-xs font-medium data-[state=active]:shadow-sm">
            <ShoppingCart className="mr-1.5 size-3.5" /> Online
          </TabsTrigger>
        </TabsList>

        <TabsContent value="store" className="mt-3 space-y-0">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="rp-store">
                Store / shop name <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <div className="relative">
                <Store className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="rp-store"
                  className="pl-8"
                  placeholder="e.g. Karwan Bazar corner shop"
                  value={storeName}
                  onChange={(e) => setStoreName(e.target.value)}
                  maxLength={80}
                />
              </div>
              <p className="text-[10px] text-muted-foreground">Any shop, market or supermarket — typed by you.</p>
            </div>
            <div className="space-y-1">
              <Label htmlFor="rp-loc">
                Location / area <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <div className="relative">
                <MapPin className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="rp-loc"
                  className="pl-8"
                  placeholder="e.g. Farmgate, Dhaka"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  maxLength={120}
                />
              </div>
              <p className="text-[10px] text-muted-foreground">Helps others find the deal near them.</p>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="online" className="mt-3 space-y-0">
          <div className="space-y-1">
            <Label htmlFor="rp-shop">Which website / shop?</Label>
            <Select value={shopId} onValueChange={setShopId}>
              <SelectTrigger id="rp-shop" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Other / not listed</SelectItem>
                {shops.map((s) => (
                  <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-[10px] text-muted-foreground">
              Verified provider mappings can publish snapshots — your report still lives in the separate community pool.
            </p>
          </div>
        </TabsContent>
      </Tabs>

      <div className="space-y-1">
        <Label htmlFor="rp-price">Price you paid ({currencySymbol}) *</Label>
        <Input
          id="rp-price"
          type="number"
          min="1"
          step="0.5"
          inputMode="decimal"
          placeholder="e.g. 145"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          required
        />
      </div>

      {/* Note: full-width row */}
      <div className="space-y-1">
        <Label htmlFor="rp-note">
          Note <span className="font-normal text-muted-foreground">(optional)</span>
        </Label>
        <Textarea
          id="rp-note"
          rows={1}
          placeholder="e.g. this morning, medium size, bargained from 150"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className="min-h-9"
          maxLength={200}
        />
      </div>

      {otp ? (
        <OtpInlineChallenge
          email={otp.email}
          code={otp.code}
          setCode={(v) => setOtp((o) => (o ? { ...o, code: v } : o))}
          busy={busy}
          onVerify={verifyOtp}
          onCancel={() => setOtp(null)}
          devCode={otp.devCode}
          idPrefix="rp-oc"
        />
      ) : !signedIn ? (
        <GuestFields guest={guest} setGuest={setGuest} idPrefix="rp" />
      ) : null}

      <Button type="submit" disabled={busy} className="rounded-full">
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Submit community price
      </Button>
      <p className="text-[11px] leading-relaxed text-muted-foreground">
        Your report joins the community pool only. The consensus (most frequent value) is computed from
        user reports — it never blends with provider snapshots.
      </p>
    </form>
  );
}
