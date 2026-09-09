"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Bot, Loader2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useAuthModal, openAuth } from "./auth-store";

const AuthModal = dynamic(() => import("./auth-modal").then((module) => module.AuthModal), {
  ssr: false,
});

const AiAssistant = dynamic(() => import("./ai-assistant").then((module) => module.AiAssistant), {
  ssr: false,
  loading: () => <AssistantLauncher loading />,
});

const PwaRegistrar = dynamic(() => import("./pwa-registrar").then((module) => module.PwaRegistrar), {
  ssr: false,
});

const Toaster = dynamic(() => import("@/components/ui/toaster").then((module) => module.Toaster), {
  ssr: false,
});

type Props = {
  countries: { slug: string; currencySymbol: string; name: string }[];
  defaultCountry: string;
  assistantEnabled: boolean;
};

function AssistantLauncher({ loading = false, onClick }: { loading?: boolean; onClick?: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Open market assistant"
      aria-busy={loading}
      className="fixed bottom-4 right-4 z-50 flex size-12 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform hover:scale-105"
    >
      {loading ? <Loader2 className="size-5 animate-spin" /> : <Bot className="size-5" />}
    </button>
  );
}

/**
 * Keeps optional site-wide widgets out of the critical hydration path.
 * Authentication, the assistant, and toast UI load when requested. PWA work
 * waits until the page load finishes and the browser has idle time.
 */
export function DeferredGlobalWidgets({ countries, defaultCountry, assistantEnabled }: Props) {
  const pathname = usePathname();
  const authOpen = useAuthModal((state) => state.open);
  const [authLoaded, setAuthLoaded] = useState(false);
  const [idleLoaded, setIdleLoaded] = useState(false);
  const [assistantLoaded, setAssistantLoaded] = useState(false);
  const { toasts } = useToast();
  const isAdmin = pathname?.startsWith("/admin");

  useEffect(() => {
    const onOpenAuth = () => {
      openAuth();
      setAuthLoaded(true);
    };
    window.addEventListener("pl:open-auth", onOpenAuth);
    return () => window.removeEventListener("pl:open-auth", onOpenAuth);
  }, []);

  useEffect(() => {
    if (authOpen) setAuthLoaded(true);
  }, [authOpen]);

  useEffect(() => {
    if (isAdmin) setAssistantLoaded(false);
  }, [isAdmin]);

  useEffect(() => {
    if (isAdmin || idleLoaded) return;
    let idle: number | undefined;
    let timer: number | undefined;
    const schedule = () => {
      if (typeof window.requestIdleCallback === "function") {
        idle = window.requestIdleCallback(() => setIdleLoaded(true), { timeout: 3000 });
      } else {
        timer = window.setTimeout(() => setIdleLoaded(true), 1500);
      }
    };
    if (document.readyState === "complete") schedule();
    else window.addEventListener("load", schedule, { once: true });
    return () => {
      window.removeEventListener("load", schedule);
      if (idle !== undefined) window.cancelIdleCallback(idle);
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [isAdmin, idleLoaded]);

  return (
    <>
      {authLoaded ? <AuthModal /> : null}
      {!isAdmin ? (
        <>
          {assistantEnabled ? (
            assistantLoaded ? <AiAssistant
              countries={countries}
              defaultCountry={defaultCountry}
              enabled={assistantEnabled}
              initiallyOpen
            /> : <AssistantLauncher onClick={() => setAssistantLoaded(true)} />
          ) : null}
          {idleLoaded ? <PwaRegistrar /> : null}
          {toasts.length > 0 ? <Toaster /> : null}
        </>
      ) : null}
    </>
  );
}
