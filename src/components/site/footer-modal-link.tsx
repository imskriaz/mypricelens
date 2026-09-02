"use client";

// Footer link that opens the shared UI modal (ModalHost) instead of
// navigating to a standalone page. Falls back to the plain route if JS
// is unavailable (href is real).
import { useUiModal } from "./modal-store";

export function FooterModalLink({
  kind,
  label,
}: {
  kind: "submit-source" | "feedback" | "support" | "ad-contact";
  label: string;
}) {
  const href =
    kind === "submit-source"
      ? "/submit-source"
      : kind === "feedback"
        ? "/feedback"
        : kind === "ad-contact"
          ? "/advertise"
          : "/support";
  return (
    <a
      href={href}
      onClick={(e) => {
        e.preventDefault();
        useUiModal.getState().openUiModal(kind, {});
      }}
      className="cursor-pointer hover:text-primary"
    >
      {label}
    </a>
  );
}
