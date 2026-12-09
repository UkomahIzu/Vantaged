"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ProjectItem } from "./ProjectFolderCard";
import { getActiveProjects } from "../pages/projects dashboard/projectStore";
import { useDemoMode } from "../hooks/useDemoMode";
import { getOwnerSession } from "../../../shared/vantagedAuth";
import {
  CONTRACTOR_SYNC_EVENT,
  SHARED_SYNC_EVENT,
} from "../../../shared/vantagedSyncBridge";

export interface ShareLinkItem {
  id: string;
  projectId: string;
  projectTitle: string;
  projectLocation: string;
  token: string;
  url: string;
  expiresInMinutes: number | null;
  expiresAt: string | null;
  expiryLabel: string;
  createdAt: string;
  viewsCount: number;
  activeViewersCount: number;
  lastViewedAt?: string | null;
  recipientEmail?: string;
  isRevoked: boolean;
  isExpired: boolean;
  status: "active" | "revoked" | "expired";
  isDemo?: boolean;
}

const EXPIRY_OPTIONS: Array<{ label: string; minutes: number | null }> = [
  { label: "1 Hour", minutes: 60 },
  { label: "24 Hours", minutes: 24 * 60 },
  { label: "7 Days", minutes: 7 * 24 * 60 },
  { label: "30 Days", minutes: 30 * 24 * 60 },
  { label: "90 Days", minutes: 90 * 24 * 60 },
  { label: "Never Expires", minutes: null },
];

function formatRemaining(expiresAt: string | null, isExpired: boolean): string {
  if (!expiresAt) return "Never expires";
  if (isExpired) return "Expired";
  const diffMs = new Date(expiresAt).getTime() - Date.now();
  if (diffMs <= 0) return "Expired";
  const totalMins = Math.floor(diffMs / 60000);
  if (totalMins < 60) return `Expires in ${Math.max(1, totalMins)}m`;
  const hours = Math.floor(totalMins / 60);
  if (hours < 24) return `Expires in ${hours}h ${totalMins % 60}m`;
  const days = Math.floor(hours / 24);
  return `Expires in ${days}d ${hours % 24}h`;
}

interface ShareLinkModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultProjectId?: string;
}

