"use client";

// PWA registrar + install prompt + offline indicator. Registers /sw.js
// (network-first pages with offline fallback, stale-while-revalidate for
// pricing APIs = offline browsing of the last prices), surfaces the
// beforeinstallprompt when the browser offers it, and shows a small banner
// when the connection drops (connection state via useSyncExternalStore).
import { useEffect, useState, useSyncExternalStore } from "react";
import { Download, WifiOff, X } from "lucide-react";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const OFFLINE_WARM_MS = 6 * 60 * 60 * 1000;

// navigator.onLine as an external store (SSR-safe, no setState-in-effect)
const onlineSubscribe = (cb: () => void) => {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
};
const onlineSnapshot = () => (typeof navigator === "undefined" ? true : navigator.onLine);
const onlineServerSnapshot = () => true;

export function PwaRegistrar() {
  const online = useSyncExternalStore(onlineSubscribe, onlineSnapshot, onlineServerSnapshot);
  const [installEvent, setInstallEvent] = useState<InstallPromptEvent | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/" })
        .then((registration) => {
          const country = window.location.pathname.match(/^\/([a-z]{2})(?:\/|$)/)?.[1] ??
            window.localStorage.getItem("pricelens:last-country") ?? "bd";
          window.localStorage.setItem("pricelens:last-country", country);
          const warmKey = `pricelens:offline-warmed:${country}`;
          const lastWarm = Number(window.localStorage.getItem(warmKey) ?? 0);
          if (!Number.isFinite(lastWarm) || Date.now() - lastWarm >= OFFLINE_WARM_MS) {
            const worker = registration.active ?? registration.waiting ?? registration.installing;
            worker?.postMessage({ type: "pricelens:warm-offline", country });
            window.localStorage.setItem(warmKey, String(Date.now()));
          }
        })
        .catch(() => { /* dev quirk or unsupported — non-fatal */ });
    }
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as InstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  const install = async () => {
    if (!installEvent) return;
    await installEvent.prompt();
    await installEvent.userChoice;
    setInstallEvent(null);
  };

  return (
    <>
      {/* offline banner */}
      {!online ? (
        <div className="fixed inset-x-0 top-0 z-[60] flex items-center justify-center gap-2 bg-amber-500 px-3 py-1.5 text-center text-[11px] font-semibold text-amber-950">
          <WifiOff className="size-3.5" />
          Offline — showing the last prices we saved on this device
        </div>
      ) : null}

      {/* install (A2HS) pill */}
      {installEvent && !dismissed ? (
        <div className="fixed bottom-20 left-3 z-40 flex items-center gap-2 rounded-full border bg-popover py-1.5 pl-3 pr-1.5 shadow-lg sm:bottom-4">
          <span className="text-[11px] font-semibold">Install MyPriceLens</span>
          <button
            onClick={install}
            className="flex items-center gap-1 rounded-full bg-primary px-2.5 py-1 text-[11px] font-bold text-primary-foreground hover:opacity-90"
          >
            <Download className="size-3" /> Install
          </button>
          <button
            onClick={() => setDismissed(true)}
            aria-label="Dismiss install prompt"
            className="flex size-6 items-center justify-center rounded-full text-muted-foreground hover:bg-accent"
          >
            <X className="size-3" />
          </button>
        </div>
      ) : null}
    </>
  );
}
