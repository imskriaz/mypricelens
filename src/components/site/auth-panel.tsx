"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, MailCheck, ArrowLeft, KeyRound, Send, ShieldCheck, UserRound, Mail, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { OtpCodeInput } from "./otp-input";
import type { AuthMode } from "./auth-store";

// Passwordless auth panel — two SEPARATE flows:
//   · Sign in          → email + code (existing accounts)
//   · Create account   → name/email/phone(optional) + code (new accounts)
// Used by the global auth modal (all screens) and the /login page (URL kept).

const DEMO_HINT = (
  <div className="rounded-xl bg-muted/50 p-3 text-[11px] leading-relaxed text-muted-foreground">
    <p className="font-semibold text-foreground/80">Demo accounts (code shows on screen)</p>
    <p>Community: <code className="rounded bg-background px-1">rahim@example.com</code></p>
    <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
      <span>Shop owner: <code className="rounded bg-background px-1">meena@example.com</code> ·</span>
      <span>Producer: <code className="rounded bg-background px-1">karim@example.com</code></span>
    </p>
    <p className="mt-0.5 flex items-center gap-1">
      Admin: <code className="rounded bg-background px-1">admin@pricelens.app</code> <ShieldCheck className="size-3 text-primary" />
    </p>
  </div>
);

export function AuthPanel({
  next,
  onDone,
  initialMode = "login",
  initialEmail,
  intent,
  showDemoHint = true,
}: {
  next?: string;
  onDone?: (created: boolean, name: string) => void;
  initialMode?: AuthMode;
  initialEmail?: string;
  intent?: string | null;
  showDemoHint?: boolean;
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
  const [devCode, setDevCode] = useState<string | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [notFound, setNotFound] = useState(false); // login flow hit an unknown email

  const requestCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setNotFound(false);
    try {
      const res = await fetch("/api/auth/otp/request", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email,
          // name only sent when registering (login flow stays lean)
          name: mode === "register" ? name || undefined : undefined,
          phone: mode === "register" ? phone || undefined : undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        if (mode === "login" && /name/i.test(String(json.error ?? ""))) {
          setNotFound(true); // unknown email in the login flow → suggest registering
          return;
        }
        throw new Error(json.error ?? "Failed");
      }
      setStep("code");
      setIsNew(Boolean(json.isNewUser));
      setDevCode(json.devCode ?? null);
      if (json.devCode) setCode(json.devCode);
      toast({
        title: "Code sent",
        description: json.isNewUser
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
    setDevCode(null);
    setNotFound(false);
  };

  // -------------------------------------------------------------------------
  // step 2 — the code
  // -------------------------------------------------------------------------
  if (step === "code") {
    return (
      <form onSubmit={verify} className="space-y-3">
        <button
          type="button"
          onClick={() => { setStep("email"); setCode(""); setDevCode(null); }}
          className="flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-3" /> {email}
        </button>
        <div className="rounded-xl bg-emerald-50/70 p-3 dark:bg-emerald-950/30">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-emerald-700 dark:text-emerald-300">
            <MailCheck className="size-4" /> Check your email
          </p>
          <p className="mt-0.5 text-xs text-emerald-700/80 dark:text-emerald-300/80">
            {isNew || mode === "register"
              ? "Enter the code to activate your account."
              : "We sent a 6-digit code to confirm it's you."}
            {devCode ? (
              <span className="block pt-1 text-[11px] text-emerald-600/80 dark:text-emerald-400/80">
                demo mode — code <span className="font-mono font-bold">{devCode}</span> pre-filled (no real email is sent)
              </span>
            ) : null}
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

      {isRegister ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="ap-name">Your name</Label>
            <div className="relative">
              <UserRound className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input id="ap-name" className="pl-8" placeholder="e.g. Rahim Ahmed" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required />
            </div>
          </div>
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
          <div className="space-y-1">
            <Label htmlFor="ap-phone">Phone <span className="font-normal text-muted-foreground">(optional)</span></Label>
            <div className="relative">
              <Phone className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input id="ap-phone" type="tel" className="pl-8" placeholder="+880 1XXX-XXXXXX" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" />
            </div>
          </div>
        </div>
      ) : (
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

      <Button type="submit" disabled={busy || !email} className="w-full rounded-full">
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
        {isRegister ? "Email me an activation code" : "Email me a sign-in code"}
      </Button>

      {showDemoHint ? DEMO_HINT : null}
    </form>
  );
}