export function ShareLinkModal({
  isOpen,
  onClose,
  defaultProjectId,
}: ShareLinkModalProps) {
  const { isDemoMode } = useDemoMode();
  const [activeProjects, setActiveProjects] = useState<ProjectItem[]>([]);
  const [activeTab, setActiveTab] = useState<"create" | "manage">("create");
  const [selectedProjectId, setSelectedProjectId] = useState<string>(defaultProjectId || "");
  const [expiryMinutes, setExpiryMinutes] = useState<number | null>(30 * 24 * 60);
  const [recipientEmail, setRecipientEmail] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [origin, setOrigin] = useState("");
  const [isCreating, setIsCreating] = useState(false);

  const [shareLinks, setShareLinks] = useState<ShareLinkItem[]>([]);
  const [recentlyCreatedLink, setRecentlyCreatedLink] = useState<ShareLinkItem | null>(null);

  const fetchLinksFromServer = useCallback(async () => {
    if (typeof window === "undefined") return;
    try {
      const session = getOwnerSession();
      const qs = new URLSearchParams();
      if (session?.userId && !isDemoMode) qs.set("ownerId", session.userId);
      if (isDemoMode) qs.set("includeDemo", "true");
      const res = await fetch(`/api/share-links?${qs.toString()}`, { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        if (json?.success && Array.isArray(json.data)) {
          setShareLinks(json.data);
        }
      }
    } catch {
      // ignore transient network error
    }
  }, [isDemoMode]);

  useEffect(() => {
    if (!isOpen) return;
    const syncProjects = () => {
      if (typeof window === "undefined") return;
      setOrigin(window.location.origin);
      const userProjects = getActiveProjects();
      setActiveProjects(userProjects);
      setSelectedProjectId((prev) => {
        if (defaultProjectId && userProjects.some((p) => p.id === defaultProjectId)) {
          return defaultProjectId;
        }
        if (prev && userProjects.some((p) => p.id === prev)) {
          return prev;
        }
        return userProjects[0]?.id || "";
      });
    };

    syncProjects();
    fetchLinksFromServer();

    // Poll every 5s while modal is open so active viewers, total views, and expiry update live
    const poll = setInterval(fetchLinksFromServer, 5000);

    window.addEventListener(SHARED_SYNC_EVENT, syncProjects);
    window.addEventListener(CONTRACTOR_SYNC_EVENT, syncProjects);
    window.addEventListener("vantaged_demo_toggle", syncProjects);
    window.addEventListener("storage", syncProjects);
    return () => {
      clearInterval(poll);
      window.removeEventListener(SHARED_SYNC_EVENT, syncProjects);
      window.removeEventListener(CONTRACTOR_SYNC_EVENT, syncProjects);
      window.removeEventListener("vantaged_demo_toggle", syncProjects);
      window.removeEventListener("storage", syncProjects);
    };
  }, [isOpen, isDemoMode, defaultProjectId, fetchLinksFromServer]);

  const selectedProject = useMemo(
    () => activeProjects.find((p) => p.id === selectedProjectId) || activeProjects[0] || null,
    [activeProjects, selectedProjectId]
  );

  const visibleLinks = useMemo(
    () => shareLinks.filter((l) => !l.isRevoked),
    [shareLinks]
  );

  const activeCount = useMemo(
    () => visibleLinks.filter((l) => !l.isExpired).length,
    [visibleLinks]
  );

  const handleGenerateLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProject || isCreating) return;
    setIsCreating(true);
    try {
      const session = getOwnerSession();
      const res = await fetch("/api/share-links", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ownerId: session?.userId,
          projectId: selectedProject.id,
          projectTitle: selectedProject.title,
          projectLocation: selectedProject.location,
          expiresInMinutes: expiryMinutes,
          recipientEmail: recipientEmail.trim() || undefined,
          isDemo: isDemoMode,
        }),
      });
      const json = await res.json();
      if (res.ok && json?.success && json.data) {
        const created = json.data as ShareLinkItem;
        setShareLinks((prev) => [created, ...prev]);
        setRecentlyCreatedLink(created);
        setRecipientEmail("");
      }
    } finally {
      setIsCreating(false);
    }
  };

  const handleCopyLink = (id: string, urlToCopy: string) => {
    if (navigator?.clipboard && urlToCopy) {
      navigator.clipboard.writeText(urlToCopy);
    }
    setCopiedId(id);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2200);
  };

  const handleOpenPreview = (urlToOpen?: string) => {
    const targetUrl = urlToOpen || recentlyCreatedLink?.url;
    if (targetUrl) {
      window.open(targetUrl, "_blank");
    }
  };

  const handleSendToGmail = (linkToShare?: ShareLinkItem) => {
    const targetLink = linkToShare || recentlyCreatedLink;
    if (!targetLink) return;

    const fullUrl = `${origin || "https://vantaged.com"}${targetLink.url}`;
    const session = getOwnerSession();
    const senderName = session?.fullName?.trim() || "Project Owner";
    const matchedProject = activeProjects.find((p) => p.id === targetLink.projectId);
    const progressLine = matchedProject
      ? `${matchedProject.progressPercent}% verified completion`
      : "Live verified milestone tracking";
    const expiryLine = targetLink.expiresAt
      ? `Valid until ${new Date(targetLink.expiresAt).toLocaleString("en-NG", {
          weekday: "short",
          month: "short",
          day: "numeric",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        })}`
      : "Open-ended observer access (revocable at any time)";

    const recipientRaw = targetLink.recipientEmail?.trim() || "";
    const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientRaw);
    const greeting =
      recipientRaw && !isEmail
        ? `Dear ${recipientRaw.replace(/^for\s+/i, "")},`
        : "Hello,";

    const subject = encodeURIComponent(
      `[Vantaged Live Progress] ${targetLink.projectTitle} — Verified Site Observer Access`
    );

    const emailBodyText = [
      greeting,
      "",
      `I am pleased to share private, read-only observer access to the live construction progress of ${targetLink.projectTitle} (${targetLink.projectLocation}) on Vantaged.`,
      "",
      "PROJECT SNAPSHOT",
      `• Project: ${targetLink.projectTitle}`,
      `• Location: ${targetLink.projectLocation}`,
      `• Current Status: ${progressLine}`,
      `• Link Access Window: ${expiryLine}`,
      "",
      "VIEW LIVE PROGRESS REPORT",
      fullUrl,
      "",
      "WHAT YOU CAN INSPECT",
      "• Stage-by-stage milestone roadmap and verified completion percentage",
      "• GPS-stamped site proof photography and inspection notes",
      "• Real-time site inspection checklists and activity timeline",
      "",
      "PRIVACY & SECURITY NOTE",
      "This observer link is strictly read-only. Private escrow accounts, payment records, contracts, and internal contractor correspondence remain protected and are never exposed.",
      "",
      "Warm regards,",
      senderName,
      "Shared via Vantaged — Verified Construction Transparency",
    ].join("\n");

    const body = encodeURIComponent(emailBodyText);
    const toParam = isEmail ? `&to=${encodeURIComponent(recipientRaw)}` : "";
    const gmailUrl = `https://mail.google.com/mail/?view=cm&fs=1${toParam}&su=${subject}&body=${body}`;
    window.open(gmailUrl, "_blank");
  };

  const handleRevokeLink = async (id: string) => {
    if (
      !confirm(
        "Revoke this observer link? Anyone currently viewing or holding this URL will immediately lose access."
      )
    ) {
      return;
    }
    setShareLinks((prev) =>
      prev.map((l) => (l.id === id ? { ...l, isRevoked: true, status: "revoked" } : l))
    );
    if (recentlyCreatedLink?.id === id) {
      setRecentlyCreatedLink(null);
    }
    await fetch("/api/share-links", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, isRevoked: true }),
    }).catch(() => {});
  };

  if (!isOpen || typeof document === "undefined") return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      className="fixed inset-0 z-[120] flex items-center justify-center p-3 sm:p-4 bg-black/45 backdrop-blur-xs font-sans select-none animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ fontFamily: "'Outfit', var(--vt-font-sans), sans-serif" }}
        className="w-full max-w-xl max-h-[90vh] bg-white border border-[var(--vt-color-border-default,#E2E0EC)] rounded-2xl shadow-2xl flex flex-col overflow-hidden animate-in zoom-in-95 duration-150"
      >
        {/* ── Modal Header ── */}
        <div className="px-5 sm:px-6 py-4 border-b border-[var(--vt-color-border-default,#E2E0EC)] flex items-center justify-between gap-3 bg-[var(--vt-color-neutral-50,#F7F7FA)]/80">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[var(--vt-color-orange-50,#FFF4EE)] text-[var(--vt-color-orange-600,#D84C0B)] border border-[var(--vt-color-orange-200,#FDCAA9)] flex items-center justify-center shrink-0">
              <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
                <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
              </svg>
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-[var(--vt-color-indigo-900,#261A66)] tracking-tight">
                Share Live Building Progress
              </h2>
              <p className="text-xs text-[var(--vt-color-neutral-500,#7C7894)]">
                Create a secure, expiring read-only observer link for family or lenders
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            title="Close"
            className="w-8 h-8 rounded-lg bg-white hover:bg-[var(--vt-color-neutral-100,#EFEEF5)] border border-[var(--vt-color-border-default,#E2E0EC)] text-[var(--vt-color-neutral-600,#5E5A7D)] flex items-center justify-center transition-colors cursor-pointer"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {/* ── Segmented Tabs ── */}
        <div className="px-5 sm:px-6 pt-3 pb-2 border-b border-[var(--vt-color-border-default,#E2E0EC)] flex items-center gap-2 bg-white">
          <button
            type="button"
            onClick={() => setActiveTab("create")}
            className={`pb-2 px-3 text-xs font-bold transition-all border-b-2 cursor-pointer ${
              activeTab === "create"
                ? "border-[var(--vt-color-orange-500,#EF5F18)] text-[var(--vt-color-orange-700,#B33C08)]"
                : "border-transparent text-[var(--vt-color-neutral-500,#7C7894)] hover:text-[var(--vt-color-indigo-900,#261A66)]"
            }`}
          >
            Create New Link
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab("manage");
              fetchLinksFromServer();
            }}
            className={`pb-2 px-3 text-xs font-bold transition-all border-b-2 cursor-pointer flex items-center gap-1.5 ${
              activeTab === "manage"
                ? "border-[var(--vt-color-orange-500,#EF5F18)] text-[var(--vt-color-orange-700,#B33C08)]"
                : "border-transparent text-[var(--vt-color-neutral-500,#7C7894)] hover:text-[var(--vt-color-indigo-900,#261A66)]"
            }`}
          >
            <span>Manage Links</span>
            <span className="px-1.5 py-0.2 rounded-full bg-[var(--vt-color-neutral-100,#EFEEF5)] text-[var(--vt-color-neutral-700,#46425F)] text-[10px] font-bold">
              {activeCount}
            </span>
          </button>
        </div>

        {/* ── Modal Body ── */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 flex flex-col gap-5 text-xs text-[var(--vt-color-neutral-700,#46425F)]">
          {activeTab === "create" ? (
            recentlyCreatedLink ? (
              <div className="flex flex-col gap-4 animate-in fade-in zoom-in-95 duration-150">
                <div className="p-4 rounded-xl bg-[var(--vt-color-green-50,#E9F6EC)] border border-[var(--vt-color-green-200,#BCE5C8)] flex items-start gap-3">
                  <div className="w-8 h-8 rounded-full bg-[var(--vt-color-green-600,#248246)] text-white flex items-center justify-center shrink-0 font-bold text-sm">
                    ✓
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-[var(--vt-color-green-900,#0E3C21)]">
                      Live Observer Link Created &amp; Active!
                    </h3>
                    <p className="text-xs text-[var(--vt-color-green-800,#134E2C)] mt-0.5">
                      Views and expiration are tracked in real time across web and mobile.
                    </p>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-[var(--vt-color-neutral-50,#F7F7FA)] border border-[var(--vt-color-border-default,#E2E0EC)] flex items-center justify-between gap-3">
                  <div>
                    <p className="font-bold text-xs text-[var(--vt-color-indigo-900,#261A66)]">
                      {recentlyCreatedLink.projectTitle}
                    </p>
                    <p className="text-[11px] text-[var(--vt-color-neutral-500,#7C7894)] mt-0.5">
                      {recentlyCreatedLink.projectLocation} ·{" "}
                      <strong>
                        {formatRemaining(recentlyCreatedLink.expiresAt, recentlyCreatedLink.isExpired)}
                      </strong>
                    </p>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-white text-[var(--vt-color-orange-700,#B33C08)] border border-[var(--vt-color-orange-200,#FDCAA9)] text-[10.5px] font-bold shrink-0">
                    View-only
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[var(--vt-color-indigo-900,#261A66)] mb-1.5">
                    Your Unique Observer Link:
                  </label>
                  <div className="flex items-center gap-2">
                    <div className="flex-1 h-9 px-3 rounded-lg bg-[var(--vt-color-neutral-50,#F7F7FA)] border border-[var(--vt-color-border-default,#E2E0EC)] flex items-center overflow-hidden font-mono text-[11px] text-[var(--vt-color-indigo-900,#261A66)]">
                      <span className="truncate">
                        {origin || "https://vantaged.com"}
                        {recentlyCreatedLink.url}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        handleCopyLink(
                          recentlyCreatedLink.id,
                          `${origin || "https://vantaged.com"}${recentlyCreatedLink.url}`
                        )
                      }
                      className={`h-9 px-3.5 rounded-lg font-bold text-xs transition-all shadow-2xs flex items-center gap-1.5 cursor-pointer shrink-0 ${
                        copiedId === recentlyCreatedLink.id
                          ? "bg-[var(--vt-color-green-600,#248246)] text-white"
                          : "bg-[var(--vt-color-orange-500,#EF5F18)] hover:bg-[var(--vt-color-orange-600,#D84C0B)] text-white"
                      }`}
                    >
                      {copiedId === recentlyCreatedLink.id ? "✓ Copied!" : "Copy Link"}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleOpenPreview(recentlyCreatedLink.url)}
                      className="h-9 px-3 rounded-lg bg-white hover:bg-[var(--vt-color-neutral-100,#EFEEF5)] border border-[var(--vt-color-border-default,#E2E0EC)] text-[var(--vt-color-indigo-900,#261A66)] font-bold text-xs transition-all flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <span>Preview ↗</span>
                    </button>
                  </div>
                </div>

                <div className="pt-3 border-t border-[var(--vt-color-border-default,#E2E0EC)] flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleSendToGmail()}
                    className="flex-1 h-9 px-4 rounded-lg bg-[#EA4335] hover:bg-[#D93025] text-white font-bold text-xs transition-all shadow-2xs flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span>Open in Gmail (Pre-filled Draft)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab("manage")}
                    className="h-9 px-4 rounded-lg bg-[var(--vt-color-neutral-100,#EFEEF5)] hover:bg-[var(--vt-color-neutral-200,#E2E0EC)] text-[var(--vt-color-indigo-900,#261A66)] font-bold text-xs transition-all cursor-pointer"
                  >
                    Manage Links
                  </button>
                </div>

                <div className="pt-1 text-center">
                  <button
                    type="button"
                    onClick={() => setRecentlyCreatedLink(null)}
                    className="text-xs font-bold text-[var(--vt-color-orange-600,#D84C0B)] hover:underline cursor-pointer"
                  >
                    + Create another share link
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleGenerateLink} className="flex flex-col gap-4">
                <div>
                  <label className="block text-xs font-bold text-[var(--vt-color-indigo-900,#261A66)] mb-2">
                    1. Which project do you want to create a link for?
                  </label>
                  {activeProjects.length === 0 ? (
                    <div className="p-6 rounded-xl border border-dashed border-[var(--vt-color-border-default,#E2E0EC)] bg-[var(--vt-color-neutral-50,#F7F7FA)] text-center flex flex-col items-center gap-2">
                      <p className="font-bold text-xs text-[var(--vt-color-indigo-900,#261A66)]">
                        No Active Projects Yet
                      </p>
                      <p className="text-[11px] text-[var(--vt-color-neutral-500,#7C7894)] max-w-xs leading-relaxed">
                        Once you start a building project and lock your plan with a contractor, it will appear here so you can share live progress links.
                      </p>
                      <Link
                        href="/owner/find-companies"
                        onClick={onClose}
                        className="mt-1 h-8 px-3.5 rounded-lg bg-[var(--vt-color-orange-500,#EF5F18)] hover:bg-[var(--vt-color-orange-600,#D84C0B)] text-white text-xs font-bold inline-flex items-center"
                      >
                        Start a Project
                      </Link>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {activeProjects.map((proj) => {
                        const isSelected = proj.id === selectedProject?.id;
                        return (
                          <div
                            key={proj.id}
                            onClick={() => setSelectedProjectId(proj.id)}
                            className={`p-3 rounded-xl border transition-all cursor-pointer flex flex-col justify-between gap-2 ${
                              isSelected
                                ? "bg-[var(--vt-color-orange-50,#FFF4EE)] border-[var(--vt-color-orange-500,#EF5F18)] shadow-2xs"
                                : "bg-white hover:bg-[var(--vt-color-neutral-50,#F7F7FA)] border-[var(--vt-color-border-default,#E2E0EC)]"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="font-bold text-[var(--vt-color-indigo-900,#261A66)] text-xs line-clamp-1">
                                  {proj.title}
                                </p>
                                <p className="text-[10.5px] text-[var(--vt-color-neutral-500,#7C7894)] mt-0.5 truncate">
                                  {proj.location}
                                </p>
                              </div>
                              <span
                                className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 mt-0.5 ${
                                  isSelected
                                    ? "bg-[var(--vt-color-orange-500,#EF5F18)] border-[var(--vt-color-orange-500,#EF5F18)] text-white"
                                    : "border-[var(--vt-color-neutral-300,#CBC8DA)] bg-white"
                                }`}
                              >
                                {isSelected && (
                                  <svg className="w-2.5 h-2.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5">
                                    <polyline points="20 6 9 17 4 12" />
                                  </svg>
                                )}
                              </span>
                            </div>

                            <div className="flex items-center justify-between text-[10.5px] pt-1.5 border-t border-[var(--vt-color-border-default,#E2E0EC)]/60">
                              <span className="font-bold text-[var(--vt-color-orange-700,#B33C08)]">
                                {proj.progressPercent}% verified
                              </span>
                              <span className="text-[var(--vt-color-neutral-400,#A3A0B8)] truncate max-w-[120px]">
                                {proj.contractor.name}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-[var(--vt-color-indigo-900,#261A66)] mb-1.5">
                    2. Link Expiration (Auto-invalidates when time is up)
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    {EXPIRY_OPTIONS.map((opt) => (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => setExpiryMinutes(opt.minutes)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                          expiryMinutes === opt.minutes
                            ? "bg-[var(--vt-color-indigo-900,#261A66)] text-white border-[var(--vt-color-indigo-900,#261A66)]"
                            : "bg-white text-[var(--vt-color-neutral-600,#5E5A7D)] border border-[var(--vt-color-border-default,#E2E0EC)] hover:border-[var(--vt-color-neutral-400,#A3A0B8)]"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[var(--vt-color-indigo-900,#261A66)] mb-1.5">
                    3. Recipient Note or Email (Optional)
                  </label>
                  <input
                    type="text"
                    value={recipientEmail}
                    onChange={(e) => setRecipientEmail(e.target.value)}
                    placeholder="e.g. For Uncle Emeka or uncle.emeka@gmail.com"
                    className="w-full h-9 px-3 rounded-lg bg-white border border-[var(--vt-color-border-default,#E2E0EC)] focus:border-[var(--vt-color-orange-500,#EF5F18)] text-xs text-[var(--vt-color-indigo-900,#261A66)] outline-none shadow-2xs"
                  />
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={!selectedProject || isCreating}
                    className="w-full h-10 rounded-xl bg-[var(--vt-color-orange-500,#EF5F18)] hover:bg-[var(--vt-color-orange-600,#D84C0B)] disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-bold transition-all shadow-md hover:shadow-lg flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99]"
                  >
                    <span>{isCreating ? "Generating Link..." : "Generate Share Link"}</span>
                  </button>
                </div>
              </form>
            )
          ) : (
            <div className="flex flex-col gap-3">
              {visibleLinks.length === 0 ? (
                <div className="p-8 text-center bg-[var(--vt-color-neutral-50,#F7F7FA)] rounded-xl border border-dashed border-[var(--vt-color-border-default,#E2E0EC)]">
                  <p className="font-bold text-xs text-[var(--vt-color-indigo-900,#261A66)]">
                    No share links yet
                  </p>
                  <p className="text-[11px] text-[var(--vt-color-neutral-500,#7C7894)] mt-1">
                    Generate a live observer link to share verified site progress.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setRecentlyCreatedLink(null);
                      setActiveTab("create");
                    }}
                    className="mt-3 px-3 py-1.5 rounded-lg bg-[var(--vt-color-orange-500,#EF5F18)] text-white text-xs font-bold cursor-pointer"
                  >
                    Create a link now
                  </button>
                </div>
              ) : (
                visibleLinks.map((link) => {
                  const fullUrl = `${origin || "https://vantaged.com"}${link.url}`;
                  const expired = link.isExpired || link.status === "expired";
                  return (
                    <div
                      key={link.id}
                      className={`p-3.5 rounded-xl bg-white border flex flex-col gap-2.5 shadow-2xs ${
                        expired ? "border-[#FECDD3] opacity-85" : "border-[var(--vt-color-border-default,#E2E0EC)]"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-bold text-xs text-[var(--vt-color-indigo-900,#261A66)]">
                            {link.projectTitle}
                          </p>
                          <p className="text-[10.5px] text-[var(--vt-color-neutral-500,#7C7894)] mt-0.5">
                            {link.projectLocation}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                          {!expired && link.activeViewersCount > 0 && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FFF4EE] text-[#B33C08] border border-[#FDCAA9] text-[10px] font-bold">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#EF5F18] animate-pulse" />
                              {link.activeViewersCount} live
                            </span>
                          )}
                          <span
                            className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${
                              expired
                                ? "bg-[#FFF1F2] text-[#BE123C] border-[#FECDD3]"
                                : "bg-[var(--vt-color-green-50,#E9F6EC)] text-[var(--vt-color-green-700,#1F6B3E)] border-[var(--vt-color-green-200,#BCE5C8)]"
                            }`}
                          >
                            {expired ? "Expired" : "Active"} · {link.viewsCount} view
                            {link.viewsCount === 1 ? "" : "s"}
                          </span>
                        </div>
                      </div>

                      <div className="p-2 rounded-lg bg-[var(--vt-color-neutral-50,#F7F7FA)] font-mono text-[10.5px] text-[var(--vt-color-neutral-700,#46425F)] flex items-center justify-between gap-2">
                        <span className="truncate">{fullUrl}</span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleCopyLink(link.id, fullUrl)}
                            className="px-2 py-0.5 rounded bg-white hover:bg-[var(--vt-color-orange-50,#FFF4EE)] border border-[var(--vt-color-border-default,#E2E0EC)] text-[10px] font-bold text-[var(--vt-color-orange-700,#B33C08)] cursor-pointer"
                          >
                            {copiedId === link.id ? "✓ Copied" : "Copy"}
                          </button>
                          {!expired && (
                            <button
                              type="button"
                              onClick={() => handleSendToGmail(link)}
                              className="px-2 py-0.5 rounded bg-[#EA4335]/10 hover:bg-[#EA4335]/20 text-[#EA4335] text-[10px] font-bold cursor-pointer"
                            >
                              Gmail
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleOpenPreview(link.url)}
                            className="px-2 py-0.5 rounded bg-white hover:bg-[var(--vt-color-neutral-100,#EFEEF5)] border border-[var(--vt-color-border-default,#E2E0EC)] text-[10px] font-bold text-[var(--vt-color-indigo-900,#261A66)] cursor-pointer"
                          >
                            Open
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-[10.5px] text-[var(--vt-color-neutral-500,#7C7894)] pt-1 border-t border-[var(--vt-color-border-default,#E2E0EC)]/60">
                        <span>
                          {link.recipientEmail ? `For: ${link.recipientEmail} · ` : ""}
                          <strong
                            className={
                              expired
                                ? "text-[#BE123C]"
                                : "text-[var(--vt-color-indigo-900,#261A66)]"
                            }
                          >
                            {formatRemaining(link.expiresAt, expired)}
                          </strong>
                        </span>

                        <button
                          type="button"
                          onClick={() => handleRevokeLink(link.id)}
                          className="font-bold text-[var(--vt-color-scarlet-600,#E11D48)] hover:underline cursor-pointer"
                        >
                          Revoke link
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* ── Modal Footer ── */}
        <div className="px-5 sm:px-6 py-3 bg-[var(--vt-color-neutral-50,#F7F7FA)] border-t border-[var(--vt-color-border-default,#E2E0EC)] flex items-center justify-between text-xs">
          <span className="text-[11px] text-[var(--vt-color-neutral-500,#7C7894)]">
            Observer links update automatically as new stages &amp; proofs are verified on site.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="h-8 px-4 rounded-lg bg-[var(--vt-color-indigo-900,#261A66)] hover:bg-[var(--vt-color-indigo-950,#191142)] text-white font-bold transition-all cursor-pointer shadow-2xs"
          >
            Done
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
