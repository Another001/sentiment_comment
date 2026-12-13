"use client";

import { create } from "zustand";
import type { SessionHistoryItem } from "@/types/sentiment";

export const DESK_THEME_STORAGE_KEY = "gamereview_desk_theme";
export const SESSION_HISTORY_STORAGE_KEY = "gamereview_session_history";
const MAX_HISTORY_ITEMS = 25;

export interface DeskUiState {
  deskTheme: "dark" | "light";
  setDeskTheme: (theme: "dark" | "light") => void;
  hydrateFromStorage: () => void;
  briefDrawerOpen: boolean;
  setBriefDrawerOpen: (open: boolean) => void;
  activeGameSlug: string | null;
  activeGameName: string | null;
  setActiveGame: (slug: string | null, name: string | null) => void;
  sessionHistory: SessionHistoryItem[];
  addHistoryItem: (item: SessionHistoryItem) => void;
  clearHistory: () => void;
}

export const useDeskStore = create<DeskUiState>((set) => ({
  deskTheme: "dark",
  setDeskTheme: (deskTheme) => {
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(DESK_THEME_STORAGE_KEY, deskTheme);
        document.documentElement.setAttribute("data-theme", deskTheme);
      } catch {
        // ignore storage errors
      }
    }
    set({ deskTheme });
  },
  hydrateFromStorage: () => {
    if (typeof window === "undefined") return;
    try {
      const savedTheme = window.localStorage.getItem(DESK_THEME_STORAGE_KEY);
      if (savedTheme === "dark" || savedTheme === "light") {
        document.documentElement.setAttribute("data-theme", savedTheme);
        set({ deskTheme: savedTheme });
      } else {
        document.documentElement.setAttribute("data-theme", "dark");
      }
      const rawHist = window.localStorage.getItem(SESSION_HISTORY_STORAGE_KEY);
      if (rawHist) {
        const parsed = JSON.parse(rawHist) as SessionHistoryItem[];
        if (Array.isArray(parsed)) {
          set({ sessionHistory: parsed.slice(0, MAX_HISTORY_ITEMS) });
        }
      }
    } catch {
      // ignore storage errors
    }
  },
  briefDrawerOpen: false,
  setBriefDrawerOpen: (briefDrawerOpen) => set({ briefDrawerOpen }),
  activeGameSlug: null,
  activeGameName: null,
  setActiveGame: (activeGameSlug, activeGameName) =>
    set({ activeGameSlug, activeGameName }),
  sessionHistory: [],
  addHistoryItem: (item) =>
    set((state) => {
      const next = [item, ...state.sessionHistory].slice(0, MAX_HISTORY_ITEMS);
      if (typeof window !== "undefined") {
        try {
          window.localStorage.setItem(SESSION_HISTORY_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
      }
      return { sessionHistory: next };
    }),
  clearHistory: () => {
    if (typeof window !== "undefined") {
      try {
        window.localStorage.removeItem(SESSION_HISTORY_STORAGE_KEY);
      } catch {
        // ignore
      }
    }
    set({ sessionHistory: [] });
  },
}));
