"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, ArrowLeft, ChevronRight, Eye, EyeOff, KeyRound, Send, Mail, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { OtpCodeInput } from "./otp-input";
import type { AuthMode } from "./auth-store";

const methods = [
  { value: "email-otp", label: "Email + code", detail: "Receive a code by email", icon: Mail },
  { value: "phone-otp", label: "Phone + code", detail: "Receive a code by text message", icon: Phone },
  { value: "email-password", label: "Email + password", detail: "Use your account password", icon: Mail },
  { value: "phone-password", label: "Phone + password", detail: "Use your account password", icon: Phone },
] as const;
type Method = typeof methods[number]["value"];
type SavedAccount = { name: string; email: string };

// One shared, staged flow for the site modal and the standalone login page.
export function AuthPanel({ next, onDone, initialMode = "login", initialEmail, intent }: {
  next?: string;
  onDone?: (created: boolean, name: string) => void;
  initialMode?: AuthMode;
  initialEmail?: string;
  intent?: string | null;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const id = useId();
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [step, setStep] = useState<"choose" | "details" | "code">(initialMode === "register" ? "details" : "choose");
  const [method, setMethod] = useState<Method>("email-otp");
  const [email, setEmail] = useState(initialEmail ?? "");
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirmation, setPasswordConfirmation] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [code, setCode] = useState("");
  const [codeTarget, setCodeTarget] = useState<{ email: string } | { phone: string }>({ email: "" });
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const panel = useRef<HTMLDivElement>(null);
  const [error, setError] = useState("");
  const [developmentCode, setDevelopmentCode] = useState(false);
  const [savedAccounts, setSavedAccounts] = useState<SavedAccount[]>([]);
  const isRegister = mode === "register";
  const phoneMethod = !isRegister && method.startsWith("phone");
  const passwordMethod = !isRegister && method.endsWith("password");
  const selected = methods.find((item) => item.value === method)!;

  useEffect(() => {
    try {
      const stored = JSON.parse(window.localStorage.getItem("pricelens.savedAccounts") ?? "[]");
      if (Array.isArray(stored)) setSavedAccounts(stored.filter((item): item is SavedAccount => Boolean(item && typeof item.email === "string" && typeof item.name === "string")).slice(0, 3));
    } catch { setSavedAccounts([]); }
  }, []);

  function rememberAccount(identifier: string, userName: string) {
    if (!identifier.includes("@")) return;
    try {
      const next = [{ name: userName || identifier.split("@")[0], email: identifier }, ...savedAccounts.filter((item) => item.email !== identifier)].slice(0, 3);
      window.localStorage.setItem("pricelens.savedAccounts", JSON.stringify(next));
      setSavedAccounts(next);
    } catch { /* storage may be disabled */ }
  }

  useEffect(() => {
    panel.current?.querySelector<HTMLElement>(step === "choose" ? "[data-auth-method]" : "input")?.focus();
  }, [step, mode, method]);

  function reset(nextMode: AuthMode) {
    if (pending.current) return;
    setMode(nextMode);
    setStep(nextMode === "register" ? "details" : "choose");
    setMethod("email-otp");
    setCode("");
    setPassword("");
    setPasswordConfirmation("");
    setShowPassword(false);
    setError("");
    setDevelopmentCode(false);
  }

  function complete(created: boolean, userName: string) {
    toast({ title: created ? `Account created — welcome, ${userName}!` : `Welcome back, ${userName}!` });
    onDone?.(created, userName);
    if (!onDone) {
      if (next?.startsWith("/") && !next.startsWith("//")) router.push(next);
      router.refresh();
    }
  }

  async function submitDetails(event: React.FormEvent) {
    event.preventDefault();
    if (pending.current) return;
    if (isRegister && password !== passwordConfirmation) {
      setError("Passwords do not match.");
      return;
    }
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const identifier = phoneMethod ? { phone: phone.trim() } : { email: email.trim() };
      const response = await fetch(passwordMethod ? "/api/auth/password" : "/api/auth/otp/request", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(passwordMethod ? { ...identifier, password } : {
          ...identifier,
          ...(isRegister ? { phone: phone.trim(), name: name.trim(), password, passwordConfirmation } : {}),
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not sign in. Please try again.");
      if (passwordMethod) {
        setPassword("");
        rememberAccount(email.trim(), result.user.name);
        complete(false, result.user.name);
      } else {
        setCodeTarget(phoneMethod ? { phone: result.phone ?? phone.trim() } : { email: result.email ?? email.trim() });
        setCode("");
        setDevelopmentCode(Boolean(result.devCode));
        setStep("code");
        toast({
          title: result.devCode ? "Development code ready" : "Code sent",
          description: result.devCode ? `Local development code: ${result.devCode}`
            : phoneMethod ? "Check your text messages for the 6-digit code." : "Check your email for the 6-digit code.",
        });
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not sign in. Please try again.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  async function verify(event: React.FormEvent) {
    event.preventDefault();
    if (pending.current || code.length !== 6) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth/otp/verify", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...codeTarget, code }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "The code could not be verified. Please try again.");
      rememberAccount("email" in codeTarget ? codeTarget.email : "", result.user.name);
      complete(Boolean(result.created), result.user.name);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The code could not be verified. Please try again.");
      setCode("");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return <div ref={panel} className="space-y-4" data-auth-panel>
    {intent && <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">Sign in <span className="font-semibold text-foreground">{intent}</span>.</p>}
    {step !== "code" && <div className="flex gap-1 rounded-full border bg-muted/40 p-1" role="group" aria-label="Account access">
      {(["login", "register"] as const).map((value) => <button key={value} type="button" disabled={busy} aria-pressed={mode === value} onClick={() => reset(value)} className={cn("flex-1 rounded-full px-3 py-1.5 text-[13px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50", mode === value ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
        {value === "login" ? "Sign in" : "Create account"}
      </button>)}
    </div>}

    {step === "choose" ? <div className="space-y-3">
      {savedAccounts.length ? <div className="space-y-2"><p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Continue as</p>{savedAccounts.map((account) => <button key={account.email} type="button" onClick={() => { setEmail(account.email); setMethod("email-password"); setError(""); setStep("details"); }} className="flex w-full items-center gap-3 rounded-xl border p-2.5 text-left hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><span className="flex size-9 items-center justify-center rounded-full bg-primary/10 text-sm font-bold text-primary">{account.name.slice(0, 2).toUpperCase()}</span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{account.name}</span><span className="block truncate text-[11px] text-muted-foreground">{account.email}</span></span><ChevronRight className="size-4 text-muted-foreground" /></button>)}</div> : null}
      <p className="text-xs text-muted-foreground">Accounts you signed in with on this device. Use the form below for a different account.</p>
      <div className="space-y-2 rounded-xl border bg-muted/30 p-2">
        <div className="grid grid-cols-2 rounded-lg bg-muted p-1" role="group" aria-label="Sign-in identifier">
          {[{ value: "email", label: "Email" }, { value: "phone", label: "Phone" }].map((item) => <button key={item.value} type="button" onClick={() => setMethod(item.value === "email" ? "email-otp" : "phone-otp")} className={cn("rounded-md px-3 py-2 text-xs font-semibold", (method.startsWith(item.value) ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground"))}>{item.label}</button>)}
        </div>
        <div className="grid grid-cols-2 rounded-lg bg-muted p-1" role="group" aria-label="Sign-in method">
          {[{ value: "password", label: "Password" }, { value: "otp", label: "One-time code" }].map((item) => <button key={item.value} type="button" onClick={() => setMethod(`${method.startsWith("phone") ? "phone" : "email"}-${item.value}` as Method)} className={cn("rounded-md px-3 py-2 text-xs font-semibold", (method.endsWith(item.value) ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground"))}>{item.label}</button>)}
        </div>
      </div>
      <Button type="button" className="w-full rounded-full" onClick={() => { setError(""); setStep("details"); }}>Continue</Button>
    </div> : <form onSubmit={step === "code" ? verify : submitDetails} className="space-y-3" aria-busy={busy}>
      {!isRegister || step === "code" ? <Button type="button" variant="ghost" size="sm" disabled={busy} className="h-auto max-w-full justify-start px-0 text-xs text-muted-foreground" onClick={() => { setStep(step === "code" ? "details" : "choose"); setCode(""); setPassword(""); setPasswordConfirmation(""); setError(""); setDevelopmentCode(false); }}>
        <ArrowLeft className="size-3 shrink-0" /> {step === "code" ? "Change sign-in details" : "Change sign-in method"}
      </Button> : null}

      {step === "code" ? <>
        <div className="rounded-xl bg-muted/60 p-3">
          <p className="text-sm font-semibold">{developmentCode ? "Development sign-in" : "phone" in codeTarget ? "Check your text messages" : "Check your email"}</p>
          <p className="mt-1 break-words text-xs text-muted-foreground">{developmentCode ? "Enter the code shown in the notification." : `Enter the 6-digit code sent to ${"phone" in codeTarget ? codeTarget.phone : codeTarget.email}.`}</p>
        </div>
        <div className="space-y-1.5"><Label htmlFor={`${id}-code`}>Sign-in code</Label><OtpCodeInput id={`${id}-code`} value={code} onChange={setCode} disabled={busy} /></div>
      </> : <>
        <p className="text-sm font-semibold">{isRegister ? "Your account details" : selected.label}</p>
        {isRegister ? <>
          <div className="space-y-1"><Label htmlFor={`${id}-name`}>Your name <span className="font-normal text-muted-foreground">(required)</span></Label><Input id={`${id}-name`} value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" required disabled={busy} /></div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1"><Label htmlFor={`${id}-email`}>Email <span className="font-normal text-muted-foreground">(required)</span></Label><Input id={`${id}-email`} type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" placeholder="you@example.com" required disabled={busy} /></div>
            <div className="space-y-1"><Label htmlFor={`${id}-phone`}>Phone <span className="font-normal text-muted-foreground">(required)</span></Label><Input id={`${id}-phone`} type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} autoComplete="tel" placeholder="+880 1XXX-XXXXXX" aria-describedby={`${id}-phone-help`} required disabled={busy} /></div>
          </div>
          <p id={`${id}-phone-help`} className="text-xs text-muted-foreground">Include your country code, starting with +.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1"><Label htmlFor={`${id}-password`}>Password <span className="font-normal text-muted-foreground">(required)</span></Label><Input id={`${id}-password`} type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" minLength={6} required disabled={busy} /></div>
            <div className="space-y-1"><Label htmlFor={`${id}-password-confirmation`}>Confirm password <span className="font-normal text-muted-foreground">(required)</span></Label><Input id={`${id}-password-confirmation`} type="password" value={passwordConfirmation} onChange={(event) => setPasswordConfirmation(event.target.value)} autoComplete="new-password" minLength={6} required disabled={busy} aria-invalid={Boolean(passwordConfirmation && passwordConfirmation !== password)} aria-describedby={passwordConfirmation && passwordConfirmation !== password ? `${id}-password-help` : undefined} /></div>
          </div>
          {passwordConfirmation && passwordConfirmation !== password && <p id={`${id}-password-help`} className="text-xs text-destructive">Passwords do not match.</p>}
        </> : <>
          <div className="space-y-1"><Label htmlFor={`${id}-identifier`}>{phoneMethod ? "Phone" : "Email"}</Label><Input id={`${id}-identifier`} type={phoneMethod ? "tel" : "email"} value={phoneMethod ? phone : email} onChange={(event) => phoneMethod ? setPhone(event.target.value) : setEmail(event.target.value)} autoComplete={passwordMethod ? "username" : phoneMethod ? "tel" : "email"} placeholder={phoneMethod ? "+880 1XXX-XXXXXX" : "you@example.com"} aria-describedby={phoneMethod ? `${id}-phone-help` : undefined} required disabled={busy} /></div>
          {(phoneMethod || isRegister) && <p id={`${id}-phone-help`} className="text-xs text-muted-foreground">Include your country code, starting with +.</p>}
        </>}
        {passwordMethod ? <div className="space-y-1"><Label htmlFor={`${id}-password`}>Password</Label><div className="relative"><Input id={`${id}-password`} type={showPassword ? "text" : "password"} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" placeholder="Your password" required disabled={busy} className="pr-10" /><button type="button" onClick={() => setShowPassword((value) => !value)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground" aria-label={showPassword ? "Hide password" : "Show password"}>{showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button></div><p className="text-[11px] text-muted-foreground">Password reveal available; wrong attempts are rate-limited.</p><button type="button" className="text-left text-xs font-semibold text-primary hover:underline" onClick={() => toast({ title: "Password recovery", description: "Use a one-time code to sign in, then set a new password from your account settings." })}>Forgot password?</button></div>
          : <p className="text-xs text-muted-foreground">{isRegister ? "We’ll email a code to verify your email and create your account." : phoneMethod ? "We’ll text a one-time code to your account’s phone number." : "We’ll email a one-time code to your account."}</p>}
      </>}

      {error && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p>}
      <Button type="submit" className="w-full rounded-full" disabled={busy || (step === "code" ? code.length !== 6 : isRegister ? !name.trim() || !email.trim() || !phone.trim() || !password || !passwordConfirmation : !(phoneMethod ? phone.trim() : email.trim()) || (passwordMethod && !password))}>
        {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : passwordMethod || step === "code" ? <KeyRound className="size-4" aria-hidden /> : <Send className="size-4" aria-hidden />}
        {busy ? "Please wait…" : step === "code" ? isRegister ? "Verify & create account" : "Verify & sign in" : passwordMethod ? "Sign in with password" : isRegister ? "Email me an activation code" : phoneMethod ? "Text me a sign-in code" : "Email me a sign-in code"}
      </Button>
    </form>}
  </div>;
}
