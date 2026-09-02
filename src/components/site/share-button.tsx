"use client";

import { useState } from "react";
import { Check, Share2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

// Shareable price card — uses the native share sheet on mobile (WhatsApp,
// Messenger, …) and falls back to copying a ready-to-paste price summary with
// the product link.
export function ShareButton({ title, text }: { title: string; text: string }) {
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);

  const share = async () => {
    const url = typeof window !== "undefined" ? window.location.href : "";
    const fullText = `${text}\n${url}`;
    try {
      if (navigator.share) {
        await navigator.share({ title, text: fullText });
        return;
      }
      await navigator.clipboard.writeText(fullText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      toast({
        title: "Price card copied",
        description: "Paste it anywhere — WhatsApp, Messenger, or a text.",
      });
    } catch {
      // user dismissed the share sheet / clipboard denied — stay quiet
    }
  };

  return (
    <button
      type="button"
      onClick={share}
      aria-label={`Share ${title}`}
      title="Share this price"
      className={cn(
        "flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-[13px] font-semibold transition-colors",
        copied
          ? "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300"
          : "bg-card hover:bg-accent"
      )}
    >
      {copied ? <Check className="size-4" /> : <Share2 className="size-4" />}
      <span className="hidden sm:inline">{copied ? "Copied" : "Share"}</span>
    </button>
  );
}
