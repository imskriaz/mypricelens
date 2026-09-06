"use client";

import { Mail, Phone, UserRound } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

// Reusable guest identity fields for public submission forms — rendered at
// the SAME level as the rest of the form (no box, no extra padding, no
// "you're not signed in" notice). Email ownership is confirmed with a
// one-time code before the account and submission are created.
export type GuestState = { name: string; email: string; phone: string };

export const emptyGuest: GuestState = { name: "", email: "", phone: "" };

export function GuestFields({
  guest,
  setGuest,
  idPrefix = "gf",
  required = true,
}: {
  guest: GuestState;
  setGuest: (g: GuestState) => void;
  idPrefix?: string;
  /** Keep browser-native validation enabled unless the fields live in a hidden tab. */
  required?: boolean;
}) {
  const set = (k: keyof GuestState) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setGuest({ ...guest, [k]: e.target.value });

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1 sm:col-span-2">
        <Label htmlFor={`${idPrefix}-name`}>Your name <span className="font-normal text-muted-foreground">(optional)</span></Label>
        <div className="relative">
          <UserRound className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input id={`${idPrefix}-name`} className="pl-8" placeholder="e.g. Sabrina Ahmed" value={guest.name} onChange={set("name")} autoComplete="name" />
        </div>
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${idPrefix}-email`}>Email *</Label>
        <div className="relative">
          <Mail className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input id={`${idPrefix}-email`} type="email" className="pl-8" placeholder="you@example.com" value={guest.email} onChange={set("email")} autoComplete="email" required={required} aria-required={required} />
        </div>
        <p className="text-[10px] text-muted-foreground">We&apos;ll send a one-time code before submitting.</p>
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${idPrefix}-phone`}>Phone <span className="font-normal text-muted-foreground">(required for a new account)</span></Label>
        <div className="relative">
          <Phone className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input id={`${idPrefix}-phone`} type="tel" className="pl-8" placeholder="+880 1XXX-XXXXXX" value={guest.phone} onChange={set("phone")} autoComplete="tel" />
        </div>
      </div>
    </div>
  );
}

// Inline one-time-code prompt for passwordless email confirmation.
export function OtpInlineChallenge({
  email,
  code,
  setCode,
  busy,
  onVerify,
  onCancel,
  devCode,
  idPrefix = "oc",
}: {
  email: string;
  code: string;
  setCode: (v: string) => void;
  busy: boolean;
  onVerify: () => void;
  onCancel: () => void;
  devCode: string | null;
  idPrefix?: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2.5 rounded-xl bg-muted/40 px-3 py-2.5">
      <span className="min-w-0 flex-1 text-xs leading-relaxed text-muted-foreground">
        Confirm <span className="font-semibold text-foreground">{email}</span> —
        {devCode ? " enter the development code shown in the notification." : " enter the one-time code we sent."}
      </span>
      <input
        id={`${idPrefix}-code`}
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
        placeholder="6-digit code"
        className="h-9 w-28 rounded-lg border bg-card px-2.5 text-center font-mono text-sm font-semibold tracking-wider outline-none focus:ring-2 focus:ring-ring"
        aria-label="Confirmation code"
      />
      <button
        type="button"
        onClick={onVerify}
        disabled={busy || code.length !== 6}
        className="h-9 rounded-full bg-primary px-3.5 text-xs font-semibold text-primary-foreground disabled:opacity-50"
      >
        {busy ? "…" : "Confirm"}
      </button>
      <button
        type="button"
        onClick={onCancel}
        className="h-9 rounded-full px-3 text-xs font-medium text-muted-foreground hover:text-foreground"
      >
        Change email
      </button>
    </div>
  );
}
