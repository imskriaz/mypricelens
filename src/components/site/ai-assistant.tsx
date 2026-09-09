"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Bot, Send, X, LifeBuoy, Loader2, Sparkles, MessageCircleQuestion, BookOpen } from "lucide-react";
import { cn } from "@/lib/utils";
import { useUiModal } from "./modal-store";

// Floating market assistant — available on every screen (hidden inside /admin).
// Answers price questions with catalog context (see /api/chat) and can
// hand off to the human Support & tickets page.
type Msg = { role: "user" | "assistant"; content: string };

const SUGGESTIONS = [
  "Where is onion cheapest today?",
  "Is beef rising or falling?",
  "How do community prices work?",
  "Find the best rice price",
];

export function AiAssistant({
  countries,
  defaultCountry,
  enabled,
  initiallyOpen = false,
}: {
  countries: { slug: string; currencySymbol: string; name: string }[];
  defaultCountry: string;
  enabled: boolean;
  initiallyOpen?: boolean;
}) {
  const pathname = usePathname();
  const openUiModal = useUiModal((s) => s.openUiModal);
  // active country = first URL segment on country pages, else the default
  const active =
    countries.find((c) => pathname?.split("/")[1] === c.slug) ??
    countries.find((c) => c.slug === defaultCountry) ??
    countries[0] ?? { slug: "bd", currencySymbol: "৳", name: "Bangladesh" };
  const countrySlug = active.slug;
  const [open, setOpen] = useState(initiallyOpen);
  const [busy, setBusy] = useState(false);
  const [input, setInput] = useState("");
  const [contextLabel, setContextLabel] = useState<string | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([
    {
      role: "assistant",
      content:
        "Hi! I'm the MyPriceLens market assistant — ask me where something is cheapest, what's moving in the market, or how the data works. I use recorded MyPriceLens data and can see the page you're on.",
    },
  ]);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [msgs, open]);

  // hidden when disabled by config or inside the admin console
  if (!enabled || pathname?.startsWith("/admin")) return null;

  // page context — pre-fills the assistant with what the user is looking at
  const pageContext = () => {
    const parts = (pathname ?? "").split("/").filter(Boolean); // e.g. ["bd","marketplace","products","onion"]
    const productSlug = parts.length >= 4 && parts[1] === "marketplace" && parts[2] === "products" ? parts[3] : undefined;
    return {
      path: pathname ?? "/",
      title: typeof document !== "undefined" ? document.title.slice(0, 90) : undefined,
      productSlug,
    };
  };

  // suggestions adapt to the current page
  const pageAwareSuggestions = (() => {
    const parts = (pathname ?? "").split("/").filter(Boolean);
    if (parts.length >= 4 && parts[1] === "marketplace" && parts[2] === "products") {
      return ["Is now a good time to buy this?", "Where else can I buy it?", "Will the price drop more?"];
    }
    if (pathname?.includes("/cart")) {
      return ["Which shop is cheapest for my cart?", "How do I split my basket?", "What prices dropped today?"];
    }
    if (pathname?.includes("/community/")) {
      return ["How do I submit a provider?", "What does a cold storage provider do?", "How does claiming a listing work?"];
    }
    return SUGGESTIONS;
  })();

  const send = async (text: string) => {
    const q = text.trim();
    if (!q || busy) return;
    setInput("");
    const next: Msg[] = [...msgs, { role: "user", content: q }];
    setMsgs(next);
    setBusy(true);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ country: countrySlug, messages: next, page: pageContext() }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed");
      setMsgs((m) => [...m, { role: "assistant", content: json.reply }]);
      setContextLabel(json.contextLabel ?? null);
    } catch (err) {
      setMsgs((m) => [
        ...m,
        {
          role: "assistant",
          content:
            "Hmm, I couldn't reach my brain just now. If it keeps happening, our humans can help — " +
            "open a ticket from the Support page.",
        },
      ]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {/* launcher */}
      <button
        type="button"
        autoFocus={initiallyOpen}
        onClick={() => setOpen((v) => !v)}
        aria-label={open ? "Close market assistant" : "Open market assistant"}
        className={cn(
          "fixed bottom-4 right-4 z-50 flex size-12 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform hover:scale-105",
          open && "rotate-0"
        )}
      >
        {open ? <X className="size-5" /> : <Bot className="size-5" />}
      </button>

      {/* panel */}
      {open ? (
        <div className="fixed bottom-20 right-4 z-50 flex h-[min(560px,72vh)] w-[min(400px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border bg-popover shadow-xl">
          {/* header */}
          <div className="flex items-center gap-2 border-b bg-primary/5 px-3.5 py-2.5">
            <span className="flex size-8 items-center justify-center rounded-full bg-primary text-primary-foreground">
              <Bot className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold leading-none">MyPriceLens market assistant</p>
              <p className="mt-0.5 flex items-center gap-1 text-[10px] text-muted-foreground">
                <Sparkles className="size-2.5 text-amber-500" /> Current prices · {countrySlug.toUpperCase()} · no account needed
              </p>
            </div>
            <button
              type="button"
              onClick={() => { setOpen(false); openUiModal("support", { page: pathname ?? "" }); }}
              className="flex items-center gap-1 rounded-full border bg-card px-2.5 py-1 text-[10px] font-semibold text-muted-foreground hover:bg-accent"
              title="Contact support"
            >
              <LifeBuoy className="size-3" /> Contact support
            </button>
          </div>

          {/* page context chip — what the assistant can see */}
          {contextLabel || pageContext().productSlug ? (
            <div className="flex items-center gap-1.5 border-b bg-primary/5 px-3.5 py-1.5 text-[10px] text-muted-foreground">
              <BookOpen className="size-3 shrink-0 text-primary" />
              <span className="truncate">{contextLabel ?? "Sees the page you're on"}</span>
            </div>
          ) : null}

          {/* messages */}
          <div ref={listRef} className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-3.5 py-3">
            {msgs.map((m, i) => (
              <div
                key={i}
                className={cn(
                  "max-w-[85%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-[13px] leading-relaxed",
                  m.role === "user"
                    ? "ml-auto rounded-br-md bg-primary text-primary-foreground"
                    : "mr-auto rounded-bl-md bg-muted"
                )}
              >
                {m.content}
              </div>
            ))}
            {busy ? (
              <div className="mr-auto flex items-center gap-1.5 rounded-2xl bg-muted px-3 py-2 text-[13px] text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" /> checking recorded prices…
              </div>
            ) : null}
            {msgs.length <= 1 && !busy ? (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {pageAwareSuggestions.map((s) => (
                  <button
                    key={s}
                    onClick={() => send(s)}
                    className="flex items-center gap-1 rounded-full border bg-card px-2.5 py-1 text-[11px] font-medium text-muted-foreground hover:bg-accent hover:text-foreground"
                  >
                    <MessageCircleQuestion className="size-3" /> {s}
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          {/* composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              send(input);
            }}
            className="flex items-center gap-2 border-t px-3 py-2.5"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about any price…"
              className="h-9 min-w-0 flex-1 rounded-full border bg-card px-3.5 text-[13px] outline-none focus:ring-2 focus:ring-ring"
              aria-label="Message the assistant"
              maxLength={500}
            />
            <button
              type="submit"
              disabled={busy || !input.trim()}
              className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground disabled:opacity-40"
              aria-label="Send"
            >
              <Send className="size-4" />
            </button>
          </form>
        </div>
      ) : null}
    </>
  );
}
