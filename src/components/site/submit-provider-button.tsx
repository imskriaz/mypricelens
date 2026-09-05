"use client";

// SubmitProviderButton — opens the shared submit-source modal (in the main
// site) instead of navigating to the standalone page.
import { PlusCircle } from "lucide-react";
import { useUiModal } from "./modal-store";
import { cn } from "@/lib/utils";

export function SubmitProviderButton({ type, label, className }: { type?: string; label: string; className?: string }) {
  const { openUiModal } = useUiModal();
  return (
    <button
      onClick={() => openUiModal("submit-source", { type, page: typeof window !== "undefined" ? window.location.pathname : undefined })}
      className={cn("flex items-center gap-1.5 rounded-full border bg-card px-3.5 py-2 text-[13px] font-semibold hover:bg-accent", className)}
    >
      <PlusCircle className="size-4 text-primary" /> {label}
    </button>
  );
}
