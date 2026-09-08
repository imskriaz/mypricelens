"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useAuthModal, openAuth } from "./auth-store";

const AuthModal = dynamic(() => import("./auth-modal").then((module) => module.AuthModal), {
  ssr: false,
});

const AiAssistant = dynamic(() => import("./ai-assistant").then((module) => module.AiAssistant), {
  ssr: false,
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

/**
 * Keeps optional site-wide widgets out of the critical hydration path.
 * Authentication is loaded on demand; the assistant and PWA code wait until
 * the browser has had a chance to paint the page.
 */
export function DeferredGlobalWidgets({ countries, defaultCountry, assistantEnabled }: Props) {
  const pathname = usePathname();
  const authOpen = useAuthModal((state) => state.open);
  const [authLoaded, setAuthLoaded] = useState(false);
  const [idleLoaded, setIdleLoaded] = useState(false);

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
    if (pathname?.startsWith("/admin")) return;
    const timer = window.setTimeout(() => setIdleLoaded(true), 1500);
    return () => window.clearTimeout(timer);
  }, [pathname]);

  return (
    <>
      {authLoaded ? <AuthModal /> : null}
      {idleLoaded && !pathname?.startsWith("/admin") ? (
        <>
          {assistantEnabled ? (
            <AiAssistant
              countries={countries}
              defaultCountry={defaultCountry}
              enabled={assistantEnabled}
            />
          ) : null}
          <PwaRegistrar />
          <Toaster />
        </>
      ) : null}
    </>
  );
}
