"use client";

import React, { useEffect, useState, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  AUTH_CHANGE_EVENT,
  getContractorSession,
  signOutContractor,
  verifyContractorSessionWithServer,
} from "../../../shared/vantagedAuth";
import { hydrateContractorPortalFromBackend } from "../../../shared/vantagedSyncBridge";

export function ContractorAuthGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const isLoginRoute = pathname === "/contractor/login";

  const [status, setStatus] = useState<"checking" | "authenticated" | "redirecting">(
    isLoginRoute ? "authenticated" : "checking"
  );
  const lastHydrateRef = useRef<number>(0);

  useEffect(() => {
    if (isLoginRoute) {
      setStatus("authenticated");
      return;
    }

    const hydrateThrottled = async (force = false) => {
      if (typeof document !== "undefined" && document.hidden && !force) return;
      const now = Date.now();
      if (!force && now - lastHydrateRef.current < 15_000) return;
      lastHydrateRef.current = now;
      await hydrateContractorPortalFromBackend();
    };

    const verify = async (forceHydrate = true) => {
      // Cache-first (stale-while-revalidate): render immediately if local session exists
      // (middleware already verified the HTTP-only cookie on the server), then revalidate in background.
      if (getContractorSession()) {
        setStatus("authenticated");
      }

      const { session, status: accountStatus } = await verifyContractorSessionWithServer();
      if (accountStatus === "SUSPENDED") {
        signOutContractor();
        setStatus("redirecting");
        router.replace("/contractor/login?suspended=1");
        return;
      }
      if (!session) {
        setStatus("redirecting");
        router.replace("/contractor/login");
        return;
      }

      setStatus("authenticated");
      void hydrateThrottled(forceHydrate);
    };

    verify(true);

    // Gentle 30s background sync only while tab is visible
    const interval = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      if (getContractorSession()) verify(false);
    }, 30_000);

    const onFocus = () => {
      if (getContractorSession()) hydrateThrottled(false);
    };

    const onAuthChange = () => verify(true);

    // Only react to storage changes for the contractor auth key (prevents cross-tab ping-pong!)
    const onStorage = (e: StorageEvent) => {
      if (!e.key || e.key.includes("vantaged_contractor_session")) {
        verify(true);
      }
    };

    window.addEventListener(AUTH_CHANGE_EVENT, onAuthChange);
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(interval);
      window.removeEventListener(AUTH_CHANGE_EVENT, onAuthChange);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", onFocus);
    };
  }, [isLoginRoute, router]);

  if (!isLoginRoute && status !== "authenticated") {
    return (
      <div className="h-screen w-screen flex flex-col items-center justify-center bg-[var(--vt-color-background-subtle,#F7F7FA)] text-[var(--vt-color-indigo-900,#261A66)] font-sans gap-3">
        <div className="w-8 h-8 rounded-full border-3 border-[var(--vt-color-orange-500,#EF5F18)] border-t-transparent animate-spin" />
        <p className="text-xs font-bold text-[var(--vt-color-neutral-500,#7C7894)]">
          {status === "redirecting"
            ? "Redirecting to Company Sign In..."
            : "Verifying company session..."}
        </p>
      </div>
    );
  }

  return <>{children}</>;
}
