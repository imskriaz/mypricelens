"use client";

// UI modal system — site forms (submit a provider, support, feedback,
// advertise, and service requests) open as MODALS inside the main site.
import { create } from "zustand";

export type UiModalKind =
  | "submit-source" // submit a provider (shop/manufacturer/transport/…)
  | "support" // new support ticket
  | "feedback" // site feedback & ideas
  | "community-post" // status update + provider submission composer
  | "ad-contact" // "advertise here" contact
  | "service-request" // request a provider service (needs service payload)
  | "service-submit"; // suggest / list a service

export type UiModalPayload = {
  type?: string; // provider type for submit-source
  placement?: string; // ad placement key
  service?: { id: string; title: string; providerName?: string; unit?: string };
  page?: string; // where the modal was opened from
  country?: string; // country context for status updates
  tab?: "update" | "provider"; // initial social composer tab
};

type UiModalState = {
  kind: UiModalKind | null;
  payload: UiModalPayload;
  openUiModal: (kind: UiModalKind, payload?: UiModalPayload) => void;
  closeUiModal: () => void;
};

export const useUiModal = create<UiModalState>((set) => ({
  kind: null,
  payload: {},
  openUiModal: (kind, payload = {}) => set({ kind, payload }),
  closeUiModal: () => set({ kind: null, payload: {} }),
}));
