"use client";

import { useState } from "react";
import { BadgeDollarSign, Boxes, Loader2, PackagePlus, Plus, UserRound, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { GuestFields, OtpInlineChallenge, emptyGuest, type GuestState } from "./guest-fields";

const EMOJIS = ["📦", "🍚", "🫗", "🫘", "🍞", "🥕", "🍎", "🥛", "🍗", "🥤", "🧼", "🍯", "🥚", "🧅", "🥔", "🍅"];

type CategoryOption = { slug: string; name: string; emoji: string; subs?: { slug: string; name: string }[] };
type ShopOption = { id: string; name: string };
type ProductSection = "product" | "category" | "price" | "account";

export function SubmitProductButton({
  countrySlug,
  categories,
  signedIn,
  currencySymbol,
  shops,
}: {
  countrySlug: string;
  categories: CategoryOption[];
  signedIn: boolean;
  currencySymbol: string;
  shops: ShopOption[];
}) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [guest, setGuest] = useState<GuestState>(emptyGuest);
  const [form, setForm] = useState({ name: "", brand: "", unit: "", description: "", emoji: "📦" });
  // category: existing slug, or "__new" → reveal the expandable new-category inputs
  const [category, setCategory] = useState(categories[0]?.slug ?? "");
  const [newCat, setNewCat] = useState({ name: "", emoji: "📦" });
  // subcategory: "" = none (top-level), a sub slug, or "__new" → new subcategory
  const [sub, setSub] = useState("");
  const [newSub, setNewSub] = useState({ name: "", emoji: "📦" });
  // optional first price
  const [firstPrice, setFirstPrice] = useState("");
  const [storeName, setStoreName] = useState("");
  const [location, setLocation] = useState("");
  const [shopId, setShopId] = useState(shops[0]?.id ?? "");
  const [sourceUrl, setSourceUrl] = useState("");
  const [section, setSection] = useState<ProductSection>("product");
  // OTP challenge for guest email ownership confirmation.
  const [otp, setOtp] = useState<{ email: string; devCode: string | null; code: string } | null>(null);

  const isNewCategory = category === "__new";
  const cat = categories.find((c) => c.slug === category);
  const subs = cat?.subs ?? [];
  const isNewSub = sub === "__new";

  const pickCategory = (slug: string) => {
    setCategory(slug);
    setSub("");
    setNewSub({ name: "", emoji: "📦" });
  };

  const submit = async (retry?: boolean) => {
    if (!form.name.trim()) {
      setSection("product");
      toast({ title: "Product name is required", variant: "destructive" });
      return;
    }
    if (!category || (isNewCategory && newCat.name.trim().length < 2)) {
      setSection("category");
      toast({ title: "Pick a category (or add a new one)", variant: "destructive" });
      return;
    }
    if (isNewSub && newSub.name.trim().length < 2) {
      setSection("category");
      toast({ title: "Give the new subcategory a name", variant: "destructive" });
      return;
    }
    if (!shopId || !/^https?:\/\//i.test(sourceUrl.trim())) {
      setSection("price");
      toast({ title: "Shop and product link are required", description: "Choose where the item is sold and paste its public product page.", variant: "destructive" });
      return;
    }
    if (!signedIn && guest.name.trim().length < 2) {
      setSection("account");
      toast({ title: "Enter your name", variant: "destructive" });
      return;
    }
    if (!signedIn && !/^\S+@\S+\.\S+$/.test(guest.email.trim())) {
      setSection("account");
      toast({ title: "Enter a valid email", description: "We use it to confirm ownership of this listing.", variant: "destructive" });
      return;
    }
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        ...form,
        countrySlug,
        shopId,
        sourceUrl: sourceUrl.trim(),
        ...((signedIn || retry) ? {} : guest),
        ...(isNewCategory
          ? { newCategory: { name: newCat.name.trim(), emoji: newCat.emoji } }
          : { category, ...(sub && sub !== "__none" && sub !== "__new" ? { sub } : {}) }),
        ...(isNewSub && !isNewCategory
          ? { newSubCategory: { name: newSub.name.trim(), emoji: newSub.emoji, parent: category } }
          : {}),
        ...(Number(firstPrice) > 0 ? { firstPrice: Number(firstPrice), storeName: storeName.trim() || null, location: location.trim() || null } : {}),
      };
      const res = await fetch("/api/products/community", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (json.otpRequired) {
        setSection("account");
        setOtp({ email: json.email, devCode: json.devCode ?? null, code: "" });
        toast({ title: "Confirm your email", description: json.devCode ? `Test code: ${json.devCode}` : "Enter the code we sent to finish your listing." });
        return;
      }
      if (!res.ok) throw new Error(json.error ?? "Failed");
      toast({
        title: "Product listed!",
        description:
          (json.status === "PENDING"
            ? "It's waiting for a quick team review — visible to you under My activity."
            : "It's live in the catalog with a Community badge."),
      });
      setOpen(false);
      setForm({ name: "", brand: "", unit: "", description: "", emoji: "📦" });
      setCategory(categories[0]?.slug ?? "");
      setNewCat({ name: "", emoji: "📦" });
      setSub("");
      setNewSub({ name: "", emoji: "📦" });
      setFirstPrice("");
      setStoreName("");
      setLocation("");
      setShopId(shops[0]?.id ?? "");
      setSourceUrl("");
      setGuest(emptyGuest);
      setOtp(null);
      setSection("product");
      window.location.reload();
    } catch (err) {
      toast({ title: "Could not list product", description: (err as Error).message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submit();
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
      await submit(true);
    } catch (err) {
      toast({ title: "Code didn't match", description: (err as Error).message, variant: "destructive" });
      setOtp((o) => (o ? { ...o, code: "" } : o));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="rounded-full">
          <PackagePlus className="mr-1 size-3.5" /> List a product
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="text-base">List your own product</DialogTitle>
          <DialogDescription className="text-xs leading-relaxed">
            Add an item you haven&apos;t found here yet — local market items, homemade goods, anything with a price.
            It gets a <span className="font-semibold text-amber-600">Community</span> origin badge, and users can report prices on it.
            {!signedIn ? " Confirm your email to submit." : ""}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-3">
          <Tabs value={section} onValueChange={(value) => setSection(value as ProductSection)} className="min-w-0">
            <TabsList aria-label="Product listing sections" className="grid h-10 w-full grid-cols-4 rounded-full p-1">
              <TabsTrigger value="product" className="gap-1 text-xs"><Boxes className="size-3.5" /> <span>Product</span></TabsTrigger>
              <TabsTrigger value="category" className="gap-1 text-xs"><PackagePlus className="size-3.5" /> <span>Category</span></TabsTrigger>
              <TabsTrigger value="price" className="gap-1 text-xs"><BadgeDollarSign className="size-3.5" /> <span>Price</span></TabsTrigger>
              <TabsTrigger value="account" className="gap-1 text-xs"><UserRound className="size-3.5" /> <span>Account</span></TabsTrigger>
            </TabsList>

            <TabsContent value="product" className="space-y-3 pt-1">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="sp-name">Product name *</Label>
                  <Input id="sp-name" placeholder="e.g. Deshi Ghee (Vatir Ghee)" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} aria-required="true" />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="sp-brand">Brand (optional)</Label>
                  <Input id="sp-brand" placeholder="e.g. Radhuni" value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} />
                </div>
              </div>
              <div className="space-y-1">
                <Label htmlFor="sp-unit">Unit / size</Label>
                <Input id="sp-unit" placeholder="e.g. 500 g" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="sp-desc">Description</Label>
                <Textarea id="sp-desc" rows={3} placeholder="Short description — what it is, where it's usually sold…" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
              </div>
              <div className="space-y-1">
                <span id="sp-icon-label" className="text-sm font-medium">Icon</span>
                <div className="flex flex-wrap gap-1" aria-labelledby="sp-icon-label">
                  {EMOJIS.map((em) => (
                    <button key={em} type="button" onClick={() => setForm({ ...form, emoji: em })} className={`flex size-9 items-center justify-center rounded-lg border text-lg ${form.emoji === em ? "border-primary bg-accent" : "bg-card hover:bg-accent"}`} aria-label={`Icon ${em}`}>
                      {em}
                    </button>
                  ))}
                </div>
              </div>
            </TabsContent>

            <TabsContent value="category" className="space-y-3 pt-1">
              <div className="space-y-1">
                <Label htmlFor="sp-category">Category *</Label>
                <Select value={category} onValueChange={pickCategory}>
                  <SelectTrigger id="sp-category" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {categories.map((c) => <SelectItem key={c.slug} value={c.slug}>{c.emoji} {c.name}</SelectItem>)}
                    <SelectItem value="__new"><span className="flex items-center gap-1.5 font-medium text-primary"><Plus className="size-3.5" /> Add a new category…</span></SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {!isNewCategory && subs.length ? (
                <div className="space-y-1">
                  <Label htmlFor="sp-subcategory">Subcategory</Label>
                  <Select value={sub} onValueChange={setSub}>
                    <SelectTrigger id="sp-subcategory" className="w-full"><SelectValue placeholder="General (no subcategory)" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none">General (no subcategory)</SelectItem>
                      {subs.map((s) => <SelectItem key={s.slug} value={s.slug}>{s.name}</SelectItem>)}
                      <SelectItem value="__new"><span className="flex items-center gap-1.5 font-medium text-primary"><Plus className="size-3.5" /> New subcategory under {cat?.name}…</span></SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              ) : null}
              {isNewSub && !isNewCategory ? (
                <div className="space-y-2 rounded-xl border border-dashed bg-muted/20 p-3">
                  <div className="flex items-center justify-between"><p className="text-xs font-semibold">New subcategory under {cat?.name}</p><button type="button" onClick={() => setSub("")} className="flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"><X className="size-3" /> cancel</button></div>
                  <div className="grid grid-cols-[2fr_1fr] gap-2">
                    <Input placeholder={`e.g. Leafy greens (inside ${cat?.name ?? "category"})`} value={newSub.name} onChange={(e) => setNewSub({ ...newSub, name: e.target.value })} maxLength={40} aria-label="New subcategory name" />
                    <div className="flex flex-wrap gap-1">{["🥬", "🌶️", "🐟", "🧴", "🧺", "🥤"].map((em) => <button key={em} type="button" onClick={() => setNewSub({ ...newSub, emoji: em })} className={`flex size-8 items-center justify-center rounded-lg border text-sm ${newSub.emoji === em ? "border-primary bg-accent" : "bg-card hover:bg-accent"}`} aria-label={`Icon ${em}`}>{em}</button>)}</div>
                  </div>
                  <p className="text-[10px] text-muted-foreground">Subcategories keep the directory tidy — new ones appear after a quick team review.</p>
                </div>
              ) : null}
              {isNewCategory ? (
                <div className="space-y-2 rounded-xl border border-dashed bg-muted/20 p-3">
                  <div className="flex items-center justify-between"><p className="text-xs font-semibold">New category</p><button type="button" onClick={() => setCategory(categories[0]?.slug ?? "")} className="flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"><X className="size-3" /> cancel</button></div>
                  <div className="grid grid-cols-[2fr_1fr] gap-2">
                    <Input placeholder="e.g. Poultry & Meat" value={newCat.name} onChange={(e) => setNewCat({ ...newCat, name: e.target.value })} maxLength={40} aria-label="New category name" />
                    <div className="flex flex-wrap gap-1">{["📦", "🍗", "🥬", "🍎", "🧴", "🧺"].map((em) => <button key={em} type="button" onClick={() => setNewCat({ ...newCat, emoji: em })} className={`flex size-8 items-center justify-center rounded-lg border text-sm ${newCat.emoji === em ? "border-primary bg-accent" : "bg-card hover:bg-accent"}`} aria-label={`Icon ${em}`}>{em}</button>)}</div>
                  </div>
                  <p className="text-[10px] text-muted-foreground">Community categories expand the catalog for everyone. New ones appear after a quick team review.</p>
                </div>
              ) : null}
            </TabsContent>

            <TabsContent value="price" className="pt-1">
              <div className="space-y-3 rounded-xl border bg-muted/20 p-3">
                <div className="grid gap-2 sm:grid-cols-2">
                  <div className="space-y-1"><Label htmlFor="sp-shop">Shop *</Label><Select value={shopId} onValueChange={setShopId}><SelectTrigger id="sp-shop" className="w-full"><SelectValue placeholder="Choose shop" /></SelectTrigger><SelectContent>{shops.map((shop) => <SelectItem key={shop.id} value={shop.id}>{shop.name}</SelectItem>)}</SelectContent></Select></div>
                  <div className="space-y-1"><Label htmlFor="sp-source-url">Product link *</Label><Input id="sp-source-url" type="url" inputMode="url" placeholder="https://shop.example/product/..." value={sourceUrl} onChange={(event) => setSourceUrl(event.target.value)} required /></div>
                </div>
                <p className="text-[11px] text-muted-foreground">The link enters the shop inventory for review, then powers future price checks after approval.</p>
                <p className="text-xs font-semibold">First price <span className="font-normal text-muted-foreground">(optional — share the first community price)</span></p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  <Input type="number" min="1" step="0.5" inputMode="decimal" placeholder={`Price (${currencySymbol})`} value={firstPrice} onChange={(e) => setFirstPrice(e.target.value)} aria-label="First price" />
                  <Input placeholder="Store name" value={storeName} onChange={(e) => setStoreName(e.target.value)} maxLength={80} aria-label="Store name" />
                  <Input placeholder="Location" value={location} onChange={(e) => setLocation(e.target.value)} maxLength={120} aria-label="Location" className="col-span-2 sm:col-span-1" />
                </div>
              </div>
              <p className="mt-2 text-[11px] text-muted-foreground">You can add prices later from the product page.</p>
            </TabsContent>

            <TabsContent value="account" className="pt-1">
              {otp ? (
                <OtpInlineChallenge email={otp.email} code={otp.code} setCode={(v) => setOtp((o) => (o ? { ...o, code: v } : o))} busy={busy} onVerify={verifyOtp} onCancel={() => setOtp(null)} devCode={otp.devCode} idPrefix="sp-oc" />
              ) : !signedIn ? (
                <GuestFields guest={guest} setGuest={setGuest} idPrefix="gp" required={false} />
              ) : (
                <div className="rounded-xl border bg-muted/30 p-3 text-sm text-muted-foreground">You are signed in. This listing will be attached to your account.</div>
              )}
            </TabsContent>
          </Tabs>

          <Button type="submit" disabled={busy} className="w-full rounded-full">
            {busy ? <Loader2 className="size-4 animate-spin" /> : <PackagePlus className="size-4" />} List product
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
