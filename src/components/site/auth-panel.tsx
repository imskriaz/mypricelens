"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, MailCheck, ArrowLeft, KeyRound, Send, UserRound, Mail, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { OtpCodeInput } from "./otp-input";
import type { AuthMode } from "./auth-store";

// Staged auth panel — OTP and password flows remain separate:
//   · Sign in          → email + code (existing accounts)
//   · Create account   → email/phone + optional name + code (new accounts)
// Used by the global auth modal (all screens) and the /login page (URL kept).

export function AuthPanel({
  next,
  onDone,
  initialMode = "login",
  initialEmail,
  intent,
}: {
  next?: string;
  onDone?: (created: boolean, name: string) => void;
  initialMode?: AuthMode;
  initialEmail?: string;
  intent?: string | null;
}) {
  const router = useRouter();
  const { toast } = useToast();

  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [email, setEmail] = useState(initialEmail ?? "");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [busy, setBusy] = useState(false);
  const [developmentCode, setDevelopmentCode] = useState(false);
  const [isNew, setIsNew] = useState(false);
  const [notFound, setNotFound] = useState(false); // login flow hit an unknown email
  const [method, setMethod] = useState<"email-otp" | "phone-otp" | "email-password" | "phone-password">("email-otp");
  const [password, setPassword] = useState("");

  const requestCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setNotFound(false);
    try {
      const res = await fetch("/api/auth/otp/request", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: phoneMethod && !email ? undefined : email,
          // name only sent when registering (login flow stays lean)
          name: mode === "register" ? name || undefined : undefined,
          phone: (mode === "register" || phoneMethod) ? phone || undefined : undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        if (mode === "login" && /(name|phone)/i.test(String(json.error ?? ""))) {
          setNotFound(true); // unknown email in the login flow → suggest registering
          return;
        }
        throw new Error(json.error ?? "Failed");
      }
      setStep("code");
      if (json.email) setEmail(String(json.email));
      setIsNew(Boolean(json.isNewUser));
      setDevelopmentCode(Boolean(json.devCode));
      setCode("");
      toast({
        title: json.sent ? "Code sent" : "Development code ready",
        description: json.devCode
          ? `Demo account development code: ${json.devCode}`
          : json.isNewUser
          ? mode === "register"
            ? "One code and your account is live."
            : "We'll create your account when you confirm the code."
          : "Check your email for the 6-digit code.",
      });
    } catch (err) {
      toast({ title: "Could not send code", description: (err as Error).message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const verify = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (code.length !== 6) return;
    setBusy(true);
    try {
      const res = await fetch("/api/auth/otp/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, code }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed");
      const created = Boolean(json.created);
      toast({
        title: created ? `Account created — welcome, ${json.user.name}!` : `Welcome back, ${json.user.name}!`,
      });
      onDone?.(created, json.user.name);
      if (onDone === undefined) {
        // standalone (page) usage: navigate + refresh
        if (next) router.push(next);
        router.refresh();
      }
    } catch (err) {
      toast({ title: "Sign-in failed", description: (err as Error).message, variant: "destructive" });
      setCode("");
    } finally {
      setBusy(false);
    }
  };

  const switchMode = (m: AuthMode) => {
    setMode(m);
    setStep("email");
    setCode("");
    setDevelopmentCode(false);
    setNotFound(false);
  };

  const passwordSignIn = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true);
    try {
      const res = await fetch("/api/auth/password", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }) });
      const json = await res.json(); if (!res.ok) throw new Error(json.error ?? "Sign-in failed");
      toast({ title: `Welcome back, ${json.user.name}!` }); onDone?.(false, json.user.name); if (!onDone) { if (next) router.push(next); router.refresh(); }
    } catch (err) { toast({ title: "Sign-in failed", description: (err as Error).message, variant: "destructive" }); }
    finally { setBusy(false); }
  };

  // -------------------------------------------------------------------------
  // step 2 — the code
  // -------------------------------------------------------------------------
  if (step === "code") {
    return (
      <form onSubmit={verify} className="space-y-3">
        <button
          type="button"
          onClick={() => { setStep("email"); setCode(""); setDevelopmentCode(false); }}
          className="flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-3" /> {email}
        </button>
        <div className="rounded-xl bg-emerald-50/70 p-3 dark:bg-emerald-950/30">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-emerald-700 dark:text-emerald-300">
            <MailCheck className="size-4" /> {developmentCode ? "Development sign-in" : "Check your email"}
          </p>
          <p className="mt-0.5 text-xs text-emerald-700/80 dark:text-emerald-300/80">
            {developmentCode
              ? "Enter the development code shown in the notification."
              : isNew || mode === "register"
              ? "Enter the code to activate your account."
              : "We sent a 6-digit code to confirm it's you."}
          </p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ap-otp">Sign-in code</Label>
          <OtpCodeInput id="ap-otp" value={code} onChange={setCode} onComplete={() => verify()} disabled={busy} />
        </div>
        <Button type="submit" disabled={busy || code.length !== 6} className="w-full rounded-full">
          {busy ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />}
          {mode === "register" ? "Verify & create account" : "Verify & sign in"}
        </Button>
      </form>
    );
  }

  // -------------------------------------------------------------------------
  // step 1 — login (email only) or registration (name + email + phone)
  // -------------------------------------------------------------------------
  const isRegister = mode === "register";

  const passwordMethod = method.endsWith("password");
  const phoneMethod = method.startsWith("phone");
  return (
    <form onSubmit={requestCode} className="space-y-3">
      {intent ? (
        <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
          <KeyRound className="mr-1 inline size-3 text-primary" />
          Sign in <span className="font-semibold text-foreground">{intent}</span> — one email code, no password.
        </p>
      ) : null}

      <div className="flex gap-1 rounded-full border bg-muted/40 p-1" role="tablist" aria-label="Sign in or create account">
        {(["login", "register"] as AuthMode[]).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            onClick={() => switchMode(m)}
            className={cn(
              "flex-1 rounded-full px-3 py-1.5 text-[13px] font-semibold",
              mode === m ? "bg-background shadow-sm text-foreground" : "text-muted-foreground hover:text-foreground"
            )}
          >
            {m === "login" ? "Sign in" : "Create account"}
          </button>
        ))}
      </div>

      {mode === "login" ? <div className="grid grid-cols-2 gap-1 rounded-xl border bg-card p-1" role="tablist" aria-label="Sign-in method">
        {([["email-otp", "Email · code"], ["phone-otp", "Phone · code"], ["email-password", "Email · password"], ["phone-password", "Phone · password"]] as const).map(([value, label]) => <button key={value} type="button" role="tab" aria-selected={method === value} onClick={() => { setMethod(value); setStep("email"); }} className={cn("rounded-lg px-2 py-2 text-[11px] font-semibold", method === value ? "bg-accent text-primary" : "text-muted-foreground hover:text-foreground")}>{label}</button>)}
      </div> : null}

      {mode === "login" && passwordMethod ? <div className="space-y-3">
        <div className="space-y-1"><Label htmlFor="ap-password-email">{phoneMethod ? "Phone" : "Email"}</Label><Input id="ap-password-email" type={phoneMethod ? "tel" : "email"} value={phoneMethod ? phone : email} onChange={(e) => phoneMethod ? setPhone(e.target.value) : setEmail(e.target.value)} placeholder={phoneMethod ? "+880 1XXX-XXXXXX" : "admin@mypricelens.com"} required /></div>
        <div className="space-y-1"><Label htmlFor="ap-password">Password</Label><Input id="ap-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="123456" minLength={6} required /></div>
        <Button type="button" className="w-full rounded-full" disabled={busy || !password || (phoneMethod ? !phone : !email)} onClick={(e) => passwordSignIn(e as unknown as React.FormEvent)}>{busy ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />} Sign in with password</Button>
      </div> : null}

      {isRegister ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="ap-name">Your name <span className="font-normal text-muted-foreground">(optional)</span></Label>
            <div className="relative">
              <UserRound className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input id="ap-name" className="pl-8" placeholder="e.g. Rahim Ahmed" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="ap-email">{phoneMethod ? "Phone" : "Email"}</Label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="ap-email" type={phoneMethod ? "tel" : "email"} className="pl-8" placeholder={phoneMethod ? "+880 1XXX-XXXXXX" : "you@example.com"} value={phoneMethod ? phone : email}
                onChange={(e) => { phoneMethod ? setPhone(e.target.value) : setEmail(e.target.value); setNotFound(false); }} required autoComplete={phoneMethod ? "tel" : "email"}
              />
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="ap-phone">Phone *</Label>
            <div className="relative">
              <Phone className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input id="ap-phone" type="tel" className="pl-8" placeholder="+880 1XXX-XXXXXX" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" required />
            </div>
          </div>
        </div>
      ) : passwordMethod ? null : (
        <>
          <div className="space-y-1">
            <Label htmlFor="ap-email">Email</Label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="ap-email" type="email" className="pl-8" placeholder="you@example.com" value={email}
                onChange={(e) => { setEmail(e.target.value); setNotFound(false); }} required autoComplete="email"
              />
            </div>
          </div>
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            No password — we email a one-time code. New here? Switch to{" "}
            <button type="button" onClick={() => switchMode("register")} className="font-semibold text-primary hover:underline">
              Create account
            </button>
            .
          </p>
        </>
      )}

      {notFound && !isRegister ? (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          No account with this email yet.{" "}
          <button type="button" onClick={() => switchMode("register")} className="font-bold underline">
            Create one
          </button>{" "}
          — it takes one code.
        </p>
      ) : null}

      <Button type="submit" disabled={busy || (phoneMethod ? !phone : !email)} className="w-full rounded-full">
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
        {isRegister ? "Email me an activation code" : "Email me a sign-in code"}
      </Button>

    </form>
  );
}
