"use client";

import React, { useEffect, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  AUTH_CHANGE_EVENT,
  getOwnerSession,
  verifyOwnerSessionWithServer,
} from "../../../shared/vantagedAuth";
import { hydrateOwnerPortalFromBackend } from "../../../shared/vantagedSyncBridge";

export function OwnerAuthGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [status, setStatus] = useState<"checking" | "authenticated" | "redirecting">(
    "checking"
  );
  const lastHydrateRef = useRef<number>(0);

  useEffect(() => {
    const hydrateThrottled = async (force = false) => {
      if (typeof document !== "undefined" && document.hidden && !force) return;
      const now = Date.now();
      if (!force && now - lastHydrateRef.current < 15_000) return;
      lastHydrateRef.current = now;
      await hydrateOwnerPortalFromBackend();
    };

    const verify = async () => {
      // Cache-first (stale-while-revalidate): render immediately if local session exists
      // (middleware already verified the HTTP-only cookie on the server), then revalidate in background.
      if (getOwnerSession()) {
        setStatus("authenticated");
      }

      const session = await verifyOwnerSessionWithServer();
      if (!session) {
        setStatus("redirecting");
        router.replace("/login");
      } else {
        setStatus("authenticated");
        void hydrateThrottled(true);
      }
    };

    verify();

    // Gentle 30s background sync only while tab is visible
    const interval = setInterval(() => {
      if (getOwnerSession()) hydrateThrottled(false);
    }, 30_000);

    const onFocus = () => {
      if (getOwnerSession()) hydrateThrottled(false);
    };

    // Only react to storage changes for the owner auth key (never trigger ping-pong loops on sync keys!)
    const onStorage = (e: StorageEvent) => {
      if (!e.key || e.key.includes("vantaged_owner_session")) {
        verify();
      }
    };

    window.addEventListener(AUTH_CHANGE_EVENT, verify);
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(interval);
      window.removeEventListener(AUTH_CHANGE_EVENT, verify);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", onFocus);
    };
  }, [router]);

  if (status !== "authenticated") {
    return (
      <div className="h-screen w-screen flex flex-col items-center justify-center bg-[var(--vt-color-background-subtle,#F7F7FA)] text-[var(--vt-color-indigo-900,#261A66)] font-sans gap-3">
        <div className="w-8 h-8 rounded-full border-3 border-[var(--vt-color-orange-500,#EF5F18)] border-t-transparent animate-spin" />
        <p className="text-xs font-bold text-[var(--vt-color-neutral-500,#7C7894)]">
          {status === "redirecting"
            ? "Redirecting to Owner Sign In..."
            : "Verifying session..."}
        </p>
      </div>
    );
  }

  return <>{children}</>;
}
