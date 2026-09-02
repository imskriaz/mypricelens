"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { BrandMark } from "./brand-mark";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { useAuthModal } from "./auth-store";
import { AuthPanel } from "./auth-panel";

// Global sign-in modal — passwordless, reachable from any screen.
// The /login URL still works and renders the same panel full-page.
// Other modals can trigger it via the "pl:open-auth" window event.
export function AuthModal() {
  const router = useRouter();
  const { open, mode, intent, email, closeModal, openAuth } = useAuthModal();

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
            {mode === "register" ? "Create your account" : "Sign in — no password"}
          </DialogTitle>
          <DialogDescription className="text-xs leading-relaxed">
            {mode === "register"
              ? "One email code activates your account — name, email and you're in. Phone is optional."
              : "We email you a one-time code. No passwords anywhere on this site."}
          </DialogDescription>
        </DialogHeader>
        <AuthPanel
          key={`${mode}-${email ?? ""}`}
          initialMode={mode}
          initialEmail={email ?? undefined}
          intent={intent}
          showDemoHint
          onDone={done}
        />
      </DialogContent>
    </Dialog>
  );
}
