"use client";

import { create } from "zustand";

// Global passwordless auth modal — reachable from every screen via
// openAuth(). The modal keeps its own login/registration modes; the /login
// URL still works and renders the same panel full-page.
export type AuthMode = "login" | "register";

type AuthModalState = {
  open: boolean;
  mode: AuthMode;
  intent: string | null; // why sign-in is needed, e.g. "to place your bid"
  email: string | null; // carry an email between flows
  openAuth: (opts?: { mode?: AuthMode; intent?: string; email?: string }) => void;
  closeModal: () => void;
};

export const useAuthModal = create<AuthModalState>((set) => ({
  open: false,
  mode: "login",
  intent: null,
  email: null,
  openAuth: (opts) =>
    set({
      open: true,
      mode: opts?.mode ?? "login",
      intent: opts?.intent ?? null,
      email: opts?.email ?? null,
    }),
  closeModal: () => set({ open: false, intent: null, email: null }),
}));

// imperative helper for use outside React (event handlers etc.)
export const openAuth = (opts?: { mode?: AuthMode; intent?: string; email?: string }) =>
  useAuthModal.getState().openAuth(opts);
