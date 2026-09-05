"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, CheckCircle2, Globe2, Loader2, Plus, Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { CountryFlag } from "./country-flag";
import { OtpInlineChallenge } from "./guest-fields";
import { providerTypeMeta, type ProviderType } from "@/lib/provider-meta";
import { useUiModal } from "./modal-store";

type CountryOption = { slug: string; name: string; flag: string };
type CategoryOption = { slug: string; name: string; emoji: string };

const SITE_CATEGORIES = [
  { value: "grocery", label: "🛒 Grocery / bazar" },
  { value: "pharmacy", label: "💊 Pharmacy" },
  { value: "electronics", label: "🔌 Electronics" },
  { value: "general", label: "🏬 General marketplace" },
];

export function SubmitSourceForm({
  countries,
  defaultCountry,
  signedIn,
  providerType = "SHOP",
}: {
  countries: CountryOption[];
  defaultCountry: string;
  signedIn: boolean;
  providerType?: ProviderType;
}) {
  const { toast } = useToast();
  const { openUiModal } = useUiModal();
  const meta = providerTypeMeta(providerType);
  const isShop = providerType === "SHOP";
  const [form, setForm] = useState({
    submitterName: "",
    submitterEmail: "",
    submitterPhone: "",
    siteName: "",
    siteUrl: "",
    country: defaultCountry,
    siteCategory: "grocery",
    location: "",
    dataNotes: "",
    notes: "",
  });
  const [interests, setInterests] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [accountCreated, setAccountCreated] = useState(false);
  // OTP challenge for guest email ownership confirmation.
  const [otp, setOtp] = useState<{ email: string; devCode: string | null; code: string } | null>(null);
  // community-expandable category
  const [showNewCat, setShowNewCat] = useState(false);
  const [newCat, setNewCat] = useState({ name: "", emoji: "📦" });
  const [newCatBusy, setNewCatBusy] = useState(false);

  const chosenCountry = countries.find((c) => c.slug === form.country);
  const [cachedCats, setCachedCats] = useState<Record<string, CategoryOption[]>>({});
  const [extraCats, setExtraCats] = useState<CategoryOption[]>([]);
  const categories: CategoryOption[] = [
    ...(cachedCats[form.country] ?? []),
    ...extraCats.filter((x) => !cachedCats[form.country]?.some((y) => y.slug === x.slug)),
  ];

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!form.country || cachedCats[form.country]) return;
      try {
        const res = await fetch(`/api/country-meta?country=${form.country}`);
        const json = await res.json();
        if (cancelled) return;
        setCachedCats((prev) => ({ ...prev, [form.country]: json.categories ?? [] }));
        setInterests([]);
      } catch { /* ignore */ }
    })();
    return () => { cancelled = true; };
  }, [form.country, cachedCats]);

  const toggleInterest = (slug: string) => {
    setInterests((prev) => (prev.includes(slug) ? prev.filter((x) => x !== slug) : [...prev, slug]));
  };

  const addCategory = async () => {
    const name = newCat.name.trim();
    if (name.length < 2) {
      toast({ title: "Category name is too short", variant: "destructive" });
      return;
    }
    setNewCatBusy(true);
    try {
      const res = await fetch("/api/categories", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ countrySlug: form.country, name, emoji: newCat.emoji }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed");
      setExtraCats((prev) => (prev.some((x) => x.slug === json.category.slug) ? prev : [...prev, json.category]));
      setInterests((prev) => (prev.includes(json.category.slug) ? prev : [...prev, json.category.slug]));
      setNewCat({ name: "", emoji: "📦" });
      setShowNewCat(false);
      toast({ title: json.message ?? "Category added" });
    } catch (err) {
      toast({ title: "Could not add category", description: (err as Error).message, variant: "destructive" });
    } finally {
      setNewCatBusy(false);
    }
  };

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setBusy(true);
    try {
      const res = await fetch("/api/source-submissions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...form, providerType, categoriesCsv: interests.join(", ") }),
      });
      const json = await res.json();
      if (json.otpRequired) {
        setOtp({ email: json.email, devCode: json.devCode ?? null, code: "" });
        toast({ title: "Confirm your email", description: json.devCode ? `Local development code: ${json.devCode}` : "We sent a one-time code — enter it to finish your submission." });
        return;
      }
      if (!res.ok) throw new Error(json.error ?? "Failed");
      setDone(json.id);
      setAccountCreated(Boolean(json.accountCreated));
      toast({
        title: json.accountCreated ? "Submission received — account confirmed!" : "Submission received!",
        description: json.accountCreated
          ? `We signed you in as ${form.submitterEmail}. An admin will review the source.`
          : "An admin will review it — status is visible in the admin console.",
      });
    } catch (err) {
      toast({ title: "Could not submit", description: (err as Error).message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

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

  if (done) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-2xl border p-8 text-center">
        <CheckCircle2 className="size-10 text-emerald-600" />
        <h2 className="text-lg font-bold">Thank you — {meta.label} submitted for review</h2>
        <p className="max-w-md text-sm leading-relaxed text-muted-foreground">
          {isShop ? (
            <>
              Our admins verify that the site shows prices publicly, then set up a sync adapter.
              Once approved, it joins the daily snapshot rotation with deterministic product matching —
              no duplicate products, ever.
            </>
          ) : (
            <>
              Our admins verify the details, then the {meta.label} goes live on the{" "}
              <Link href={`/${defaultCountry}/community`} className="font-medium text-primary hover:underline">Providers page</Link>{" "}
              under its tab — with a link back to their site.
            </>
          )}
        </p>
        <p className="text-[11px] text-muted-foreground">Reference: {done.slice(-8)}</p>
        {accountCreated ? (
          <p className="rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
            Your account was created and you&apos;re signed in — check{" "}
            <Link href="/me/activity" className="underline">My activity</Link> to track this submission.
          </p>
        ) : null}
        <div className="mt-2 flex flex-wrap justify-center gap-2">
          <Button asChild variant="outline" className="rounded-full">
            <Link href="/">Back home</Link>
          </Button>
          <Button type="button" className="rounded-full" onClick={() => setDone(null)}>
            Submit another
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      {/* submitter — identity comes from the session when signed in */}
      <fieldset className="space-y-3 rounded-2xl border p-4">
        <legend className="px-1 text-sm font-bold">1 · Your contact details</legend>
        {!signedIn ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="ss-name">Name <span className="font-normal text-muted-foreground">(optional)</span></Label>
              <Input id="ss-name" placeholder="e.g. Mahmud Hasan" value={form.submitterName} onChange={(e) => setForm({ ...form, submitterName: e.target.value })} autoComplete="name" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="ss-email">Email *</Label>
              <Input id="ss-email" type="email" placeholder="you@example.com" value={form.submitterEmail} onChange={(e) => setForm({ ...form, submitterEmail: e.target.value })} required autoComplete="email" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="ss-phone">
                Phone <span className="font-normal text-muted-foreground">(required only when creating an account)</span>
              </Label>
              <Input id="ss-phone" type="tel" placeholder="+880 1XXX-XXXXXX" value={form.submitterPhone} onChange={(e) => setForm({ ...form, submitterPhone: e.target.value })} autoComplete="tel" />
            </div>
          </div>
        ) : (
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            Filing under your signed-in account — admins can follow up through the site.
          </p>
        )}
        {!signedIn ? (
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            No account yet? One is created and you&apos;re signed in when you submit — no password needed.
          </p>
        ) : null}
        {otp ? (
          <OtpInlineChallenge
            email={otp.email}
            code={otp.code}
            setCode={(v) => setOtp((o) => (o ? { ...o, code: v } : o))}
            busy={busy}
            onVerify={verifyOtp}
            onCancel={() => setOtp(null)}
            devCode={otp.devCode}
            idPrefix="ss-oc"
          />
        ) : null}
      </fieldset>

      {/* the provider */}
      <fieldset className="space-y-3 rounded-2xl border p-4">
        <legend className="px-1 text-sm font-bold">2 · The {meta.label}</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="ss-site">{meta.siteNameLabel}</Label>
            <Input id="ss-site" placeholder={isShop ? "e.g. Kacha Bazar" : "e.g. PRAN Agro Ltd."} value={form.siteName} onChange={(e) => setForm({ ...form, siteName: e.target.value })} required />
          </div>
          <div className="space-y-1">
            <Label htmlFor="ss-url">
              Website URL {meta.urlRequired ? "*" : <span className="font-normal text-muted-foreground">(if they have one)</span>}
            </Label>
            <Input id="ss-url" type="url" placeholder="https://example.com" value={form.siteUrl} onChange={(e) => setForm({ ...form, siteUrl: e.target.value })} required={meta.urlRequired} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="ss-country">Country *</Label>
            <Select value={form.country} onValueChange={(v) => setForm({ ...form, country: v })}>
              <SelectTrigger id="ss-country" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                {countries.map((ct) => (
                  <SelectItem key={ct.slug} value={ct.slug}><CountryFlag flag={ct.flag} slug={ct.slug} /> {ct.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {meta.showSiteCategory ? (
            <div className="space-y-1">
              <Label htmlFor="ss-category">Type of website *</Label>
              <Select value={form.siteCategory} onValueChange={(v) => setForm({ ...form, siteCategory: v })}>
                <SelectTrigger id="ss-category" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {SITE_CATEGORIES.map((cat) => (
                    <SelectItem key={cat.value} value={cat.value}>{cat.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : (
            <div className="space-y-1">
              <Label htmlFor="ss-loc">Location <span className="font-normal text-muted-foreground">(city / area)</span></Label>
              <Input id="ss-loc" placeholder="e.g. Dhaka, Bangladesh" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} maxLength={120} />
            </div>
          )}
        </div>
        {!isShop ? (
          <p className="rounded-lg bg-muted/50 px-2.5 py-2 text-[11px] leading-relaxed text-muted-foreground">
            {meta.emoji} This lands in the <span className="font-semibold text-foreground">{providerType === "TRANSPORT" ? "Transport" : providerType === "MANUFACTURER" ? "Manufacturers" : "Wholesale & farms"}</span> tab of the Providers page after review. Shops with prices to track? <button type="button" onClick={() => openUiModal("submit-source", { type: "shop", page: window.location.pathname })} className="font-semibold text-primary hover:underline">Submit a shop instead</button>.
          </p>
        ) : null}
      </fieldset>

      {/* data */}
      <fieldset className="space-y-3 rounded-2xl border p-4">
        <legend className="px-1 text-sm font-bold">3 · {isShop ? "What should we track?" : "Tell us more"}</legend>
        {meta.showCategories ? (
        <div className="space-y-1">
          <Label>{isShop ? "Categories of interest" : "Product categories they deal in"} {isShop ? "" : "(optional)"} ({chosenCountry?.name ?? "country"})</Label>
          <div className="flex flex-wrap gap-1.5">
            {categories.map((cat) => (
              <button
                key={cat.slug}
                type="button"
                onClick={() => toggleInterest(cat.slug)}
                aria-pressed={interests.includes(cat.slug)}
                className={cn(
                  "flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium",
                  interests.includes(cat.slug) ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-accent"
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "flex size-3.5 items-center justify-center rounded-[4px] border",
                    interests.includes(cat.slug) ? "border-primary-foreground bg-primary-foreground text-primary" : "border-muted-foreground/50"
                  )}
                >
                  {interests.includes(cat.slug) ? <Check className="size-2.5" strokeWidth={3.5} /> : null}
                </span>
                {cat.emoji} {cat.name}
              </button>
            ))}
            {/* community-expandable category */}
            <button
              type="button"
              onClick={() => setShowNewCat((v) => !v)}
              className={cn(
                "flex items-center gap-1 rounded-full border border-dashed px-2.5 py-1 text-xs font-semibold",
                showNewCat ? "border-primary text-primary" : "border-primary/60 text-primary hover:bg-accent"
              )}
              aria-expanded={showNewCat}
            >
              {showNewCat ? <X className="size-3" /> : <Plus className="size-3" />} {showNewCat ? "cancel" : "Add category"}
            </button>
            {!categories.length ? <p className="text-xs text-muted-foreground">Loading categories…</p> : null}
          </div>
          {showNewCat ? (
            <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-dashed bg-muted/20 p-2.5">
              <Input
                className="max-w-xs"
                placeholder="New category name, e.g. Baby food"
                value={newCat.name}
                onChange={(e) => setNewCat({ ...newCat, name: e.target.value })}
                maxLength={40}
                aria-label="New category name"
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addCategory();
                  }
                }}
              />
              <div className="flex gap-1">
                {["📦", "🍼", "🥫", "🧊", "🌿", "🧴"].map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => setNewCat({ ...newCat, emoji: em })}
                    className={`flex size-8 items-center justify-center rounded-lg border text-sm ${newCat.emoji === em ? "border-primary bg-accent" : "bg-card hover:bg-accent"}`}
                    aria-label={`Icon ${em}`}
                  >
                    {em}
                  </button>
                ))}
              </div>
              <Button type="button" size="sm" variant="outline" className="rounded-full" onClick={addCategory} disabled={newCatBusy}>
                {newCatBusy ? <Loader2 className="size-3.5 animate-spin" /> : <Plus className="size-3.5" />} Add
              </Button>
              <p className="w-full text-[10px] text-muted-foreground">
                Categories are community-expandable — new ones go live after a quick admin review.
              </p>
            </div>
          ) : null}
        </div>
        ) : null}
        <div className="space-y-1">
          <Label htmlFor="ss-data">{meta.notesLabel}</Label>
          <Textarea
            id="ss-data"
            rows={2}
            placeholder={meta.notesPlaceholder}
            value={form.dataNotes}
            onChange={(e) => setForm({ ...form, dataNotes: e.target.value })}
            required
          />
          <p className="text-[11px] text-muted-foreground">
            {isShop
              ? "Sites must show prices publicly (no login-gated pricing). Mention where prices appear on the site."
              : "A sentence or two is plenty — the admin review just needs enough to verify the listing."}
          </p>
        </div>
        <div className="space-y-1">
          <Label htmlFor="ss-notes">Anything else? (optional)</Label>
          <Textarea id="ss-notes" rows={2} placeholder="Promo schedules, API availability, anything useful…" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        </div>
      </fieldset>

      <div className="flex flex-col items-stretch justify-between gap-3 sm:flex-row sm:items-center">
        <p className="max-w-sm text-[11px] leading-relaxed text-muted-foreground">
          <Globe2 className="mr-1 inline size-3 text-primary" />
          {isShop
            ? "Approved shops get an adapter and join the daily sync — sources currently serve " + countries.length + " countries."
            : "Approved listings appear on the Providers page — currently serving " + countries.length + " countries."}
        </p>
        <Button type="submit" disabled={busy} size="lg" className="rounded-full">
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Submit for review
        </Button>
      </div>
    </form>
  );
}
