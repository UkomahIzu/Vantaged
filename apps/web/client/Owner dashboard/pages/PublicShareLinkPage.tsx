"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import Link from "next/link";
import { getProjectDetail } from "./projects dashboard/projectData";
import type {
  PublicShareProjectPayload,
  PublicShareStage,
} from "../../../app/api/share-links/[token]/route";

interface PublicShareLinkMeta {
  id: string;
  token: string;
  url: string;
  projectId: string;
  projectTitle: string;
  projectLocation: string;
  expiresAt: string | null;
  expiryLabel: string;
  viewsCount: number;
  activeViewersCount: number;
  lastViewedAt: string | null;
  isRevoked: boolean;
  isExpired: boolean;
  status: "active" | "revoked" | "expired";
  isDemo?: boolean;
  createdAt: string;
}

interface PublicShareLinkPageProps {
  token: string;
}

function getOrCreateViewerId(): string {
  if (typeof window === "undefined") return "ssr";
  try {
    const key = "vantaged_observer_viewer_id";
    let id = sessionStorage.getItem(key);
    if (!id) {
      id = `obs-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      sessionStorage.setItem(key, id);
    }
    return id;
  } catch {
    return `obs-${Math.random().toString(36).slice(2, 10)}`;
  }
}

function formatCountdown(expiresAt: string | null, nowMs: number): {
  label: string;
  expired: boolean;
  urgent: boolean;
} {
  if (!expiresAt) return { label: "Never expires", expired: false, urgent: false };
  const diff = new Date(expiresAt).getTime() - nowMs;
  if (Number.isNaN(diff)) return { label: "Active", expired: false, urgent: false };
  if (diff <= 0) return { label: "Expired", expired: true, urgent: true };

  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;

  if (days >= 1) {
    return { label: `Expires in ${days}d ${hours}h`, expired: false, urgent: days <= 1 };
  }
  if (hours >= 1) {
    return { label: `Expires in ${hours}h ${mins}m`, expired: false, urgent: hours < 3 };
  }
  return {
    label: `Expires in ${mins}m ${secs.toString().padStart(2, "0")}s`,
    expired: false,
    urgent: true,
  };
}

function buildDemoFallbackPayload(projectId: string): PublicShareProjectPayload {
  const detail = getProjectDetail(projectId, true);
  const stages: PublicShareStage[] = detail.stages.map((s) => ({
    id: s.id,
    stageNumber: s.stageNumber,
    title: s.title,
    category: s.category || detail.category,
    description: s.description || "Verified construction milestone.",
    weightPercent: s.weightPercent,
    status: s.status,
    ballInCourt: s.ballInCourt,
    startDate: s.startDate,
    targetEndDate: s.targetEndDate,
    checklist: s.checklist.map((c) => ({
      id: c.id,
      label: c.label,
      isPassed: c.isPassed,
      notes: c.notes,
    })),
    proofMedia: s.proofMedia.map((m) => ({
      id: m.id,
      type: m.type === "video" ? "video" : "photo",
      title: m.title,
      url: m.url,
      gpsLocation: m.gpsLocation || detail.address,
      timestamp: m.timestamp,
      uploadedBy: m.uploadedBy,
    })),
    comments: (s.comments || []).map((cm) => ({
      id: cm.id,
      authorName: cm.authorName,
      authorRole: cm.authorRole,
      text: cm.text,
      timestamp: cm.timestamp,
      isClient: cm.isClient,
    })),
  }));

  const approvedCount = stages.filter((s) => s.status === "Approved").length;
  return {
    id: detail.id,
    jobId: detail.jobId,
    title: detail.title,
    category: detail.category,
    specs: detail.specs,
    address: detail.address,
    status: detail.status,
    verifiedProgress: detail.verifiedProgress,
    approvedStagesCount: approvedCount,
    totalStagesCount: stages.length,
    totalProofCount: stages.reduce((acc, s) => acc + s.proofMedia.length, 0),
    lastUpdated: "Live Demo Preview",
    contractor: {
      name: detail.contractor.name,
      rating: detail.contractor.rating,
      directorName: detail.contractor.directorName || "Project Director",
    },
    stages,
    recentUpdates: stages.slice(0, 6).map((stg) => ({
      id: `demo-upd-${stg.id}`,
      kind: stg.status === "Approved" ? "approval" : stg.status === "Ready for Review" ? "review" : "milestone",
      stageNumber: stg.stageNumber,
      stageTitle: stg.title,
      title: `Stage ${stg.stageNumber}: ${stg.title}`,
      description: stg.description,
      actor: detail.contractor.name,
      timestamp: stg.status,
      thumbnailUrl: stg.proofMedia[0]?.url,
    })),
  };
}

export function PublicShareLinkPage({ token }: PublicShareLinkPageProps) {
  const [pageStatus, setPageStatus] = useState<
    "loading" | "active" | "revoked" | "expired" | "not_found"
  >("loading");
  const [linkMeta, setLinkMeta] = useState<PublicShareLinkMeta | null>(null);
  const [project, setProject] = useState<PublicShareProjectPayload | null>(null);
  const [selectedStageId, setSelectedStageId] = useState<string | null>(null);
  const [activePhoto, setActivePhoto] = useState<{
    url: string;
    title: string;
    gpsLocation: string;
    timestamp: string;
  } | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [isRefreshing, setIsRefreshing] = useState(false);

  const viewerIdRef = useRef<string>("");
  const trackedRef = useRef<boolean>(false);

  const fetchShareData = useCallback(
    async (trackVisit: boolean) => {
      if (!viewerIdRef.current) {
        viewerIdRef.current = getOrCreateViewerId();
      }
      const viewerId = viewerIdRef.current;
      try {
        const res = await fetch(
          `/api/share-links/${encodeURIComponent(token)}?track=${
            trackVisit ? "1" : "0"
          }&viewerId=${encodeURIComponent(viewerId)}`,
          { cache: "no-store" }
        );
        const json = await res.json().catch(() => null);

        if (json?.status === "revoked") {
          setLinkMeta(json.link || null);
          setPageStatus("revoked");
          return;
        }
        if (json?.status === "expired") {
          setLinkMeta(json.link || null);
          setPageStatus("expired");
          return;
        }
        if (res.ok && json?.success && json?.link) {
          setLinkMeta(json.link);
          if (json.project) {
            setProject(json.project);
          } else if (json.link.isDemo) {
            setProject(buildDemoFallbackPayload(json.link.projectId));
          } else {
            setProject(null);
          }
          setPageStatus("active");
          return;
        }

        // Legacy demo token fallback (only for explicit built-in demo slugs)
        if (token === "vnt-lekki-4821a" || token === "vnt-banana-7311b") {
          const demoId = token.includes("banana") ? "proj-banana" : "proj-lekki";
          setProject(buildDemoFallbackPayload(demoId));
          setLinkMeta({
            id: token,
            token,
            url: `/s/${token}`,
            projectId: demoId,
            projectTitle: token.includes("banana")
              ? "Banana Island Horizon Penthouse"
              : "Lekki Phase 1 Luxury Villa",
            projectLocation: "Lagos, Nigeria",
            expiresAt: null,
            expiryLabel: "Demo Preview",
            viewsCount: 1,
            activeViewersCount: 1,
            lastViewedAt: new Date().toISOString(),
            isRevoked: false,
            isExpired: false,
            status: "active",
            isDemo: true,
            createdAt: new Date().toISOString(),
          });
          setPageStatus("active");
          return;
        }

        setPageStatus("not_found");
      } catch {
        setPageStatus("not_found");
      }
    },
    [token]
  );

  // Initial load + view count tracking
  useEffect(() => {
    const shouldTrack = !trackedRef.current;
    trackedRef.current = true;
    fetchShareData(shouldTrack);
  }, [fetchShareData]);

  // Real-time 1-second clock for live expiry countdown (auto-locks the instant time expires!)
  useEffect(() => {
    if (pageStatus !== "active" || !linkMeta?.expiresAt) return;
    const timer = setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      if (linkMeta.expiresAt && now >= new Date(linkMeta.expiresAt).getTime()) {
        setPageStatus("expired");
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [pageStatus, linkMeta?.expiresAt]);

  // Live heartbeat + project refresh every 15s + clean leave beacon on close
  useEffect(() => {
    if (pageStatus !== "active") return;
    const viewerId = viewerIdRef.current || getOrCreateViewerId();
    viewerIdRef.current = viewerId;

    const interval = setInterval(() => {
      fetchShareData(false);
    }, 15_000);

    const sendLeave = () => {
      try {
        const url = `/api/share-links/${encodeURIComponent(token)}`;
        const payload = JSON.stringify({ viewerId, action: "leave" });
        if (typeof navigator !== "undefined" && navigator.sendBeacon) {
          navigator.sendBeacon(url, new Blob([payload], { type: "application/json" }));
        } else {
          fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: payload,
            keepalive: true,
          }).catch(() => {});
        }
      } catch {}
    };

    window.addEventListener("beforeunload", sendLeave);
    return () => {
      clearInterval(interval);
      window.removeEventListener("beforeunload", sendLeave);
      sendLeave();
    };
  }, [pageStatus, token, fetchShareData]);

  // Default selected stage to current active/review stage
  const defaultStage = useMemo(() => {
    if (!project || project.stages.length === 0) return null;
    return (
      project.stages.find((s) => s.status === "Ready for Review") ||
      project.stages.find((s) => s.status === "In Progress") ||
      project.stages.find((s) => s.status !== "Approved") ||
      project.stages[project.stages.length - 1]
    );
  }, [project]);

  const activeStage = useMemo(() => {
    if (!project || project.stages.length === 0) return null;
    if (selectedStageId) {
      const match = project.stages.find((s) => s.id === selectedStageId);
      if (match) return match;
    }
    return defaultStage;
  }, [project, selectedStageId, defaultStage]);

  const countdown = useMemo(
    () => formatCountdown(linkMeta?.expiresAt || null, nowMs),
    [linkMeta?.expiresAt, nowMs]
  );

  const handleManualRefresh = async () => {
    setIsRefreshing(true);
    await fetchShareData(false);
    setTimeout(() => setIsRefreshing(false), 350);
  };

  /* ────────────────────────── BLOCKED / INVALID STATES ────────────────────────── */

  if (pageStatus === "loading") {
    return (
      <div
        style={{ fontFamily: "'Outfit', var(--vt-font-sans), sans-serif" }}
        className="min-h-screen w-full flex flex-col items-center justify-center gap-3 bg-[#F7F7FA]"
      >
        <div className="w-10 h-10 rounded-full border-[3px] border-[#EF5F18] border-t-transparent animate-spin" />
        <p className="text-xs font-bold text-[#5E5A7D] tracking-wide">
          Verifying live observer link...
        </p>
      </div>
    );
  }

  if (pageStatus === "revoked" || pageStatus === "expired" || pageStatus === "not_found") {
    const isExpired = pageStatus === "expired";
    const isNotFound = pageStatus === "not_found";
    return (
      <div
        style={{ fontFamily: "'Outfit', var(--vt-font-sans), sans-serif" }}
        className="min-h-screen w-full bg-[#F7F7FA] flex flex-col items-center justify-center p-4"
      >
        <div className="w-full max-w-md bg-white border border-[#E2E0EC] rounded-3xl p-8 text-center shadow-xl flex flex-col items-center">
          <div
            className={`w-16 h-16 rounded-2xl flex items-center justify-center mb-5 border ${
              isExpired
                ? "bg-[#FFF4EE] text-[#D84C0B] border-[#FDCAA9]"
                : "bg-[#FFF1F2] text-[#E11D48] border-[#FECDD3]"
            }`}
          >
            {isExpired ? (
              <svg className="w-8 h-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="10" />
                <polyline points="12 6 12 12 16 14" />
              </svg>
            ) : (
              <svg className="w-8 h-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="10" />
                <line x1="4.93" y1="4.93" x2="19.07" y2="19.07" />
              </svg>
            )}
          </div>

          <span
            className={`px-3 py-1 rounded-full text-[10.5px] font-extrabold uppercase tracking-wider mb-3 ${
              isExpired
                ? "bg-[#FFF4EE] text-[#B33C08] border border-[#FDCAA9]"
                : "bg-[#FFF1F2] text-[#BE123C] border border-[#FECDD3]"
            }`}
          >
            {isExpired ? "Link Expired" : isNotFound ? "Invalid Link" : "Access Revoked"}
          </span>

          <h1 className="text-xl font-extrabold text-[#261A66] tracking-tight">
            {isExpired
              ? "This Observer Link Has Expired"
              : isNotFound
              ? "Observer Link Not Found"
              : "Observer Access Was Revoked"}
          </h1>

          <p className="text-xs sm:text-sm text-[#5E5A7D] mt-2.5 leading-relaxed">
            {isExpired
              ? `The time window set by the project owner for ${
                  linkMeta?.projectTitle ? `"${linkMeta.projectTitle}"` : "this project"
                } has ended. Expired links automatically lock to protect site privacy.`
              : isNotFound
              ? "We couldn't find an active Vantaged observer link matching this URL. Please check that the full link was copied correctly."
              : `The project owner has disabled this observer link for ${
                  linkMeta?.projectTitle ? `"${linkMeta.projectTitle}"` : "this building site"
                }.`}
          </p>

          {linkMeta?.expiresAt && isExpired && (
            <div className="mt-4 px-3.5 py-2 rounded-xl bg-[#F7F7FA] border border-[#E2E0EC] text-[11px] font-semibold text-[#5E5A7D]">
              Expired on{" "}
              <strong className="text-[#261A66]">
                {new Date(linkMeta.expiresAt).toLocaleString("en-NG", {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </strong>
            </div>
          )}

          <p className="text-[11px] text-[#7C7894] mt-5">
            Contact the property owner to request a fresh live progress link.
          </p>

          <Link
            href="/"
            className="mt-6 h-10 px-5 rounded-xl bg-[#261A66] hover:bg-[#191142] text-white text-xs font-bold inline-flex items-center justify-center transition-all shadow-sm"
          >
            Visit Vantaged Home
          </Link>
        </div>
      </div>
    );
  }

  if (!project) {
    return (
      <div
        style={{ fontFamily: "'Outfit', var(--vt-font-sans), sans-serif" }}
        className="min-h-screen w-full bg-[#F7F7FA] flex items-center justify-center p-4"
      >
        <div className="w-full max-w-md bg-white border border-[#E2E0EC] rounded-3xl p-8 text-center shadow-lg">
          <h2 className="text-lg font-extrabold text-[#261A66]">Project Data Unavailable</h2>
          <p className="text-xs text-[#5E5A7D] mt-2">
            This observer link is active, but no stages have been initialized for this project yet.
          </p>
        </div>
      </div>
    );
  }

  const stageStatusClasses = (status: string) => {
    if (status === "Approved") {
      return "bg-[#E9F6EC] text-[#1F6B3E] border-[#A3D9B1]";
    }
    if (status === "Ready for Review") {
      return "bg-[#FFF4EE] text-[#B33C08] border-[#FDCAA9]";
    }
    if (status === "In Progress") {
      return "bg-[#F4F3FC] text-[#43379A] border-[#D7D3F3]";
    }
    if (status === "Fix Requested") {
      return "bg-[#FFF1F2] text-[#BE123C] border-[#FECDD3]";
    }
    return "bg-[#F7F7FA] text-[#5E5A7D] border-[#E2E0EC]";
  };

  /* ────────────────────────── REDESIGNED LIVE VIEWER UI ────────────────────────── */

  return (
    <div
      style={{ fontFamily: "'Outfit', var(--vt-font-sans), sans-serif" }}
      className="min-h-screen w-full bg-[#F6F6FA] text-[#261A66] flex flex-col"
    >
      {/* ── Sticky Glass Header ── */}
      <header className="sticky top-0 z-40 bg-white/90 backdrop-blur-md border-b border-[#E2E0EC] px-4 sm:px-8 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Link href="/" className="flex items-center shrink-0" aria-label="Vantaged home">
            <img
              src="/brand/vantaged-measurement-logo.svg"
              alt="Vantaged"
              className="h-6 sm:h-7 w-auto object-contain"
            />
          </Link>

          <span className="h-4 w-px bg-[#E2E0EC] hidden sm:block" />

          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#E9F6EC] text-[#134E2C] border border-[#BCE5C8] text-[11px] font-bold shrink-0">
            <span className="w-2 h-2 rounded-full bg-[#2BB259] animate-pulse" />
            <span>Live Observer</span>
          </div>

          {linkMeta?.isDemo && (
            <span className="hidden md:inline-flex px-2 py-0.5 rounded-full bg-[#FFF4EE] text-[#B33C08] border border-[#FDCAA9] text-[10px] font-bold">
              Demo Preview
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {/* Live Expiry Countdown Pill */}
          <div
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
              countdown.urgent
                ? "bg-[#FFF4EE] text-[#B33C08] border-[#FDCAA9]"
                : "bg-[#F7F7FA] text-[#5E5A7D] border-[#E2E0EC]"
            }`}
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
              <circle cx="12" cy="12" r="10" />
              <polyline points="12 6 12 12 16 14" />
            </svg>
            <span>{countdown.label}</span>
          </div>

          <button
            type="button"
            onClick={handleManualRefresh}
            title="Refresh live site data"
            className="h-8 px-2.5 rounded-lg bg-white hover:bg-[#F7F7FA] border border-[#E2E0EC] text-[#261A66] text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <svg
              className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin text-[#EF5F18]" : ""}`}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.3"
            >
              <polyline points="23 4 23 10 17 10" />
              <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
            </svg>
            <span className="hidden sm:inline">Refresh</span>
          </button>

          <div className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#F4F3FC] border border-[#D7D3F3] text-[11px] font-semibold text-[#43379A]">
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3">
              <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
              <path d="M7 11V7a5 5 0 0 1 10 0v4" />
            </svg>
            <span>Financials &amp; Chat Protected</span>
          </div>
        </div>
      </header>

      {/* ── Main Content ── */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 flex flex-col gap-6">
        {/* 1. Architectural Hero Banner */}
        <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#170F42] via-[#261A66] to-[#342480] text-white p-6 sm:p-8 shadow-xl">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-20 -right-20 w-72 h-72 rounded-full bg-[#EF5F18]/20 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 -left-16 w-64 h-64 rounded-full bg-indigo-400/15 blur-3xl"
          />

          <div className="relative z-10 flex flex-col gap-6">
            <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-5">
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full bg-[#EF5F18] text-white text-[10.5px] font-extrabold uppercase tracking-wider">
                    {project.category}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-white/10 border border-white/15 text-white/90 text-[10.5px] font-bold">
                    {project.jobId}
                  </span>
                  <span className="text-xs text-white/75 font-medium">{project.specs}</span>
                </div>

                <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight leading-tight">
                  {project.title}
                </h1>

                <p className="text-xs sm:text-sm text-white/80 flex items-center gap-1.5">
                  <svg className="w-4 h-4 text-[#FA8747] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3">
                    <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z" />
                    <circle cx="12" cy="9" r="2.5" />
                  </svg>
                  <span>{project.address}</span>
                </p>
              </div>

              {/* Verified Builder Glass Card */}
              <div className="rounded-2xl bg-white/10 backdrop-blur-md border border-white/15 p-4 min-w-[230px] shrink-0">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-white/65 block">
                  Verified Construction Firm
                </span>
                <p className="text-sm font-extrabold text-white mt-1">
                  {project.contractor.name}
                </p>
                <p className="text-[11px] text-white/75 mt-0.5">
                  Lead: {project.contractor.directorName}
                </p>
                <div className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#2BB259]/20 border border-[#2BB259]/40 text-[#86EFAC] text-[10.5px] font-bold">
                  <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                    <polyline points="9 12 11 14 15 10" />
                  </svg>
                  <span>{project.contractor.rating}</span>
                </div>
              </div>
            </div>

            {/* Verified Progress Bar & KPIs */}
            <div className="pt-5 border-t border-white/15 flex flex-col gap-4">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-white/65">
                    Verified Construction Progress
                  </span>
                  <p className="text-xs text-white/75 mt-0.5">
                    Calculated exclusively from milestone stages physically inspected and approved on site.
                  </p>
                </div>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-3xl sm:text-4xl font-extrabold text-[#FA8747] tabular-nums">
                    {project.verifiedProgress}%
                  </span>
                  <span className="text-xs font-bold text-white/80">Completed</span>
                </div>
              </div>

              <div className="w-full h-3.5 rounded-full bg-white/15 overflow-hidden p-0.5">
                <div
                  style={{ width: `${Math.max(2, project.verifiedProgress)}%` }}
                  className="h-full rounded-full bg-gradient-to-r from-[#EF5F18] to-[#FF9B5E] transition-all duration-500"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                <div className="rounded-xl bg-white/10 border border-white/10 px-3.5 py-2.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-white/65 block">
                    Stages Approved
                  </span>
                  <span className="text-base sm:text-lg font-extrabold text-white tabular-nums">
                    {project.approvedStagesCount} / {project.totalStagesCount}
                  </span>
                </div>
                <div className="rounded-xl bg-white/10 border border-white/10 px-3.5 py-2.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-white/65 block">
                    Verified Site Proofs
                  </span>
                  <span className="text-base sm:text-lg font-extrabold text-white tabular-nums">
                    {project.totalProofCount}
                  </span>
                </div>
                <div className="rounded-xl bg-white/10 border border-white/10 px-3.5 py-2.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-white/65 block">
                    Site Status
                  </span>
                  <span className="text-sm sm:text-base font-extrabold text-[#86EFAC] truncate block">
                    {project.status}
                  </span>
                </div>
                <div className="rounded-xl bg-white/10 border border-white/10 px-3.5 py-2.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-white/65 block">
                    Last Updated
                  </span>
                  <span className="text-xs sm:text-sm font-bold text-white truncate block mt-0.5">
                    {project.lastUpdated}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 2. Two-Column Interactive Workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT (8 cols): Interactive Stage Spotlight */}
          <div className="lg:col-span-8 flex flex-col gap-6">
            {activeStage ? (
              <section className="bg-white rounded-3xl border border-[#E2E0EC] p-5 sm:p-7 shadow-xs flex flex-col gap-6">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-[#EFEEF5]">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-[#EF5F18]">
                        Stage {activeStage.stageNumber} of {project.totalStagesCount}
                      </span>
                      <span className="text-[11px] font-semibold text-[#7C7894]">
                        · {activeStage.weightPercent}% of build
                      </span>
                    </div>
                    <h2 className="text-xl sm:text-2xl font-extrabold text-[#261A66] mt-1 tracking-tight">
                      {activeStage.title}
                    </h2>
                    <p className="text-xs sm:text-sm text-[#5E5A7D] mt-1 leading-relaxed">
                      {activeStage.description}
                    </p>
                  </div>

                  <span
                    className={`px-3 py-1 rounded-full text-xs font-extrabold border shrink-0 self-start ${stageStatusClasses(
                      activeStage.status
                    )}`}
                  >
                    {activeStage.status}
                  </span>
                </div>

                {/* GPS Proof Gallery */}
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#261A66]">
                      GPS-Verified Site Proofs ({activeStage.proofMedia.length})
                    </h3>
                    {activeStage.proofMedia.length > 0 && (
                      <span className="text-[11px] text-[#7C7894] font-medium">
                        Click any photo to inspect full size
                      </span>
                    )}
                  </div>

                  {activeStage.proofMedia.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-[#D7D3F3] bg-[#F7F7FA] p-7 text-center">
                      <p className="text-xs font-bold text-[#261A66]">
                        No site proof photos uploaded for Stage {activeStage.stageNumber} yet
                      </p>
                      <p className="text-[11.5px] text-[#7C7894] mt-1 max-w-md mx-auto">
                        As soon as the site engineer uploads GPS-stamped photos or inspection videos for this milestone, they will appear here automatically.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {activeStage.proofMedia.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() =>
                            setActivePhoto({
                              url: m.url,
                              title: m.title,
                              gpsLocation: m.gpsLocation,
                              timestamp: m.timestamp,
                            })
                          }
                          className="text-left group rounded-2xl overflow-hidden border border-[#E2E0EC] bg-white hover:border-[#EF5F18]/50 hover:shadow-md transition-all cursor-pointer"
                        >
                          <div className="relative h-48 w-full overflow-hidden bg-[#EFEEF5]">
                            <img
                              src={m.url}
                              alt={m.title}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                            <div className="absolute top-2.5 right-2.5 px-2.5 py-0.5 rounded-full bg-black/65 backdrop-blur-xs text-white text-[10px] font-bold flex items-center gap-1">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#2BB259]" />
                              <span>GPS Verified</span>
                            </div>
                          </div>
                          <div className="p-3.5">
                            <p className="font-bold text-xs text-[#261A66] truncate">
                              {m.title}
                            </p>
                            <p className="text-[11px] text-[#7C7894] mt-0.5 truncate">
                              {m.timestamp} · {m.gpsLocation}
                            </p>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Inspection Checklist */}
                <div className="pt-4 border-t border-[#EFEEF5]">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#261A66]">
                      Site Inspection Checklist
                    </h3>
                    <span className="text-[11px] font-bold text-[#5E5A7D]">
                      {activeStage.checklist.filter((c) => c.isPassed).length} of{" "}
                      {activeStage.checklist.length} verified
                    </span>
                  </div>

                  {activeStage.checklist.length === 0 ? (
                    <p className="text-xs text-[#7C7894]">No checklist items listed for this stage.</p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {activeStage.checklist.map((item) => (
                        <div
                          key={item.id}
                          className={`p-3 rounded-xl border flex items-start gap-2.5 text-xs ${
                            item.isPassed
                              ? "bg-[#E9F6EC]/60 border-[#BCE5C8]"
                              : "bg-[#F7F7FA] border-[#E2E0EC]"
                          }`}
                        >
                          <span
                            className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                              item.isPassed
                                ? "bg-[#248246] text-white"
                                : "bg-white border border-[#CBC8DA] text-[#9A96B0]"
                            }`}
                          >
                            {item.isPassed ? (
                              <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
                                <polyline points="20 6 9 17 4 12" />
                              </svg>
                            ) : (
                              <svg className="w-2.5 h-2.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                <circle cx="12" cy="12" r="5" />
                              </svg>
                            )}
                          </span>
                          <div className="min-w-0">
                            <p className="font-semibold text-[#261A66] leading-snug">
                              {item.label}
                            </p>
                            {item.notes && (
                              <p className="text-[11px] text-[#7C7894] mt-0.5">{item.notes}</p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Public Stage Comments (if any) */}
                {activeStage.comments.length > 0 && (
                  <div className="pt-4 border-t border-[#EFEEF5]">
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#261A66] mb-3">
                      Stage Inspection Notes ({activeStage.comments.length})
                    </h3>
                    <div className="flex flex-col gap-2.5">
                      {activeStage.comments.map((cm) => (
                        <div
                          key={cm.id}
                          className="p-3 rounded-xl bg-[#F7F7FA] border border-[#E2E0EC] text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-[#261A66]">
                              {cm.authorName}{" "}
                              <span className="font-medium text-[#7C7894]">· {cm.authorRole}</span>
                            </span>
                            <span className="text-[10.5px] text-[#7C7894]">{cm.timestamp}</span>
                          </div>
                          <p className="text-[#46425F] mt-1 leading-relaxed">{cm.text}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            ) : null}

            {/* Live Site Updates Feed */}
            <section className="bg-white rounded-3xl border border-[#E2E0EC] p-5 sm:p-7 shadow-xs flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-extrabold text-[#261A66]">
                    Live Site Activity &amp; Updates
                  </h2>
                  <p className="text-xs text-[#7C7894] mt-0.5">
                    Real-time milestone completions, GPS proof uploads, and site notes
                  </p>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-[#F7F7FA] border border-[#E2E0EC] text-[11px] font-bold text-[#5E5A7D]">
                  {project.recentUpdates.length} update{project.recentUpdates.length === 1 ? "" : "s"}
                </span>
              </div>

              {project.recentUpdates.length === 0 ? (
                <div className="p-6 rounded-2xl bg-[#F7F7FA] border border-dashed border-[#E2E0EC] text-center">
                  <p className="text-xs font-bold text-[#261A66]">No site updates logged yet</p>
                  <p className="text-[11px] text-[#7C7894] mt-1">
                    Updates will stream here automatically as construction progresses on site.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#EFEEF5]">
                  {project.recentUpdates.map((upd) => (
                    <div key={upd.id} className="py-3.5 flex items-start gap-3">
                      <span
                        className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border ${
                          upd.kind === "approval"
                            ? "bg-[#E9F6EC] text-[#1F6B3E] border-[#BCE5C8]"
                            : upd.kind === "proof"
                            ? "bg-[#FFF4EE] text-[#D84C0B] border-[#FDCAA9]"
                            : upd.kind === "review"
                            ? "bg-[#FEF3C7] text-[#B45309] border-[#FDE68A]"
                            : "bg-[#F4F3FC] text-[#43379A] border-[#D7D3F3]"
                        }`}
                      >
                        {upd.kind === "approval" ? (
                          <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                            <polyline points="22 4 12 14.01 9 11.01" />
                          </svg>
                        ) : upd.kind === "proof" ? (
                          <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                            <circle cx="12" cy="13" r="4" />
                          </svg>
                        ) : upd.kind === "review" ? (
                          <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                            <polyline points="14 2 14 8 20 8" />
                            <path d="m9 15 2 2 4-4" />
                          </svg>
                        ) : (
                          <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                          </svg>
                        )}
                      </span>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs sm:text-sm font-bold text-[#261A66] truncate">
                            {upd.title}
                          </p>
                          <span className="text-[10.5px] font-semibold text-[#7C7894] shrink-0">
                            {upd.timestamp}
                          </span>
                        </div>
                        <p className="text-xs text-[#5E5A7D] mt-0.5 leading-relaxed">
                          {upd.description}
                        </p>
                        <p className="text-[10.5px] text-[#7C7894] mt-1 font-medium">
                          By {upd.actor}
                        </p>
                      </div>

                      {upd.thumbnailUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            setActivePhoto({
                              url: upd.thumbnailUrl!,
                              title: upd.title,
                              gpsLocation: project.address,
                              timestamp: upd.timestamp,
                            })
                          }
                          className="w-14 h-14 rounded-xl overflow-hidden border border-[#E2E0EC] shrink-0 cursor-pointer"
                        >
                          <img
                            src={upd.thumbnailUrl}
                            alt={upd.title}
                            className="w-full h-full object-cover"
                          />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* RIGHT (4 cols): Interactive Milestone Roadmap */}
          <aside className="lg:col-span-4 bg-white rounded-3xl border border-[#E2E0EC] p-5 sm:p-6 shadow-xs flex flex-col gap-4 lg:sticky lg:top-20">
            <div>
              <h2 className="text-base font-extrabold text-[#261A66]">
                Project Milestone Roadmap
              </h2>
              <p className="text-[11.5px] text-[#7C7894] mt-0.5">
                Tap any stage to inspect its site photos &amp; checklist
              </p>
            </div>

            <div className="flex flex-col gap-2">
              {project.stages.map((stage) => {
                const isSelected = activeStage?.id === stage.id;
                const isApproved = stage.status === "Approved";
                const isReady = stage.status === "Ready for Review";
                const isActive = stage.status === "In Progress";

                return (
                  <button
                    key={stage.id}
                    type="button"
                    onClick={() => setSelectedStageId(stage.id)}
                    className={`w-full text-left p-3.5 rounded-2xl border transition-all cursor-pointer flex items-start gap-3 ${
                      isSelected
                        ? "bg-[#FFF4EE] border-[#EF5F18] shadow-2xs"
                        : "bg-white hover:bg-[#F7F7FA] border-[#E2E0EC]"
                    }`}
                  >
                    <span
                      className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-extrabold shrink-0 mt-0.5 ${
                        isApproved
                          ? "bg-[#248246] text-white"
                          : isReady || isActive
                          ? "bg-[#EF5F18] text-white"
                          : "bg-[#EFEEF5] text-[#5E5A7D]"
                      }`}
                    >
                      {isApproved ? (
                        <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="20 6 9 17 4 12" />
                        </svg>
                      ) : (
                        stage.stageNumber
                      )}
                    </span>

                    <div className="flex-1 min-w-0">
                      <p className="font-bold text-xs sm:text-[13px] text-[#261A66] leading-snug">
                        {stage.title}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${stageStatusClasses(
                            stage.status
                          )}`}
                        >
                          {stage.status}
                        </span>
                        <span className="text-[10.5px] font-semibold text-[#7C7894]">
                          {stage.weightPercent}% · {stage.proofMedia.length} proof
                          {stage.proofMedia.length === 1 ? "" : "s"}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>
        </div>
      </main>

      {/* ── Footer ── */}
      <footer className="w-full bg-white border-t border-[#E2E0EC] px-4 sm:px-8 py-5 text-xs text-[#5E5A7D] flex flex-col sm:flex-row items-center justify-between gap-2">
        <p>
          Verified live building intelligence powered by <strong className="text-[#261A66]">Vantaged</strong>.
        </p>
        <p className="text-[11px] text-[#7C7894]">
          Read-only observer link · Private financial ledger and contractor correspondence remain protected.
        </p>
      </footer>

      {/* ── Photo Lightbox ── */}
      {activePhoto && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setActivePhoto(null)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm cursor-pointer"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-4xl w-full max-h-[90vh] rounded-2xl overflow-hidden bg-[#12101F] border border-white/15 flex flex-col"
          >
            <img
              src={activePhoto.url}
              alt={activePhoto.title}
              className="max-h-[76vh] w-full object-contain bg-black"
            />
            <div className="px-5 py-3.5 bg-[#18123F] text-white flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-bold truncate">{activePhoto.title}</p>
                <p className="text-xs text-white/75 mt-1 flex items-center gap-1.5 truncate">
                  <svg className="w-3.5 h-3.5 text-[#FA8747] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                    <circle cx="12" cy="10" r="3" />
                  </svg>
                  <span className="truncate">
                    {activePhoto.gpsLocation} · {activePhoto.timestamp}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActivePhoto(null)}
                className="h-8 px-3 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <span>Close</span>
                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
