"use client";

// ModalHost — renders the site-wide modal dialogs (submit provider, support
// ticket, feedback, ad contact, service request). Mounted in the country
// layout so every page can open them via useUiModal() without navigating away.
import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRight,
  Boxes,
  Building2,
  Factory,
  LifeBuoy,
  Loader2,
  Megaphone,
  MessageSquarePlus,
  Radio,
  Send,
  Snowflake,
  Store,
  Truck,
  Warehouse,
  Wrench,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { useUiModal } from "./modal-store";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { providerTypeMeta, resolveProviderType, type ProviderType } from "@/lib/provider-meta";
import type { ActivityActor } from "@/lib/activity-social";

function FormLoading() {
  return <p role="status" className="py-6 text-center text-sm text-muted-foreground">Loading form…</p>;
}

// DialogContent mounts only while open, so each form is downloaded on demand.
const SubmitSourceForm = dynamic(() => import("./submit-source-form").then((module) => module.SubmitSourceForm), { loading: FormLoading });
const NewTicketForm = dynamic(() => import("./support-view").then((module) => module.NewTicketForm), { loading: FormLoading });
const FeedbackForm = dynamic(() => import("./feedback-form").then((module) => module.FeedbackForm), { loading: FormLoading });
const CommunityPostForm = dynamic(() => import("./community-post-form").then((module) => module.CommunityPostForm), { loading: FormLoading });

type Props = {
  countries: { slug: string; name: string; flag: string }[];
  defaultCountry: string;
  signedIn: boolean;
  userEmail: string | null;
  activityActors: ActivityActor[];
};

const providerSubmissionTabs: { value: ProviderType; label: string; icon: typeof Store }[] = [
  { value: "SHOP", label: "Shops", icon: Store },
  { value: "MANUFACTURER", label: "Manufacturers", icon: Factory },
  { value: "DISTRIBUTOR", label: "Distributors", icon: Building2 },
  { value: "WHOLESALE", label: "Wholesale & farms", icon: Warehouse },
  { value: "COLD_STORAGE", label: "Cold storage", icon: Snowflake },
  { value: "TRANSPORT", label: "Transport", icon: Truck },
];

