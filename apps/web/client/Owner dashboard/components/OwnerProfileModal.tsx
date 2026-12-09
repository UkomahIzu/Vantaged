"use client";

import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCurrentUser } from "../hooks/useCurrentUser";
import { useOwnerSubscription } from "../hooks/useOwnerSubscription";
import { getActiveProjects } from "../pages/projects dashboard/projectStore";
import { getOwnerSession, signOutOwner } from "../../../shared/vantagedAuth";

interface OwnerProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeProjectsCount?: number;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "OW";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function OwnerProfileModal({
  isOpen,
  onClose,
  activeProjectsCount,
}: OwnerProfileModalProps) {
  const router = useRouter();
  const currentUser = useCurrentUser();
  const [resolvedProjectsCount, setResolvedProjectsCount] = useState<number>(
    activeProjectsCount ?? 0
  );
  const subscription = useOwnerSubscription(resolvedProjectsCount);

  const [fullName, setFullName] = useState(currentUser.fullName);
  const [email, setEmail] = useState(currentUser.email);
  const [phone, setPhone] = useState("");
  const [stateRegion, setStateRegion] = useState("");
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);

  useEffect(() => {
    if (!isOpen || typeof window === "undefined") return;
    const session = getOwnerSession();
    const storedName =
      session?.fullName ||
      localStorage.getItem("vantaged_user_name") ||
      localStorage.getItem("vantaged_fullName") ||
      currentUser.fullName;
    const storedEmail =
      session?.email ||
      localStorage.getItem("vantaged_user_email") ||
      localStorage.getItem("vantaged_email") ||
      currentUser.email;
    const storedPhone = session?.phone || localStorage.getItem("vantaged_user_phone") || "";
    const storedState = localStorage.getItem("vantaged_owner_state") || "";

    setFullName(storedName);
    setEmail(storedEmail);
    setPhone(storedPhone);
    setStateRegion(storedState);
    setIsEditing(false);

    if (typeof activeProjectsCount === "number" && activeProjectsCount > 0) {
      setResolvedProjectsCount(activeProjectsCount);
    } else {
      setResolvedProjectsCount(getActiveProjects().length);
    }
  }, [isOpen, currentUser, activeProjectsCount]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 2800);
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (typeof window !== "undefined") {
      localStorage.setItem("vantaged_user_name", fullName.trim());
      localStorage.setItem("vantaged_fullName", fullName.trim());
      localStorage.setItem("vantaged_user_email", email.trim());
      localStorage.setItem("vantaged_email", email.trim());
      localStorage.setItem("vantaged_user_phone", phone.trim());
      localStorage.setItem("vantaged_owner_state", stateRegion.trim());
      window.dispatchEvent(new Event("storage"));
      window.dispatchEvent(new Event("vantaged_storage_update"));
    }
    setIsEditing(false);
    showToast("Profile updated");
  };

  const handleLogout = () => {
    onClose();
    signOutOwner();
    router.replace("/login");
  };

  if (!isOpen || typeof document === "undefined") return null;

  const usagePercent =
    subscription.totalSlots > 0
      ? Math.min(100, Math.round((resolvedProjectsCount / subscription.totalSlots) * 100))
      : 0;
  const remainingSlots = Math.max(0, subscription.totalSlots - resolvedProjectsCount);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      style={{ fontFamily: "'Outfit', var(--vt-font-sans), sans-serif" }}
      className="fixed inset-0 z-[120] flex items-center justify-center p-3 sm:p-5 bg-black/50 backdrop-blur-xs font-sans select-none animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative bg-white rounded-3xl border border-[#E2E0EC] shadow-[0_24px_70px_-15px_rgba(23,15,66,0.38)] max-w-[480px] w-full max-h-[88vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-150"
      >
        {/* Floating Save Toast */}
        {toastMessage && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 bg-[#170F42] text-white px-3.5 py-1.5 rounded-full text-[11px] font-bold shadow-xl border border-white/15 flex items-center gap-1.5">
            <svg className="w-3.5 h-3.5 text-[#34D399]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
              <polyline points="20 6 9 17 4 12" />
            </svg>
            <span>{toastMessage}</span>
          </div>
        )}

        {/* ── Deep Indigo Identity Hero ── */}
        <div className="relative px-5 pt-5 pb-5 bg-gradient-to-br from-[#170F42] via-[#261A66] to-[#342480] text-white shrink-0 overflow-hidden">
          <div className="pointer-events-none absolute -top-14 -right-14 w-44 h-44 rounded-full bg-[#EF5F18]/25 blur-3xl" />

          <div className="relative z-10 flex items-start justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="relative w-13 h-13 rounded-2xl bg-white/12 border border-white/20 flex items-center justify-center text-base font-extrabold text-white shrink-0 shadow-inner">
                {getInitials(fullName)}
                <span
                  className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-[#2BB259] border-2 border-[#261A66]"
                  title="Active Session"
                />
              </div>

              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap mb-1">
                  <span className="px-2 py-0.5 rounded-md bg-[#EF5F18] text-white text-[9.5px] font-extrabold uppercase tracking-wider">
                    Property Owner
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#2BB259]/20 border border-[#2BB259]/40 text-[#86EFAC] text-[10px] font-bold">
                    <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                    Verified
                  </span>
                </div>
                <h2 className="text-lg font-extrabold text-white tracking-tight truncate leading-snug">
                  {fullName}
                </h2>
                <p className="text-xs text-white/75 truncate">{email}</p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              title="Close"
              className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>
        </div>

        {/* ── Scrollable Body ── */}
        <div className="p-5 overflow-y-auto space-y-4 text-xs text-[#261A66] flex-1 bg-[#FAFAFD]">
          {/* 1. Plan & Project Capacity Card */}
          <div className="p-4 rounded-2xl bg-white border border-[#E2E0EC] shadow-2xs space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#EF5F18]">
                  Active Plan
                </span>
                <h3 className="text-sm font-extrabold text-[#261A66] mt-0.5">
                  {subscription.tierName}
                </h3>
              </div>
              <span className="px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-[#FFF4EE] border border-[#FDCAA9] text-[#B33C08] tabular-nums">
                {subscription.priceMonthlyNGN === "₦0"
                  ? "Free Tier"
                  : `${subscription.priceMonthlyNGN} / mo`}
              </span>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11.5px] font-bold">
                <span className="text-[#5E5A7D]">Project Slot Capacity</span>
                <span className="text-[#261A66] tabular-nums">
                  {resolvedProjectsCount} of {subscription.totalSlots} used
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-[#EFEEF5] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    resolvedProjectsCount >= subscription.totalSlots
                      ? "bg-[#EF5F18]"
                      : "bg-[#248246]"
                  }`}
                  style={{ width: `${usagePercent}%` }}
                />
              </div>
            </div>

            <div className="pt-2.5 border-t border-[#EFEEF5] flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-[#7C7894]">
                {remainingSlots === 0
                  ? "At full slot capacity"
                  : `${remainingSlots} open slot${remainingSlots === 1 ? "" : "s"} available`}
              </span>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  router.push("/owner/settings?tab=subscription");
                }}
                className="h-7.5 px-3 rounded-lg bg-[#FFF4EE] hover:bg-[#FFE4D1] border border-[#FDCAA9] text-[#B33C08] text-[11px] font-bold transition-colors cursor-pointer inline-flex items-center gap-1"
              >
                <span>Manage Plan</span>
                <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <polyline points="9 18 15 12 9 6" />
                </svg>
              </button>
            </div>
          </div>

          {/* 2. Identity & Contact Details */}
          <div className="p-4 rounded-2xl bg-white border border-[#E2E0EC] shadow-2xs space-y-3">
            <div className="flex items-center justify-between border-b border-[#EFEEF5] pb-2.5">
              <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-[#5E5A7D]">
                Account Details
              </h3>
              <button
                type="button"
                onClick={() => setIsEditing(!isEditing)}
                className="text-[11.5px] font-bold text-[#EF5F18] hover:text-[#D84C0B] cursor-pointer"
              >
                {isEditing ? "Cancel" : "Edit"}
              </button>
            </div>

            {isEditing ? (
              <form onSubmit={handleSaveProfile} className="space-y-3">
                <div>
                  <label className="block text-[10.5px] font-bold text-[#5E5A7D] mb-1">
                    Full Name
                  </label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    required
                    className="w-full h-9 px-3 rounded-xl bg-[#F7F7FA] border border-[#E2E0EC] focus:border-[#EF5F18] focus:bg-white outline-none text-xs font-semibold text-[#261A66]"
                  />
                </div>

                <div>
                  <label className="block text-[10.5px] font-bold text-[#5E5A7D] mb-1">
                    Email Address
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    className="w-full h-9 px-3 rounded-xl bg-[#F7F7FA] border border-[#E2E0EC] focus:border-[#EF5F18] focus:bg-white outline-none text-xs font-semibold text-[#261A66]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[10.5px] font-bold text-[#5E5A7D] mb-1">
                      Phone / WhatsApp
                    </label>
                    <input
                      type="text"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+234 800 000 0000"
                      className="w-full h-9 px-3 rounded-xl bg-[#F7F7FA] border border-[#E2E0EC] focus:border-[#EF5F18] focus:bg-white outline-none text-xs font-semibold text-[#261A66]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10.5px] font-bold text-[#5E5A7D] mb-1">
                      Location / State
                    </label>
                    <input
                      type="text"
                      value={stateRegion}
                      onChange={(e) => setStateRegion(e.target.value)}
                      placeholder="e.g. Lagos, Nigeria"
                      className="w-full h-9 px-3 rounded-xl bg-[#F7F7FA] border border-[#E2E0EC] focus:border-[#EF5F18] focus:bg-white outline-none text-xs font-semibold text-[#261A66]"
                    />
                  </div>
                </div>

                <div className="pt-1 flex justify-end">
                  <button
                    type="submit"
                    className="h-8.5 px-4 rounded-xl bg-[#EF5F18] hover:bg-[#D84C0B] text-white text-xs font-bold transition-colors cursor-pointer shadow-xs"
                  >
                    Save Changes
                  </button>
                </div>
              </form>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#9A96B0] block">
                    Full Name
                  </span>
                  <p className="font-bold text-[#261A66] mt-0.5 truncate">{fullName}</p>
                </div>
                <div className="min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#9A96B0] block">
                    Email
                  </span>
                  <p className="font-bold text-[#261A66] mt-0.5 truncate">{email}</p>
                </div>
                <div className="min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#9A96B0] block">
                    Phone / WhatsApp
                  </span>
                  <p className="font-bold text-[#261A66] mt-0.5 truncate">
                    {phone || "Not added yet"}
                  </p>
                </div>
                <div className="min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#9A96B0] block">
                    Location
                  </span>
                  <p className="font-bold text-[#261A66] mt-0.5 truncate">
                    {stateRegion || "Not specified"}
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* 3. Quick Account Links */}
          <div className="grid grid-cols-2 gap-2.5">
            <Link
              href="/owner/settings?tab=security"
              onClick={onClose}
              className="p-3 rounded-2xl bg-white hover:bg-[#FFF4EE]/60 border border-[#E2E0EC] hover:border-[#FDCAA9] flex items-center gap-2.5 transition-all"
            >
              <div className="w-8 h-8 rounded-xl bg-[#F4F3FC] text-[#43379A] flex items-center justify-center shrink-0">
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                </svg>
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#261A66] truncate">Security</p>
                <p className="text-[10px] text-[#7C7894] truncate">Password &amp; 2FA</p>
              </div>
            </Link>

            <Link
              href="/owner/settings"
              onClick={onClose}
              className="p-3 rounded-2xl bg-white hover:bg-[#FFF4EE]/60 border border-[#E2E0EC] hover:border-[#FDCAA9] flex items-center gap-2.5 transition-all"
            >
              <div className="w-8 h-8 rounded-xl bg-[#FFF4EE] text-[#D84C0B] flex items-center justify-center shrink-0">
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <circle cx="12" cy="12" r="3" />
                  <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                </svg>
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#261A66] truncate">Settings</p>
                <p className="text-[10px] text-[#7C7894] truncate">Full preferences</p>
              </div>
            </Link>
          </div>
        </div>

        {/* ── Footer Actions ── */}
        <div className="px-5 py-3.5 border-t border-[#EFEEF5] bg-white flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={handleLogout}
            className="h-9 px-3.5 rounded-xl bg-white border border-rose-200 hover:bg-rose-50 hover:border-rose-300 text-rose-600 text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-1.5"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
            <span>Log Out</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="h-9 px-5 rounded-xl bg-[#261A66] hover:bg-[#1A114A] text-white text-xs font-bold transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
