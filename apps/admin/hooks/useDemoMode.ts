"use client";

export const STORAGE_KEY_DEMO_MODE = "vantaged_admin_demo_mode";

/**
 * Demo mode has been permanently disabled — Admin Console always runs on live Supabase data.
 */
export function getIsDemoMode(): boolean {
  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(STORAGE_KEY_DEMO_MODE);
    } catch {}
  }
  return false;
}

export function setDemoMode(_enabled: boolean): void {
  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(STORAGE_KEY_DEMO_MODE);
    } catch {}
  }
}

export function useDemoMode() {
  return {
    isDemoMode: false,
    toggleDemoMode: () => {},
    setDemoMode: (_val: boolean) => {},
  };
}