export function ModalHost({ countries, defaultCountry, signedIn, userEmail, activityActors }: Props) {
  const { kind, payload, closeUiModal } = useUiModal();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const modalParam = searchParams.get("modal");
  const modalType = searchParams.get("type") ?? "shop";
  const providerType: ProviderType = resolveProviderType(payload.type);
  const [selectedProviderType, setSelectedProviderType] = useState<ProviderType>(providerType);

  useEffect(() => {
    if (kind === "submit-source") setSelectedProviderType(providerType);
  }, [kind, providerType]);
  const providerMeta = providerTypeMeta(selectedProviderType);

  useEffect(() => {
    if (modalParam === "submit-source") {
      useUiModal.getState().openUiModal("submit-source", { type: modalType, page: pathname });
    } else {
      useUiModal.getState().closeUiModal();
    }
  }, [pathname, modalParam, modalType]);

  return (
    <>
      {/* wide social composer: short update or long-form article */}
      <Dialog open={kind === "community-post"} onOpenChange={(v) => !v && closeUiModal()}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader className="text-left">
              <DialogTitle className="flex items-center gap-2 text-base">
              <Radio className="size-4 text-primary" /> Create a post
            </DialogTitle>
            <DialogDescription>Share a market update or publish a useful article for the community.</DialogDescription>
          </DialogHeader>
          <Tabs key={payload.tab ?? "update"} defaultValue={payload.tab ?? "update"}>
            <TabsList className="grid h-10 w-full grid-cols-2 rounded-full p-1">
              <TabsTrigger value="update" className="rounded-full"><MessageSquarePlus className="size-3.5" /> Update</TabsTrigger>
              <TabsTrigger value="article" className="rounded-full"><Radio className="size-3.5" /> Article</TabsTrigger>
            </TabsList>
            <TabsContent value="update" className="mt-4">
              <CommunityPostForm country={payload.country ?? defaultCountry} signedIn={signedIn} actors={activityActors} kind="POST" onDone={() => { closeUiModal(); router.refresh(); }} />
            </TabsContent>
            <TabsContent value="article" className="mt-4">
              <CommunityPostForm country={payload.country ?? defaultCountry} signedIn={signedIn} actors={activityActors} kind="ARTICLE" onDone={() => { closeUiModal(); router.refresh(); }} />
            </TabsContent>
          </Tabs>
        </DialogContent>
      </Dialog>

      {/* submit a provider (shop / manufacturer / transport / cold storage…) */}
      <Dialog open={kind === "submit-source"} onOpenChange={(v) => !v && closeUiModal()}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader className="text-left">
            <DialogTitle className="flex items-center gap-2 text-base">
              <Boxes className="size-4 text-primary" /> {providerMeta.submitTitle.replace("daily price tracking", "daily prices")}
            </DialogTitle>
            <DialogDescription>
              Our team reviews each listing before it appears on the site.
            </DialogDescription>
          </DialogHeader>
          <Tabs
            value={selectedProviderType}
            onValueChange={(value) => setSelectedProviderType(value as ProviderType)}
            className="min-w-0"
          >
            <div className="pl-scroll overflow-x-auto pb-1" data-page-tabs>
              <TabsList
                className="flex h-11 w-max min-w-full justify-start rounded-full border bg-card/95 p-1 shadow-sm"
                aria-label="Provider type"
              >
                {providerSubmissionTabs.map(({ value, label, icon: Icon }) => (
                  <TabsTrigger
                    key={value}
                    value={value}
                    className="min-h-9 shrink-0 gap-1.5 rounded-full px-3 text-xs"
                  >
                    <Icon className="size-3.5" aria-hidden />
                    {label}
                  </TabsTrigger>
                ))}
              </TabsList>
            </div>
            {providerSubmissionTabs.map(({ value }) => (
              <TabsContent key={value} value={value} className="mt-4">
                <SubmitSourceForm
                  countries={countries}
                  defaultCountry={payload.page?.startsWith("/") && /^\/[a-z]{2}\//.test(payload.page ?? "") ? payload.page.slice(1, 3) : defaultCountry}
                  signedIn={signedIn}
                  providerType={value}
                />
              </TabsContent>
            ))}
          </Tabs>
        </DialogContent>
      </Dialog>

      {/* support ticket */}
      <Dialog open={kind === "support"} onOpenChange={(v) => !v && closeUiModal()}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader className="text-left">
            <DialogTitle className="flex items-center gap-2 text-base">
              <LifeBuoy className="size-4 text-primary" /> Contact support
            </DialogTitle>
            <DialogDescription>
              A human replies in the thread — you&apos;ll get an email notification too.
            </DialogDescription>
          </DialogHeader>
          <NewTicketForm signedIn={signedIn} page={payload.page ?? pathname} />
        </DialogContent>
      </Dialog>

      {/* feedback */}
      <Dialog open={kind === "feedback"} onOpenChange={(v) => !v && closeUiModal()}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader className="text-left">
            <DialogTitle className="flex items-center gap-2 text-base">
              <MessageSquarePlus className="size-4 text-primary" /> Feedback &amp; ideas
            </DialogTitle>
            <DialogDescription>Tell us what would make this more useful for your bazar.</DialogDescription>
          </DialogHeader>
          <FeedbackForm page={payload.page ?? pathname} signedIn={signedIn} userEmail={userEmail} />
        </DialogContent>
      </Dialog>

      {/* ad contact */}
      <Dialog open={kind === "ad-contact"} onOpenChange={(v) => !v && closeUiModal()}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader className="text-left">
            <DialogTitle className="flex items-center gap-2 text-base">
              <Megaphone className="size-4 text-primary" /> Advertise here
            </DialogTitle>
            <DialogDescription>
              Send your banner copy and contact — our team reviews placements within a day.
            </DialogDescription>
          </DialogHeader>
          <AdContactForm placement={payload.placement ?? "products-top"} onClose={closeUiModal} />
        </DialogContent>
      </Dialog>

      {/* service request */}
      <Dialog open={kind === "service-request"} onOpenChange={(v) => !v && closeUiModal()}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader className="text-left">
            <DialogTitle className="flex items-center gap-2 text-base">
              <Wrench className="size-4 text-primary" />
              {payload.service ? `Request — ${payload.service.title}` : "Request this service"}
            </DialogTitle>
            <DialogDescription>
              {payload.service?.providerName
                ? `${payload.service.providerName} gets your request and replies directly.`
                : "The provider gets your request and replies directly."}
            </DialogDescription>
          </DialogHeader>
          {payload.service ? (
            <ServiceRequestForm service={payload.service} signedIn={signedIn} onClose={closeUiModal} />
          ) : null}
        </DialogContent>
      </Dialog>

      {/* list a service (owners) */}
      <Dialog open={kind === "service-submit"} onOpenChange={(v) => !v && closeUiModal()}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader className="text-left">
            <DialogTitle className="flex items-center gap-2 text-base">
              <Wrench className="size-4 text-primary" /> List a service
            </DialogTitle>
            <DialogDescription>
              Services you list appear on your provider page and in the Market services tab.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            {signedIn ? (
              <div className="rounded-xl border bg-muted/40 p-3.5">
                <p className="font-semibold">Manage services in your dashboard</p>
                <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
                  Shop owners and claimed providers add, edit and remove services from the shop dashboard — rates, coverage
                  areas and minimum orders all live there.
                </p>
                <Button asChild size="sm" className="mt-3 rounded-full" onClick={() => closeUiModal()}>
                  <Link href="/me/dashboard">
                    Open dashboard <ArrowRight className="size-3.5" />
                  </Link>
                </Button>
              </div>
            ) : (
              <div className="rounded-xl border bg-muted/40 p-3.5">
                <p className="font-semibold">Own a business?</p>
                <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
                  Sign in and claim your provider page (or submit your business) — then list services with your
                  own rates and coverage.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button asChild size="sm" className="rounded-full" onClick={() => closeUiModal()}>
                    <Link href="/me/dashboard">I have an account</Link>
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="rounded-full"
                    onClick={() => { closeUiModal(); useUiModal.getState().openUiModal("submit-source", { type: "shop" }); }}
                  >
                    Submit my business
                  </Button>
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

// ---- ad contact form -------------------------------------------------------
function AdContactForm({ placement, onClose }: { placement: string; onClose: () => void }) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    title: "", body: "", link: "", contactName: "", contactEmail: "", contactPhone: "", note: "",
  });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch("/api/ads/submit", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...form, placement }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Something went wrong");
      toast({ title: "Ad request sent 📢", description: "Our team will follow up by email." });
      onClose();
    } catch (err) {
      toast({ title: "Couldn't send", description: String(err instanceof Error ? err.message : err), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="ad-name">Your name *</Label>
          <Input id="ad-name" required autoComplete="name" value={form.contactName} onChange={(e) => setForm({ ...form, contactName: e.target.value })} className="h-9" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ad-email">Email *</Label>
          <Input id="ad-email" type="email" required autoComplete="email" value={form.contactEmail} onChange={(e) => setForm({ ...form, contactEmail: e.target.value })} className="h-9" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ad-phone">Phone</Label>
          <Input id="ad-phone" type="tel" autoComplete="tel" value={form.contactPhone} onChange={(e) => setForm({ ...form, contactPhone: e.target.value })} className="h-9" />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="ad-title">Ad headline *</Label>
        <Input id="ad-title" required placeholder="e.g. Fresh farm eggs — daily delivery in Mirpur" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="h-9" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="ad-body">Body text</Label>
        <Textarea id="ad-body" rows={2} placeholder="One or two sentences shown on the card" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="ad-link">Target link</Label>
        <Input id="ad-link" type="url" placeholder="https://…" value={form.link} onChange={(e) => setForm({ ...form, link: e.target.value })} className="h-9" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="ad-note">Anything else (budget, timing…)</Label>
        <Textarea id="ad-note" rows={2} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
      </div>
      <div className="flex justify-end gap-2 pt-1">
        <Button type="button" variant="ghost" size="sm" className="rounded-full" onClick={onClose}>Cancel</Button>
        <Button type="submit" size="sm" className="rounded-full" disabled={busy}>
          {busy ? <Loader2 className="mr-1 size-3.5 animate-spin" /> : <Send className="mr-1 size-3.5" />} Send request
        </Button>
      </div>
    </form>
  );
}

// ---- service request form --------------------------------------------------
function ServiceRequestForm({
  service,
  signedIn,
  onClose,
}: {
  service: { id: string; title: string; providerName?: string; unit?: string };
  signedIn: boolean;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", quantity: "", message: "" });

  useEffect(() => {
    // prefill is handled by the signed-in server identity; guests type here
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch("/api/services/request", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ serviceId: service.id, ...form }),
      });
      const json = await res.json();
      if (!res.ok) {
        if (res.status === 401) {
          toast({ title: "Sign in first", description: "Service requests need an account — the sign-in modal is opening." });
          useUiModal.getState().closeUiModal();
          // open auth modal via a custom event (auth-store is separate)
          window.dispatchEvent(new CustomEvent("pl:open-auth"));
          return;
        }
        throw new Error(json.error ?? "Something went wrong");
      }
      toast({ title: "Request sent 🔧", description: `${service.providerName ?? "The provider"} will get back to you.` });
      onClose();
      router.refresh();
    } catch (err) {
      toast({ title: "Couldn't send", description: String(err instanceof Error ? err.message : err), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="sr-name">Your name *</Label>
          <Input id="sr-name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="h-9" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="sr-email">Email *</Label>
          <Input id="sr-email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="h-9" />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="sr-qty">Quantity / timing {service.unit ? <span className="text-muted-foreground">({service.unit})</span> : null}</Label>
        <Input id="sr-qty" placeholder="e.g. 1 truck this Friday · 400 kg" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} className="h-9" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="sr-msg">What do you need? *</Label>
        <Textarea id="sr-msg" rows={3} required placeholder="Route, date, temperature range, handling…" value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} />
      </div>
      <div className="flex justify-end gap-2 pt-1">
        <Button type="button" variant="ghost" size="sm" className="rounded-full" onClick={onClose}>Cancel</Button>
        <Button type="submit" size="sm" className="rounded-full" disabled={busy}>
          {busy ? <Loader2 className="mr-1 size-3.5 animate-spin" /> : <Send className="mr-1 size-3.5" />} Send request
        </Button>
      </div>
      {!signedIn ? (
        <p className="text-[11px] leading-snug text-muted-foreground">
          Requests need an account so the provider can reply to you — the sign-in modal opens automatically.
        </p>
      ) : null}
    </form>
  );
}
