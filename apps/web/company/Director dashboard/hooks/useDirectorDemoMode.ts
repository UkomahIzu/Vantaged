"use client";

export const STORAGE_KEY_DIRECTOR_DEMO = "vantaged_director_demo_mode";

/**
 * Demo mode has been permanently disabled — Vantaged always runs on live Supabase data.
 */
export function getIsDirectorDemoMode(): boolean {
  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(STORAGE_KEY_DIRECTOR_DEMO);
    } catch {}
  }
  return false;
}

export function setDirectorDemoMode(_enabled: boolean): void {
  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(STORAGE_KEY_DIRECTOR_DEMO);
    } catch {}
  }
}

export function useDirectorDemoMode() {
  return {
    isDemoMode: false,
    toggleDemoMode: () => {},
    setDemoMode: (_val: boolean) => {},
  };
}
