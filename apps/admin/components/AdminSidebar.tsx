"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAdminAuth } from "../context/AdminAuthContext";
import { useDemoMode } from "../hooks/useDemoMode";
import {
  IconHome,
  IconVerification,
  IconContractors,
  IconDisputes,
  IconSubscriptions,
  IconPresets,
  IconAudit,
  IconLogout,
  IconShield,
} from "./AdminIcons";

export function AdminSidebar({
  onMobileClose,
  isMobile = false,
}: {
  onMobileClose?: () => void;
  isMobile?: boolean;
}) {
  const pathname = usePathname();
  const { user, logout } = useAdminAuth();
  const { isDemoMode, toggleDemoMode } = useDemoMode();
  const [counts, setCounts] = useState<{
    verifications: string;
    contractors: string;
    presets: string;
    disputes?: string;
  }>({
    verifications: "0",
    contractors: "0",
    presets: "9",
    disputes: undefined,
  });

  useEffect(() => {
    fetch("/api/presets")
      .then((r) => r.json())
      .then((d) => {
        const customCount = d?.success && Array.isArray(d.data) ? d.data.length : 0;
        setCounts((prev) => ({ ...prev, presets: String(9 + customCount) }));
      })
      .catch(() => {});

    fetch("/api/verifications")
      .then((r) => r.json())
      .then((d) => {
        if (d?.success && Array.isArray(d.data)) {
          const pending = d.data.filter(
            (s: any) => s.status === "PENDING_REVIEW"
          ).length;
          const verified = d.data.filter(
            (s: any) => s.status === "VERIFIED"
          ).length;
          setCounts((prev) => ({
            ...prev,
            verifications: String(pending),
            contractors: isDemoMode ? prev.contractors : String(verified),
          }));
        }
      })
      .catch(() => {});

    fetch("/api/contractors")
      .then((r) => r.json())
      .then((d) => {
        if (d?.success && Array.isArray(d.data)) {
          setCounts((prev) => ({ ...prev, contractors: String(d.data.length) }));
        }
      })
      .catch(() => {});

    fetch("/api/disputes")
      .then((r) => r.json())
      .then((d) => {
        if (d?.success && Array.isArray(d.data)) {
          const active = d.data.filter((disp: any) => disp.status !== "RESOLVED").length;
          setCounts((prev) => ({ ...prev, disputes: active > 0 ? String(active) : undefined }));
        }
      })
      .catch(() => {});
  }, [pathname]);

  const navigation = [
    {
      name: "Home",
      href: "/",
      icon: IconHome,
      badge: undefined,
    },
    {
      name: "Verification Queue",
      href: "/verifications",
      icon: IconVerification,
      badge: Number(counts.verifications) > 0 ? counts.verifications : undefined,
    },
    {
      name: "Contractor Directory",
      href: "/contractors",
      icon: IconContractors,
      badge: Number(counts.contractors) > 0 ? counts.contractors : undefined,
    },
    {
      name: "Disputes & Risk Radar",
      href: "/disputes",
      icon: IconDisputes,
      badge: isDemoMode ? counts.disputes : undefined,
    },
    {
      name: "Subscriptions & Tiers",
      href: "/subscriptions",
      icon: IconSubscriptions,
      badge: undefined,
    },
    {
      name: "Stage Preset Library",
      href: "/presets",
      icon: IconPresets,
      badge: counts.presets,
    },
    {
      name: "Platform Audit Trail",
      href: "/audit",
      icon: IconAudit,
      badge: undefined,
    },
    {
      name: "Settings & Access",
      href: "/settings",
      icon: IconShield,
      badge: undefined,
    },
  ];

  return (
    <aside
      style={{ fontFamily: "'Outfit', var(--vt-font-sans), sans-serif" }}
      className={`${
        isMobile ? "w-full" : "hidden md:flex md:w-60 lg:w-64"
      } h-full shrink-0 bg-white border-r border-[var(--vt-color-border-default,#E2E0EC)] flex-col justify-between py-5 px-3 z-20 select-none font-sans shadow-[2px_0_12px_rgba(38,26,102,0.03)]`}
    >
      {/* Top Group: Brand Logo & Navigation Links */}
      <div className="flex flex-col gap-4 w-full">
        {/* Brand Logo with measurement lines matching the Owner Dashboard */}
        <div className="px-3 pt-1 pb-3 flex items-center justify-between border-b border-[var(--vt-color-neutral-100,#EFEEF5)]">
          <Link
            href="/"
            onClick={onMobileClose}
            className="flex items-center gap-2 cursor-pointer group"
          >
            <img
              src="/brand/vantaged-measurement-logo.svg"
              alt="Vantaged"
              className="h-8 w-auto max-w-[155px] object-contain transition-opacity group-hover:opacity-90 dark:hidden"
            />
            <img
              src="/brand/vantaged-measurement-logo-dark.svg"
              alt="Vantaged"
              className="hidden dark:block h-8 w-auto max-w-[155px] object-contain transition-opacity group-hover:opacity-90"
            />
            <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-[var(--vt-color-orange-500,#EF5F18)] text-white">
              ADMIN
            </span>
          </Link>
          <div className="flex items-center gap-2">
            {isMobile && onMobileClose && (
              <button
                type="button"
                onClick={onMobileClose}
                className="w-7 h-7 rounded-md hover:bg-[var(--vt-color-neutral-100,#EFEEF5)] text-[var(--vt-color-neutral-500,#7C7894)] flex items-center justify-center cursor-pointer text-sm"
              >
                ✕
              </button>
            )}
          </div>
        </div>

        {/* Navigation Items List */}
        <nav className="flex flex-col gap-1 w-full px-1">
          {navigation.map((item) => {
            const isActive =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href);

            const Icon = item.icon;

            return (
              <Link
                key={item.name}
                href={item.href}
                onClick={onMobileClose}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-md text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                  isActive
                    ? "bg-[var(--vt-color-orange-50,#FFF4EE)] text-[var(--vt-color-orange-700,#B33C08)] font-bold border border-[var(--vt-color-orange-200,#FDCAA9)]/70 shadow-2xs"
                    : "text-[var(--vt-color-neutral-600,#5E5A7D)] hover:text-[var(--vt-color-indigo-900,#261A66)] hover:bg-[var(--vt-color-neutral-50,#F7F7FA)] border border-transparent"
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 transition-colors ${
                      isActive
                        ? "text-[var(--vt-color-orange-500,#EF5F18)]"
                        : "text-[var(--vt-color-neutral-400,#A3A0B8)]"
                    }`}
                  />
                  <span className="truncate">{item.name}</span>
                </div>

                {item.badge && (
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold font-sans transition-colors ${
                      isActive
                        ? "bg-[var(--vt-color-orange-500,#EF5F18)] text-white"
                        : "bg-[var(--vt-color-neutral-100,#EFEEF5)] text-[var(--vt-color-neutral-600,#5E5A7D)]"
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Bottom Stack: Admin Profile */}
      <div className="flex flex-col gap-2.5 w-full">

        {/* Base: Signed-In Admin Profile */}
        <div className="pt-2.5 border-t border-[var(--vt-color-neutral-100,#EFEEF5)] px-1 relative">
        {user && (
          <div className="flex items-center justify-between gap-1 p-2 rounded-xl bg-[var(--vt-color-neutral-50,#F7F7FA)] border border-[var(--vt-color-border-default,#E2E0EC)] transition-colors">
            <div className="flex items-center gap-2.5 min-w-0 flex-1 text-left">
              <div className="w-8 h-8 rounded-full bg-[var(--vt-color-indigo-900,#261A66)] text-white font-black text-xs flex items-center justify-center shrink-0">
                {user.avatar}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-[var(--vt-color-indigo-900,#261A66)] truncate">
                  {user.name}
                </p>
                <p className="text-[10px] text-[var(--vt-color-orange-600,#D84C0B)] font-bold uppercase truncate">
                  {user.securityLevel.split("·")[0].trim()}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={logout}
              title="Sign Out of Console"
              className="p-1.5 rounded-lg text-[var(--vt-color-neutral-400,#A3A0B8)] hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
            >
              <IconLogout className="w-4 h-4" />
            </button>
          </div>
        )}
        </div>
      </div>
    </aside>
  );
}
