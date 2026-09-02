"use client";

// UI modal system — pages that used to live as standalone forms (submit a
// provider, open a support ticket, send feedback, advertise, request a
// service) now open as MODALS inside the main site. The standalone pages
// remain for direct URLs and SEO; every in-site CTA opens these modals so
// users never leave the page they're on.
import { create } from "zustand";

export type UiModalKind =
  | "submit-source" // submit a provider (shop/manufacturer/transport/…)
  | "support" // new support ticket
  | "feedback" // site feedback & ideas
  | "ad-contact" // "advertise here" contact
  | "service-request" // request a provider service (needs service payload)
  | "service-submit"; // suggest / list a service

export type UiModalPayload = {
  type?: string; // provider type for submit-source
  placement?: string; // ad placement key
  service?: { id: string; title: string; providerName?: string; unit?: string };
  page?: string; // where the modal was opened from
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
