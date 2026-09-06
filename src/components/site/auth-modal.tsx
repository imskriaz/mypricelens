"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { BrandMark } from "./brand-mark";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { useAuthModal } from "./auth-store";

const AuthPanel = dynamic(() => import("./auth-panel").then((module) => module.AuthPanel), {
  loading: () => <p role="status" className="py-6 text-center text-sm text-muted-foreground">Loading sign in…</p>,
});

// Global staged sign-in modal, reachable from any screen.
// The /login URL still works and renders the same panel full-page.
// Other modals can trigger it via the "pl:open-auth" window event.
export function AuthModal() {
  const router = useRouter();
  const { open, mode, intent, email, closeModal, openAuth } = useAuthModal();
  const [otpReady, setOtpReady] = useState(false);

  useEffect(() => {
    fetch("/api/auth/availability", { cache: "no-store" }).then((response) => response.ok ? response.json() : null).then((value) => setOtpReady(value?.otpReady === true)).catch(() => setOtpReady(false));
  }, []);

  useEffect(() => {
    const handler = () => openAuth({ mode: "login" });
    window.addEventListener("pl:open-auth", handler);
    return () => window.removeEventListener("pl:open-auth", handler);
  }, [openAuth]);

  const done = () => {
    closeModal();
    router.refresh(); // pick up the new session where the user already is
  };

  return (
    <Dialog open={open} onOpenChange={(v) => (v ? null : closeModal())}>
      <DialogContent className="max-h-[92vh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <BrandMark className="size-8 shrink-0 rounded-lg" />
            {mode === "register" ? "Create your account" : "Sign in"}
          </DialogTitle>
          <DialogDescription className="text-xs leading-relaxed">
            {mode === "register"
              ? "Create your account with your name, email, phone, and a password. We’ll email a code to verify your address."
              : "Use your email or phone, with a one-time code or password."}
          </DialogDescription>
        </DialogHeader>
        <AuthPanel
          key={`${mode}-${email ?? ""}`}
          initialMode={mode}
          initialEmail={email ?? undefined}
          intent={intent}
          otpReady={otpReady}
          onDone={done}
        />
      </DialogContent>
    </Dialog>
  );
}
