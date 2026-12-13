"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import type { StoredClientRep, StoredRepPermissions } from "../../app/api/client-reps/route";
import { VantagedTooltip } from "../../shared/VantagedTooltip";

const REP_KEEPALIVE_CHANNEL = "vantaged_rep_session_keepalive";
const REP_KEEPALIVE_TS_KEY = "vantaged_rep_last_keepalive_ts";
const BACKGROUND_SYNC_THROTTLE_MS = 15_000;
const FALLBACK_KEEPALIVE_MS = 20 * 60 * 1000;
const REFRESH_BEFORE_EXPIRY_MS = 15 * 60 * 1000;

type RepModuleId =
  | "overview"
  | "progress"
  | "stages"
  | "payments"
  | "changes"
  | "messages"
  | "share"
  | "invite";

interface RepProject {
  id: string;
  title: string;
  location: string;
  category: string;
  status: string;
  companyName: string;
  companyId?: string;
  progressPercent: number;
  budgetNaira?: number;
  stages: any[];
  changeRequests: any[];
}

interface RepMandateSummary {
  id: string;
  ownerId: string;
  ownerName: string;
  ownerEmail: string;
  title: string;
  discipline: string;
  assignedProjectsCount: number;
}

interface RepPayload {
  rep: StoredClientRep;
  mandates?: RepMandateSummary[];
  projects: RepProject[];
  payments: any[];
  walletSummary?: {
    mainBalanceNaira: number;
    fundedProjectsTotalNaira: number;
    totalDepositedOnVantagedNaira: number;
    projectBalances: Record<string, number>;
  };
  conversations: any[];
  shareLinks: any[];
  sessionExpiresAt?: number | null;
}

const MODULE_META: Array<{
  id: Exclude<RepModuleId, "overview">;
  permKey: keyof Pick<
    StoredRepPermissions,
    | "viewProgress"
    | "approveStages"
    | "managePayments"
    | "changeRequests"
    | "messageContractor"
    | "manageShareLinks"
    | "invitePeople"
  >;
  label: string;
  shortDesc: string;
}> = [
  {
    id: "progress",
    permKey: "viewProgress",
    label: "Site Progress",
    shortDesc: "Live stage timeline, checklists & GPS photo proofs",
  },
  {
    id: "stages",
    permKey: "approveStages",
    label: "Stage Sign-Off",
    shortDesc: "Inspect submitted stages and approve or flag revisions",
  },
  {
    id: "payments",
    permKey: "managePayments",
    label: "Payments & Escrow",
    shortDesc: "Escrow deposits, stage disbursements & approval cap",
  },
  {
    id: "changes",
    permKey: "changeRequests",
    label: "Change Requests",
    shortDesc: "Review and submit site variations within owner cap",
  },
  {
    id: "messages",
    permKey: "messageContractor",
    label: "Builder Chat",
    shortDesc: "Direct project thread synced with builder & owner",
  },
  {
    id: "share",
    permKey: "manageShareLinks",
    label: "Share Links",
    shortDesc: "Generate read-only live progress links for observers",
  },
  {
    id: "invite",
    permKey: "invitePeople",
    label: "Invite People",
    shortDesc: "Invite collaborators or site observers to assigned builds",
  },
];

function ModuleIcon({ id, className = "w-4 h-4" }: { id: RepModuleId; className?: string }) {
  const common = {
    className,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "2",
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
  switch (id) {
    case "overview":
      return (
        <svg {...common}>
          <rect x="3" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="3" width="7" height="7" rx="1.5" />
          <rect x="3" y="14" width="7" height="7" rx="1.5" />
          <rect x="14" y="14" width="7" height="7" rx="1.5" />
        </svg>
      );
    case "progress":
      return (
        <svg {...common}>
          <path d="M3 17l6-6 4 4 8-8" />
          <path d="M17 7h4v4" />
        </svg>
      );
    case "stages":
      return (
        <svg {...common}>
          <path d="M9 11l3 3L22 4" />
          <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
        </svg>
      );
    case "payments":
      return (
        <svg {...common}>
          <rect x="2" y="5" width="20" height="14" rx="2" />
          <line x1="2" y1="10" x2="22" y2="10" />
        </svg>
      );
    case "changes":
      return (
        <svg {...common}>
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" />
          <line x1="12" y1="18" x2="12" y2="12" />
          <line x1="9" y1="15" x2="15" y2="15" />
        </svg>
      );
    case "messages":
      return (
        <svg {...common}>
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        </svg>
      );
    case "share":
      return (
        <svg {...common}>
          <circle cx="18" cy="5" r="3" />
          <circle cx="6" cy="12" r="3" />
          <circle cx="18" cy="19" r="3" />
          <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
          <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
        </svg>
      );
    case "invite":
      return (
        <svg {...common}>
          <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
          <circle cx="8.5" cy="7" r="4" />
          <line x1="20" y1="8" x2="20" y2="14" />
          <line x1="23" y1="11" x2="17" y2="11" />
        </svg>
      );
  }
}

function formatNaira(amount: number): string {
  return `₦${Math.round(amount || 0).toLocaleString("en-NG")}`;
}

function getStageStatusBadge(status?: string): string {
  const s = (status || "Scheduled").toLowerCase();
  if (s.includes("approved") || s.includes("complete")) {
    return "bg-emerald-50 text-emerald-700 border-emerald-200";
  }
  if (s.includes("ready") || s.includes("review")) {
    return "bg-[#FFF4EE] text-[#B33C08] border-[#FDCAA9]";
  }
  if (s.includes("change") || s.includes("flag") || s.includes("revision")) {
    return "bg-rose-50 text-rose-700 border-rose-200";
  }
  if (s.includes("progress")) {
    return "bg-indigo-50 text-[#261A66] border-indigo-200";
  }
  return "bg-[#F7F7FA] text-[#5E5A7D] border-[#E2E0EC]";
}

export function RepDashboardClient() {
  const [liveData, setLiveData] = useState<RepPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeModule, setActiveModule] = useState<RepModuleId>("overview");
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");
  const [toast, setToast] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Module form states
  const [stageNote, setStageNote] = useState<Record<string, string>>({});
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const [crTitle, setCrTitle] = useState("");
  const [crDesc, setCrDesc] = useState("");
  const [crImpact, setCrImpact] = useState("");

  const [chatText, setChatText] = useState("");
  const [shareDays, setShareDays] = useState(7);
  const [copiedLink, setCopiedLink] = useState<string | null>(null);

  const [inviteEmail, setInviteEmail] = useState("");

  // Payments & Escrow filters (matching Owner Transactions page)
  const [paySearch, setPaySearch] = useState("");
  const [payProjectFilter, setPayProjectFilter] = useState("ALL");
  const [payStatusFilter, setPayStatusFilter] = useState("ALL");

  // Stage Sign-Off filter & Stage Detail drill-down (matching Owner ProjectStagesPage / StageDetailPage)
  const [stageFilter, setStageFilter] = useState<"all" | "review" | "approved" | "upcoming">("all");
  const [inspectedStageId, setInspectedStageId] = useState<string | null>(null);
  const [stageDetailTab, setStageDetailTab] = useState<"checklist" | "proof" | "comments">("checklist");
  const [stageCommentInput, setStageCommentInput] = useState<Record<string, string>>({});
  const [previewProofItem, setPreviewProofItem] = useState<any | null>(null);

  // Switch / Link New Owner modal state
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [linkCodeInput, setLinkCodeInput] = useState("");
  const [linkPreview, setLinkPreview] = useState<{
    repId: string;
    ownerName: string;
    email: string;
    discipline: string;
    linkCode: string;
    assignedProjects: Array<{ id: string; title: string }>;
  } | null>(null);
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);

  // Session stability & single-flight sync refs
  const activeRepIdRef = useRef<string | null>(null);
  const inFlightSyncRef = useRef<Promise<void> | null>(null);
  const lastSyncMsRef = useRef<number>(0);
  const hasLoadedRef = useRef<boolean>(false);
  const sessionExpiresAtRef = useRef<number | null>(null);
  const keepAliveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const isSigningOutRef = useRef<boolean>(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3200);
  }, []);

  const scheduleKeepAlive = useCallback((expiresAtSec?: number | null) => {
    if (keepAliveTimerRef.current) {
      clearTimeout(keepAliveTimerRef.current);
      keepAliveTimerRef.current = null;
    }
    if (typeof expiresAtSec === "number" && expiresAtSec > 0) {
      sessionExpiresAtRef.current = expiresAtSec;
    }

    const expSec = sessionExpiresAtRef.current;
    let delayMs = FALLBACK_KEEPALIVE_MS;
    if (expSec) {
      const msUntilExpiry = expSec * 1000 - Date.now();
      delayMs = Math.max(
        60_000,
        Math.min(FALLBACK_KEEPALIVE_MS, msUntilExpiry - REFRESH_BEFORE_EXPIRY_MS)
      );
    }

    keepAliveTimerRef.current = setTimeout(() => {
      void runSilentKeepAliveRef.current();
    }, delayMs);
  }, []);

  const runSilentKeepAlive = useCallback(async () => {
    if (isSigningOutRef.current) return;
    try {
      const lastGlobal = Number(localStorage.getItem(REP_KEEPALIVE_TS_KEY) || "0");
      if (Date.now() - lastGlobal < 60_000) {
        scheduleKeepAlive(sessionExpiresAtRef.current);
        return;
      }
      localStorage.setItem(REP_KEEPALIVE_TS_KEY, String(Date.now()));
    } catch {
      // ignore storage errors
    }

    try {
      const res = await fetch("/api/auth/rep?ping=1&refresh=1", {
        cache: "no-store",
        credentials: "same-origin",
      });
      if (res.status === 403) {
        window.location.assign("/login?role=rep");
        return;
      }
      if (res.ok) {
        const json = await res.json().catch(() => null);
        const nextExp = json?.data?.sessionExpiresAt ?? null;
        if (nextExp) {
          sessionExpiresAtRef.current = nextExp;
          channelRef.current?.postMessage({ type: "refreshed", expiresAt: nextExp });
        }
        scheduleKeepAlive(nextExp);
        return;
      }
    } catch {
      // Transient network failure during background keep-alive — never log out
    }
    if (keepAliveTimerRef.current) clearTimeout(keepAliveTimerRef.current);
    keepAliveTimerRef.current = setTimeout(() => {
      void runSilentKeepAliveRef.current();
    }, 2 * 60 * 1000);
  }, [scheduleKeepAlive]);

  const runSilentKeepAliveRef = useRef(runSilentKeepAlive);
  runSilentKeepAliveRef.current = runSilentKeepAlive;

  const syncRepSession = useCallback(
    async (options?: { force?: boolean; allowRetry?: boolean }) => {
      const force = options?.force ?? true;
      const allowRetry = options?.allowRetry ?? true;

      if (isSigningOutRef.current) return;
      if (inFlightSyncRef.current) return inFlightSyncRef.current;

      const now = Date.now();
      if (!force && now - lastSyncMsRef.current < BACKGROUND_SYNC_THROTTLE_MS) {
        return;
      }

      const task = (async () => {
        lastSyncMsRef.current = Date.now();
        try {
          const repQuery = activeRepIdRef.current
            ? `?repId=${encodeURIComponent(activeRepIdRef.current)}`
            : "";
          const res = await fetch(`/api/auth/rep${repQuery}`, {
            cache: "no-store",
            credentials: "same-origin",
          });

          if (res.status === 403) {
            window.location.assign("/login?role=rep");
            return;
          }

          if (res.status >= 500) {
            if (!hasLoadedRef.current) {
              setError("Temporary server sync delay. Click retry to reconnect.");
            }
            return;
          }

          if (res.status === 401) {
            if (hasLoadedRef.current && allowRetry) {
              await new Promise((r) => setTimeout(r, 900));
              const retryRes = await fetch(`/api/auth/rep${repQuery}`, {
                cache: "no-store",
                credentials: "same-origin",
              });
              if (retryRes.ok) {
                const retryJson = await retryRes.json().catch(() => null);
                if (retryJson?.success && retryJson?.data?.rep) {
                  const payload = retryJson.data as RepPayload;
                  hasLoadedRef.current = true;
                  activeRepIdRef.current = payload.rep.id;
                  setLiveData(payload);
                  if (payload.sessionExpiresAt) {
                    scheduleKeepAlive(payload.sessionExpiresAt);
                  }
                  setError(null);
                  return;
                }
              }
              if (retryRes.status >= 500) return;
            }
            window.location.assign("/login?role=rep");
            return;
          }

          const json = await res.json().catch(() => null);
          if (json?.transient) {
            if (!hasLoadedRef.current) {
              setError(json?.error || "Temporary sync delay. Please try again.");
            }
            return;
          }

          if (!res.ok || !json?.success || !json.data?.rep) {
            if (!hasLoadedRef.current) {
              window.location.assign("/login?role=rep");
            }
            return;
          }

          const payload = json.data as RepPayload;
          hasLoadedRef.current = true;
          activeRepIdRef.current = payload.rep.id;
          setLiveData(payload);
          if (payload.projects.length > 0) {
            setSelectedProjectId((prev) =>
              prev && payload.projects.some((p) => p.id === prev)
                ? prev
                : payload.projects[0].id
            );
          }
          scheduleKeepAlive(payload.sessionExpiresAt ?? null);
          setError(null);
        } catch {
          if (!hasLoadedRef.current) {
            setError("Could not sync representative session. Please check your connection.");
          }
        } finally {
          setLoading(false);
          inFlightSyncRef.current = null;
        }
      })();

      inFlightSyncRef.current = task;
      return task;
    },
    [scheduleKeepAlive]
  );

  const fetchRepSession = useCallback(() => {
    return syncRepSession({ force: true });
  }, [syncRepSession]);

  useEffect(() => {
    void syncRepSession({ force: true });

    let channel: BroadcastChannel | null = null;
    if (typeof window !== "undefined" && "BroadcastChannel" in window) {
      channel = new BroadcastChannel(REP_KEEPALIVE_CHANNEL);
      channelRef.current = channel;
      channel.onmessage = (event) => {
        const msg = event.data;
        if (msg?.type === "refreshed" && typeof msg.expiresAt === "number") {
          scheduleKeepAlive(msg.expiresAt);
        } else if (msg?.type === "signed_out") {
          isSigningOutRef.current = true;
          window.location.assign("/login?role=rep");
        }
      };
    }

    const handleVisibilityOrFocus = () => {
      if (typeof document !== "undefined" && document.hidden) return;
      const expSec = sessionExpiresAtRef.current;
      const nearExpiry = expSec
        ? expSec * 1000 - Date.now() < REFRESH_BEFORE_EXPIRY_MS
        : false;
      void syncRepSession({ force: nearExpiry });
    };

    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);

    // Live 20s background sync while tab is visible so Owner permission toggles & project updates reflect automatically
    const livePoll = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      void syncRepSession({ force: false });
    }, 20_000);

    return () => {
      clearInterval(livePoll);
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      if (keepAliveTimerRef.current) {
        clearTimeout(keepAliveTimerRef.current);
        keepAliveTimerRef.current = null;
      }
      if (channel) {
        channel.close();
        channelRef.current = null;
      }
    };
  }, [syncRepSession, scheduleKeepAlive]);

  const handleSignOut = async () => {
    isSigningOutRef.current = true;
    channelRef.current?.postMessage({ type: "signed_out" });
    await fetch("/api/auth/rep", {
      method: "DELETE",
      credentials: "same-origin",
    }).catch(() => {});
    window.location.assign("/login?role=rep");
  };

  const data: RepPayload | null = liveData;

  const rep = data?.rep;
  const perms = rep?.permissions;
  const projects = data?.projects || [];
  const selectedProject =
    projects.find((p) => p.id === selectedProjectId) || projects[0] || null;

  const enabledCount = useMemo(() => {
    if (!perms) return 0;
    return MODULE_META.filter((m) => Boolean(perms[m.permKey])).length;
  }, [perms]);

  const readyStagesCount = useMemo(() => {
    let count = 0;
    for (const p of projects) {
      for (const s of p.stages || []) {
        const st = String(s.status || "").toLowerCase();
        if (st.includes("ready") || st.includes("review")) count++;
      }
    }
    return count;
  }, [projects]);

  const isModuleEnabled = (id: RepModuleId): boolean => {
    if (id === "overview") return true;
    const meta = MODULE_META.find((m) => m.id === id);
    if (!meta || !perms) return false;
    return Boolean(perms[meta.permKey]);
  };

  // Interactive server-backed handler (Live Postgres)
  const runRepAction = async (payload: Record<string, any>, busyKey: string) => {
    setBusyAction(busyKey);
    try {
      const res = await fetch("/api/rep/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          ...payload,
          repId: activeRepIdRef.current || liveData?.rep?.id,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        showToast(json?.error || "Action blocked or failed.");
        return null;
      }
      await syncRepSession({ force: true });
      return json;
    } catch {
      showToast("Network error executing action.");
      return null;
    } finally {
      setBusyAction(null);
    }
  };

  // Financial summaries & memoized series (kept above early returns per Rules of Hooks)
  const totalAgreedBudgetNaira = useMemo(() => {
    return projects.reduce((sum, p) => sum + Number(p.budgetNaira || 0), 0);
  }, [projects]);

  const isDepositPayment = (p: any) => {
    const s = String(p?.status || "").toUpperCase();
    const purpose = String(p?.purpose || "").toLowerCase();
    return (
      Boolean(p?.isDeposit) ||
      s === "LOCKED_IN_ESCROW" ||
      s === "DEPOSITED_ON_VANTAGED" ||
      purpose === "wallet_deposit" ||
      purpose === "escrow_deposit" ||
      purpose.includes("deposit")
    );
  };

  const totalDisbursedNaira = (data?.payments || [])
    .filter((p) => {
      const s = String(p.status || "").toUpperCase();
      if (isDepositPayment(p)) return false;
      if (s === "PENDING" || s === "FAILED") return false;
      return true;
    })
    .reduce((sum, p) => sum + Number(p.amountNaira || p.amount || 0), 0);

  const totalEscrowLockedNaira = data?.walletSummary
    ? Number(data.walletSummary.totalDepositedOnVantagedNaira || 0)
    : (data?.payments || [])
        .filter((p) => isDepositPayment(p))
        .reduce((sum, p) => sum + Number(p.amountNaira || p.amount || 0), 0);

  const totalRetainageNaira = Math.round(totalDisbursedNaira * 0.05);

  const totalWaitingOnBuilderNaira = (data?.payments || [])
    .filter((p) => {
      const s = String(p.status || "").toUpperCase();
      return s === "AWAITING_CONFIRMATION" || s === "PENDING_CONFIRMATION";
    })
    .reduce((sum, p) => sum + Number(p.amountNaira || p.amount || 0), 0);

  const monthlyFinanceBars = useMemo(() => {
    const now = new Date();
    const bars: Array<{
      key: string;
      label: string;
      amount: number;
      isCurrent: boolean;
      isEstimate: boolean;
    }> = [];

    for (let offset = -5; offset <= 3; offset++) {
      const d = new Date(now.getFullYear(), now.getMonth() + offset, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const label = d.toLocaleDateString("en-US", { month: "short" });
      bars.push({
        key,
        label,
        amount: 0,
        isCurrent: offset === 0,
        isEstimate: offset > 0,
      });
    }

    // Only plot actual paid-out / spent amounts (never deposits held in Vantaged account/escrow)
    for (const pay of data?.payments || []) {
      const s = String(pay?.status || "").toUpperCase();
      if (isDepositPayment(pay) || s === "PENDING" || s === "FAILED") continue;
      const dt = new Date(pay.createdAt || Date.now());
      if (Number.isNaN(dt.getTime())) continue;
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
      const target = bars.find((b) => b.key === key && !b.isEstimate);
      if (target) {
        target.amount += Number(pay.amountNaira || pay.amount || 0);
      }
    }

    const upcomingTranches: number[] = [];
    for (const p of projects) {
      for (const stg of p.stages || []) {
        const st = String(stg.status || "").toLowerCase();
        if (!st.includes("approved") && !st.includes("complete")) {
          const amt = Number(stg.trancheAmount || 0);
          if (amt > 0) upcomingTranches.push(amt);
        }
      }
    }
    const estBars = bars.filter((b) => b.isEstimate);
    upcomingTranches.forEach((amt, idx) => {
      const slot = estBars[idx % estBars.length];
      if (slot) slot.amount += amt;
    });

    return bars;
  }, [data?.payments, projects]);

  const maxMonthlyBar = useMemo(() => {
    return Math.max(1, ...monthlyFinanceBars.map((b) => b.amount));
  }, [monthlyFinanceBars]);

  const filteredPayments = useMemo(() => {
    const q = paySearch.trim().toLowerCase();
    return (data?.payments || []).filter((pay: any) => {
      const projTitle = String(pay.metadata?.projectTitle || "");
      const stageTitle = String(pay.metadata?.stageTitle || pay.metadata?.paymentType || "");
      const ref = String(pay.reference || pay.id || "");
      const status = String(pay.status || "DISBURSED").toUpperCase();

      if (payProjectFilter !== "ALL" && projTitle !== payProjectFilter) return false;
      if (payStatusFilter !== "ALL" && status !== payStatusFilter) return false;
      if (
        q &&
        !projTitle.toLowerCase().includes(q) &&
        !stageTitle.toLowerCase().includes(q) &&
        !ref.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [data?.payments, paySearch, payProjectFilter, payStatusFilter]);

  if (loading) {
    return (
      <div
        style={{ fontFamily: "'Outfit', var(--vt-font-sans), sans-serif" }}
        className="h-screen w-screen flex flex-col items-center justify-center bg-[#F7F7FA] text-[#261A66] gap-3"
      >
        <div className="w-8 h-8 rounded-full border-3 border-[#EF5F18] border-t-transparent animate-spin" />
        <p className="text-xs font-bold text-[#7C7894]">
          Loading Representative Console &amp; Live Permissions...
        </p>
      </div>
    );
  }

  if (!rep || !perms) {
    return (
      <div
        style={{ fontFamily: "'Outfit', var(--vt-font-sans), sans-serif" }}
        className="h-screen w-screen flex items-center justify-center bg-[#F7F7FA] px-4"
      >
        <div className="max-w-sm w-full rounded-2xl border border-[#E2E0EC] bg-white p-6 text-center shadow-[0_12px_32px_rgba(38,26,102,0.08)] flex flex-col items-center gap-3">
          <p className="text-sm font-extrabold text-[#261A66]">Connection Interrupted</p>
          <p className="text-xs text-[#5E5A7D] leading-relaxed">
            {error || "Representative session could not be loaded right now."}
          </p>
          <div className="flex items-center gap-2 mt-1">
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                setError(null);
                void syncRepSession({ force: true });
              }}
              className="h-9 px-4 rounded-lg bg-[#B33C08] hover:bg-[#963106] text-white text-xs font-bold cursor-pointer transition-colors"
            >
              Retry Connection
            </button>
            <button
              type="button"
              onClick={() => window.location.assign("/login?role=rep")}
              className="h-9 px-4 rounded-lg border border-[#E2E0EC] bg-white hover:bg-[#F7F7FA] text-[#261A66] text-xs font-bold cursor-pointer transition-colors"
            >
              Sign In Again
            </button>
          </div>
        </div>
      </div>
    );
  }

  const initials = rep.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");

  const sortedSignOffStages = selectedProject
    ? [...selectedProject.stages].sort((a: any, b: any) => {
        const ar = String(a.status || "").toLowerCase().includes("ready") ? 0 : 1;
        const br = String(b.status || "").toLowerCase().includes("ready") ? 0 : 1;
        return ar - br;
      })
    : [];

  const renderSidebarContent = () => (
    <div className="flex flex-col justify-between h-full py-5 px-3.5 overflow-y-auto">
      <div className="flex flex-col gap-4">
        {/* Brand Header */}
        <div className="px-2 pt-0.5 pb-3.5 flex items-center justify-between border-b border-[#EFEEF5]">
          <div className="flex items-center gap-2">
            <img
              src="/brand/vantaged-measurement-logo.svg"
              alt="Vantaged"
              className="h-7 w-auto max-w-[138px] object-contain"
            />
            <span className="px-1.5 py-0.5 rounded bg-[#261A66] text-white text-[9px] font-mono font-bold tracking-wider">
              REP
            </span>
          </div>
          {mobileMenuOpen && (
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="md:hidden text-xs font-bold text-[#7C7894] hover:text-[#261A66]"
            >
              ✕
            </button>
          )}
        </div>

        {/* Navigation Modules */}
        <nav className="flex flex-col gap-1">
          <button
            type="button"
            onClick={() => {
              setActiveModule("overview");
              setMobileMenuOpen(false);
            }}
            className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              activeModule === "overview"
                ? "bg-[#FFF4EE] text-[#B33C08] border border-[#FDCAA9] shadow-2xs"
                : "text-[#5E5A7D] hover:bg-[#F7F7FA] hover:text-[#261A66] border border-transparent"
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <ModuleIcon id="overview" className="w-4 h-4 shrink-0" />
              <span className="truncate">Overview</span>
            </span>
            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono bg-white border border-[#E2E0EC] text-[#261A66]">
              {enabledCount}/7
            </span>
          </button>

          <div className="px-3 pt-3 pb-1 text-[10px] font-mono font-bold uppercase tracking-wider text-[#A3A0B8]">
            Delegated Modules
          </div>

          {MODULE_META.map((mod) => {
            const enabled = Boolean(perms[mod.permKey]);
            const isActive = activeModule === mod.id;
            const showAttention = mod.id === "stages" && enabled && readyStagesCount > 0;

            return (
              <button
                key={mod.id}
                type="button"
                onClick={() => {
                  setActiveModule(mod.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  isActive
                    ? "bg-[#FFF4EE] text-[#B33C08] font-bold border border-[#FDCAA9] shadow-2xs"
                    : enabled
                    ? "text-[#261A66] hover:bg-[#F7F7FA] border border-transparent"
                    : "text-[#A3A0B8] hover:bg-[#F7F7FA]/60 border border-transparent"
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <ModuleIcon id={mod.id} className="w-4 h-4 shrink-0 opacity-85" />
                  <span className="truncate">{mod.label}</span>
                </span>
                {showAttention ? (
                  <span className="px-1.5 py-0.5 rounded-full bg-[#EF5F18] text-white text-[10px] font-mono font-bold shrink-0">
                    {readyStagesCount}
                  </span>
                ) : enabled ? (
                  <span
                    className="w-2 h-2 rounded-full bg-emerald-500 shrink-0"
                    title="Enabled by Owner"
                  />
                ) : (
                  <svg
                    className="w-3.5 h-3.5 text-[#A3A0B8] shrink-0"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                  </svg>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Owner Switcher, Link Code & Rep Profile Card */}
      <div className="pt-3 mt-4 border-t border-[#EFEEF5] flex flex-col gap-2">
        {(data?.mandates?.length || 0) > 1 && (
          <div className="p-2.5 rounded-xl bg-[#FFF4EE] border border-[#FDCAA9]">
            <label className="block text-[9px] font-mono font-bold uppercase tracking-wider text-[#B33C08] mb-1">
              Active Property Owner
            </label>
            <select
              value={rep.id}
              onChange={(e) => {
                const nextId = e.target.value;
                setActiveModule("overview");
                activeRepIdRef.current = nextId;
                void syncRepSession({ force: true });
              }}
              className="w-full h-8 px-2 rounded-md bg-white border border-[#FDCAA9] text-[11px] font-bold text-[#261A66] outline-none cursor-pointer"
            >
              {data!.mandates!.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.ownerName} ({m.assignedProjectsCount} site
                  {m.assignedProjectsCount === 1 ? "" : "s"})
                </option>
              ))}
            </select>
          </div>
        )}

        <button
          type="button"
          onClick={() => {
            setLinkCodeInput("");
            setLinkPreview(null);
            setLinkError(null);
            setLinkModalOpen(true);
            setMobileMenuOpen(false);
          }}
          className="w-full h-8.5 px-2.5 rounded-lg bg-[#F7F7FA] border border-dashed border-[#CBC8DA] hover:border-[#EF5F18] hover:bg-[#FFF4EE] text-[11px] font-bold text-[#261A66] hover:text-[#B33C08] transition-colors cursor-pointer flex items-center justify-center gap-1.5"
        >
          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
            <line x1="12" y1="5" x2="12" y2="19" />
            <line x1="5" y1="12" x2="19" y2="12" />
          </svg>
          <span>Link / Switch Owner Code</span>
        </button>

        <div className="p-2.5 rounded-xl bg-[#F7F7FA] border border-[#E2E0EC]">
          <div className="flex items-center gap-2.5">
            <div className="w-8.5 h-8.5 rounded-full bg-[#261A66] text-white font-extrabold text-xs flex items-center justify-center shrink-0">
              {initials}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-[#261A66] truncate">{rep.name}</p>
              <p className="text-[10px] text-[#7C7894] truncate">
                Rep for {rep.ownerName}
              </p>
            </div>
          </div>
          <div className="mt-2.5 flex items-center gap-1.5">
            <button
              type="button"
              onClick={fetchRepSession}
              className="flex-1 h-7 rounded-md bg-white border border-[#E2E0EC] hover:border-[#EF5F18] text-[10px] font-bold text-[#261A66] cursor-pointer transition-colors"
            >
              Sync Access
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="h-7 px-2.5 rounded-md bg-rose-50 border border-rose-200 hover:bg-rose-100 text-[10px] font-bold text-rose-700 cursor-pointer transition-colors"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  const renderLockedGate = (modId: Exclude<RepModuleId, "overview">) => {
    const meta = MODULE_META.find((m) => m.id === modId)!;
    return (
      <div className="rounded-2xl border border-[#E2E0EC] bg-white p-10 text-center max-w-lg mx-auto my-8 shadow-[0_12px_32px_rgba(38,26,102,0.06)] flex flex-col items-center gap-3.5">
        <div className="w-14 h-14 rounded-2xl bg-[#F7F7FA] border border-[#E2E0EC] flex items-center justify-center text-[#7C7894]">
          <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
          </svg>
        </div>
        <span className="px-2.5 py-0.5 rounded-full bg-[#EFEEF5] text-[10px] font-mono font-bold uppercase tracking-wider text-[#5E5A7D]">
          Owner Permission Required
        </span>
        <h2 className="text-lg font-extrabold text-[#261A66]">
          {meta.label} is Turned Off
        </h2>
        <p className="text-xs text-[#5E5A7D] leading-relaxed">
          <strong className="text-[#261A66]">{rep.ownerName}</strong> has not enabled{" "}
          <strong className="text-[#261A66]">{meta.label}</strong> for your Representative profile yet. Once they toggle this module ON in their Representatives page, click{" "}
          <strong>Check Updated Permissions</strong> to unlock it immediately.
        </p>
        <button
          type="button"
          onClick={fetchRepSession}
          className="mt-1 h-10 px-5 rounded-lg bg-[#B33C08] hover:bg-[#963106] text-white text-xs font-bold cursor-pointer shadow-xs transition-colors"
        >
          Check Updated Permissions
        </button>
      </div>
    );
  };

  const activeConv =
    data?.conversations.find((c) => c.projectId === selectedProject?.id) ||
    data?.conversations[0] ||
    null;

  return (
    <div
      style={{ fontFamily: "'Outfit', var(--vt-font-sans), sans-serif" }}
      className="h-screen w-screen max-h-screen overflow-hidden flex flex-col md:flex-row bg-[#F7F7FA] text-[#261A66] select-none relative"
    >
      {/* Subtle decorative background wave matching Owner Dashboard */}
      <div className="absolute inset-0 pointer-events-none opacity-35 z-0 overflow-hidden">
        <svg className="w-full h-full" viewBox="0 0 1440 900" fill="none" preserveAspectRatio="none">
          <path
            d="M-100 200 C 300 100, 600 450, 1500 100"
            stroke="#CBC8DA"
            strokeWidth="1.2"
            fill="none"
          />
          <path
            d="M-50 750 C 400 650, 800 850, 1550 650"
            stroke="#CBC8DA"
            strokeWidth="1.2"
            fill="none"
          />
          <circle cx="1380" cy="550" r="4" fill="#EF5F18" fillOpacity="0.55" />
          <circle cx="80" cy="650" r="4" fill="#2E9E57" fillOpacity="0.55" />
        </svg>
      </div>

      {/* Desktop Sidebar */}
      <aside className="relative z-10 hidden md:flex md:w-[268px] h-full shrink-0 bg-white border-r border-[#E2E0EC] shadow-[2px_0_16px_rgba(38,26,102,0.04)]">
        <div className="w-full">{renderSidebarContent()}</div>
      </aside>

      {/* Mobile Top Bar & Drawer */}
      <div className="relative z-10 md:hidden h-14 px-4 bg-white border-b border-[#E2E0EC] flex items-center justify-between shrink-0">
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="h-9 px-3 rounded-lg border border-[#E2E0EC] text-xs font-bold text-[#261A66]"
        >
          Menu ({enabledCount}/7)
        </button>
        <div className="flex items-center gap-2">
          <span className="text-xs font-extrabold text-[#261A66] truncate max-w-[140px]">
            {rep.name}
          </span>
        </div>
        <button
          type="button"
          onClick={handleSignOut}
          className="text-xs font-bold text-rose-600"
        >
          Sign Out
        </button>
      </div>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div className="fixed inset-0 bg-[#170F42]/50" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative z-10 w-72 max-w-[85vw] bg-white h-full shadow-2xl">
            {renderSidebarContent()}
          </div>
        </div>
      )}

      {/* Main Workspace */}
      <main className="relative z-10 flex-1 h-full overflow-y-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col gap-5 pb-12">
        {toast && (
          <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-xl bg-[#261A66] text-white text-xs font-bold shadow-[0_12px_28px_rgba(38,26,102,0.28)] flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-[#EF5F18]" />
            <span>{toast}</span>
          </div>
        )}

        {/* Clean Top Header Bar */}
        <header className="rounded-2xl bg-white/95 backdrop-blur-xs border border-[#E2E0EC] px-5 py-3.5 shadow-[0_4px_16px_rgba(38,26,102,0.04)] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#261A66]">
              {activeModule === "overview"
                ? `Representative Workspace`
                : MODULE_META.find((m) => m.id === activeModule)?.label}
            </h1>
            <p className="text-xs text-[#7C7894] font-medium mt-0.5 truncate">
              Acting for <strong className="text-[#261A66]">{rep.ownerName}</strong>
              {rep.discipline ? ` · ${rep.discipline}` : ""}
              {rep.licenseNumber ? ` · ${rep.licenseNumber}` : ""}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {projects.length > 0 && (
              <div className="flex items-center gap-2 bg-[#F7F7FA] border border-[#E2E0EC] rounded-xl px-3 py-1.5">
                <span className="text-[10px] font-mono font-bold uppercase text-[#7C7894]">
                  Active Site
                </span>
                <select
                  value={selectedProject?.id || ""}
                  onChange={(e) => setSelectedProjectId(e.target.value)}
                  className="bg-transparent text-xs font-extrabold text-[#261A66] outline-none cursor-pointer pr-1"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title} ({p.progressPercent}%)
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </header>

        {/* ── MODULE: OVERVIEW & LIVE PERMISSIONS MATRIX ── */}
        {activeModule === "overview" && (
          <div className="flex flex-col gap-5">
            {/* Clean Hero Mandate Banner (No Cluttered Badges) */}
            <section
              style={{
                background:
                  "linear-gradient(135deg, #261A66 0%, #3E1F74 52%, #7D2966 80%, #D84C0B 100%)",
              }}
              className="rounded-2xl p-6 text-white shadow-[0_16px_36px_rgba(38,26,102,0.18)] flex flex-col lg:flex-row lg:items-center justify-between gap-5"
            >
              <div className="flex flex-col gap-1.5 max-w-2xl">
                <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight">
                  Welcome back, {rep.name}
                </h2>
                <p className="text-xs sm:text-sm text-white/85 leading-relaxed">
                  {rep.mandateSummary ||
                    `Acting as authorized representative for ${rep.ownerName}. All actions are logged directly to the Owner's immutable verification audit trail.`}
                </p>
              </div>

              <div className="flex flex-wrap lg:flex-col items-stretch gap-2 shrink-0 min-w-[210px]">
                {perms.approveStages && (
                  <button
                    type="button"
                    onClick={() => setActiveModule("stages")}
                    className="h-10 px-4 rounded-xl bg-[#EF5F18] hover:bg-[#D84C0B] text-white text-xs font-extrabold shadow-sm cursor-pointer transition-colors flex items-center justify-between gap-2"
                  >
                    <span>Review Ready Stages</span>
                    <span className="font-mono text-xs">{readyStagesCount}</span>
                  </button>
                )}
                {perms.messageContractor && (
                  <button
                    type="button"
                    onClick={() => setActiveModule("messages")}
                    className="h-9 px-4 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white text-xs font-bold cursor-pointer transition-colors text-left"
                  >
                    Open Builder Chat →
                  </button>
                )}
              </div>
            </section>

            {/* 4 Executive KPI Stat Cards */}
            <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <div className="rounded-2xl bg-white border border-[#E2E0EC] p-5 shadow-[0_6px_20px_rgba(38,26,102,0.04)] flex flex-col justify-between gap-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-mono uppercase text-[#7C7894] font-bold">
                    Active Permissions
                  </span>
                  <span className="w-8 h-8 rounded-lg bg-[#FFF4EE] text-[#D84C0B] flex items-center justify-center">
                    <ModuleIcon id="overview" className="w-4 h-4" />
                  </span>
                </div>
                <div>
                  <p
                    className="text-2xl font-extrabold text-[#261A66]"
                    style={{ fontFeatureSettings: "'tnum' 1" }}
                  >
                    {enabledCount}{" "}
                    <span className="text-xs font-bold text-[#7C7894]">/ 7 Modules</span>
                  </p>
                  <div className="w-full h-1.5 rounded-full bg-[#EFEEF5] mt-2 overflow-hidden">
                    <div
                      className="h-full bg-[#EF5F18] rounded-full transition-all"
                      style={{ width: `${(enabledCount / 7) * 100}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="rounded-2xl bg-white border border-[#E2E0EC] p-5 shadow-[0_6px_20px_rgba(38,26,102,0.04)] flex flex-col justify-between gap-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-mono uppercase text-[#7C7894] font-bold">
                    Assigned Sites
                  </span>
                  <span className="w-8 h-8 rounded-lg bg-indigo-50 text-[#261A66] flex items-center justify-center">
                    <ModuleIcon id="progress" className="w-4 h-4" />
                  </span>
                </div>
                <div>
                  <p
                    className="text-2xl font-extrabold text-[#261A66]"
                    style={{ fontFeatureSettings: "'tnum' 1" }}
                  >
                    {projects.length || rep.assignedProjects.length}
                  </p>
                  <p className="text-[11px] text-[#7C7894] mt-1 truncate">
                    {selectedProject
                      ? `${selectedProject.title} · ${selectedProject.progressPercent}%`
                      : rep.assignedProjects[0]?.title || "Awaiting assignment"}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setActiveModule("stages")}
                className={`rounded-2xl border p-5 shadow-[0_6px_20px_rgba(38,26,102,0.04)] flex flex-col justify-between gap-3 text-left transition-all cursor-pointer ${
                  readyStagesCount > 0
                    ? "bg-[#FFF4EE]/60 border-[#FDCAA9] hover:border-[#EF5F18]"
                    : "bg-white border-[#E2E0EC] hover:border-[#CBC8DA]"
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <span className="text-[11px] font-mono uppercase text-[#7C7894] font-bold">
                    Awaiting Sign-Off
                  </span>
                  <span className="w-8 h-8 rounded-lg bg-[#EF5F18]/15 text-[#B33C08] flex items-center justify-center">
                    <ModuleIcon id="stages" className="w-4 h-4" />
                  </span>
                </div>
                <div>
                  <p
                    className="text-2xl font-extrabold text-[#261A66]"
                    style={{ fontFeatureSettings: "'tnum' 1" }}
                  >
                    {readyStagesCount}
                  </p>
                  <p className="text-[11px] font-semibold text-[#B33C08] mt-1">
                    {readyStagesCount > 0
                      ? "Submitted proof ready for review →"
                      : "All submitted stages reviewed"}
                  </p>
                </div>
              </button>

              <div className="rounded-2xl bg-white border border-[#E2E0EC] p-5 shadow-[0_6px_20px_rgba(38,26,102,0.04)] flex flex-col justify-between gap-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-mono uppercase text-[#7C7894] font-bold">
                    Stages Verified
                  </span>
                  <span className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
                    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  </span>
                </div>
                <div>
                  <p
                    className="text-2xl font-extrabold text-[#261A66]"
                    style={{ fontFeatureSettings: "'tnum' 1" }}
                  >
                    {rep.stagesVerifiedCount || 0}
                  </p>
                  <p className="text-[11px] text-[#7C7894] mt-1 truncate">
                    Escrow Cap:{" "}
                    <strong className="text-[#261A66]">
                      {perms.maxEscrowLimit ? `₦${perms.maxEscrowLimit}M` : "Owner Only"}
                    </strong>
                  </p>
                </div>
              </div>
            </section>

            {/* Split Row: Active Site Snapshot (7 cols) + Activity Feed (5 cols) */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Active Site Snapshot */}
              <div className="lg:col-span-7 rounded-2xl bg-white border border-[#E2E0EC] p-5 shadow-[0_6px_20px_rgba(38,26,102,0.04)] flex flex-col gap-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-extrabold text-[#261A66]">
                      Active Site Milestone Snapshot
                    </h2>
                    <p className="text-xs text-[#7C7894]">
                      {selectedProject
                        ? `${selectedProject.title} · ${selectedProject.companyName}`
                        : "No active project assigned yet"}
                    </p>
                  </div>
                  {selectedProject && perms.viewProgress && (
                    <button
                      type="button"
                      onClick={() => setActiveModule("progress")}
                      className="text-xs font-bold text-[#D84C0B] hover:underline cursor-pointer shrink-0"
                    >
                      Full Timeline →
                    </button>
                  )}
                </div>

                {selectedProject ? (
                  <>
                    <div className="p-3.5 rounded-xl bg-[#F7F7FA] border border-[#E2E0EC]">
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <span className="font-bold text-[#261A66]">Verified Build Progress</span>
                        <span
                          className="font-mono font-extrabold text-[#D84C0B]"
                          style={{ fontFeatureSettings: "'tnum' 1" }}
                        >
                          {selectedProject.progressPercent}%
                        </span>
                      </div>
                      <div className="w-full h-2.5 rounded-full bg-[#E2E0EC] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#261A66] to-[#EF5F18] transition-all"
                          style={{ width: `${Math.min(100, selectedProject.progressPercent)}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex flex-col gap-2">
                      {selectedProject.stages.length === 0 ? (
                        <p className="text-xs text-[#7C7894] py-4 text-center">
                          No build stages published for this site yet.
                        </p>
                      ) : (
                        selectedProject.stages.slice(0, 4).map((stg: any, idx: number) => (
                          <div
                            key={stg.id || idx}
                            className="p-3 rounded-xl border border-[#EFEEF5] hover:border-[#E2E0EC] bg-white flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-[#261A66] truncate">
                                Stage {stg.stageNumber || idx + 1}: {stg.title}
                              </p>
                              <p className="text-[11px] text-[#7C7894] truncate">
                                {stg.targetEndDate || "Per Schedule"}
                                {stg.weightPercent ? ` · ${stg.weightPercent}% weight` : ""}
                              </p>
                            </div>
                            <span
                              className={`px-2.5 py-1 rounded-full text-[10px] font-bold border shrink-0 ${getStageStatusBadge(
                                stg.status
                              )}`}
                            >
                              {stg.status || "Scheduled"}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </>
                ) : (
                  <div className="py-10 text-center text-xs text-[#7C7894]">
                    Once {rep.ownerName} assigns you to an active project, live milestone progress will appear here.
                  </div>
                )}
              </div>

              {/* Recent Activity Feed */}
              <div className="lg:col-span-5 rounded-2xl bg-white border border-[#E2E0EC] p-5 shadow-[0_6px_20px_rgba(38,26,102,0.04)] flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-extrabold text-[#261A66]">
                    Recent Activity Trail
                  </h2>
                  <span className="text-[10px] font-mono uppercase font-bold text-[#7C7894]">
                    Immutable Log
                  </span>
                </div>

                {(rep.recentAudits || []).length === 0 ? (
                  <p className="text-xs text-[#7C7894] leading-relaxed py-6 text-center">
                    No actions recorded yet. Approved stages, change requests, and site notes appear here and on the Owner&apos;s audit trail.
                  </p>
                ) : (
                  <div className="flex flex-col divide-y divide-[#EFEEF5]">
                    {rep.recentAudits.slice(0, 6).map((a) => (
                      <div key={a.id} className="py-3 flex items-start gap-2.5 text-xs">
                        <span
                          className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${
                            a.status === "Verified & Cleared"
                              ? "bg-emerald-500"
                              : a.status === "Punch List Flagged"
                              ? "bg-rose-500"
                              : "bg-[#EF5F18]"
                          }`}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="font-bold text-[#261A66] leading-snug">{a.action}</p>
                          <div className="flex items-center justify-between gap-2 mt-1 text-[10px] text-[#7C7894]">
                            <span className="truncate">
                              {a.projectTitle} · {a.module}
                            </span>
                            <span className="font-mono shrink-0">{a.timestamp}</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            {/* 7-Module Access Matrix */}
            <section className="rounded-2xl bg-white border border-[#E2E0EC] p-5 shadow-[0_6px_20px_rgba(38,26,102,0.04)]">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                <div>
                  <h2 className="text-sm font-extrabold text-[#261A66]">
                    Delegated Access Matrix
                  </h2>
                  <p className="text-xs text-[#7C7894]">
                    Controlled in real time by {rep.ownerName}. Click any enabled module to jump straight in.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={fetchRepSession}
                  className="h-8.5 px-3.5 rounded-lg bg-[#F7F7FA] border border-[#E2E0EC] hover:border-[#EF5F18] text-xs font-bold text-[#261A66] cursor-pointer self-start sm:self-auto"
                >
                  Refresh Live Access
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                {MODULE_META.map((mod) => {
                  const enabled = Boolean(perms[mod.permKey]);
                  return (
                    <button
                      key={mod.id}
                      type="button"
                      onClick={() => setActiveModule(mod.id)}
                      className={`p-4 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-2.5 ${
                        enabled
                          ? "bg-white border-[#E2E0EC] hover:border-[#EF5F18] hover:shadow-[0_8px_22px_rgba(38,26,102,0.07)]"
                          : "bg-[#F7F7FA]/80 border-[#EFEEF5] opacity-75 hover:opacity-100"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                            enabled
                              ? "bg-[#FFF4EE] text-[#D84C0B]"
                              : "bg-[#EFEEF5] text-[#7C7894]"
                          }`}
                        >
                          <ModuleIcon id={mod.id} className="w-4 h-4" />
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            enabled
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : "bg-[#EFEEF5] text-[#7C7894]"
                          }`}
                        >
                          {enabled ? "Enabled" : "Locked"}
                        </span>
                      </div>
                      <div>
                        <p className="text-xs font-extrabold text-[#261A66]">{mod.label}</p>
                        <p className="text-[11px] text-[#7C7894] leading-snug mt-0.5">
                          {mod.shortDesc}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        {/* ── MODULE 1: VIEW PROGRESS ── */}
        {activeModule === "progress" &&
          (!isModuleEnabled("progress") ? (
            renderLockedGate("progress")
          ) : !selectedProject ? (
            <div className="rounded-2xl bg-white border border-[#E2E0EC] p-8 text-center text-xs text-[#7C7894]">
              No active build data found for your assigned site yet.
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <div className="rounded-2xl bg-white border border-[#E2E0EC] p-5 shadow-[0_6px_20px_rgba(38,26,102,0.04)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <span className="text-[10px] font-mono uppercase font-bold text-[#D84C0B]">
                    {selectedProject.category}
                  </span>
                  <h2 className="text-lg font-extrabold text-[#261A66] mt-0.5">
                    {selectedProject.title}
                  </h2>
                  <p className="text-xs text-[#7C7894]">
                    {selectedProject.location} · Builder:{" "}
                    <strong className="text-[#261A66]">{selectedProject.companyName}</strong>
                  </p>
                </div>
                <div className="flex items-center gap-3 min-w-[200px]">
                  <div className="flex-1 h-2.5 rounded-full bg-[#EFEEF5] overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-[#261A66] to-[#EF5F18] rounded-full"
                      style={{ width: `${Math.min(100, selectedProject.progressPercent)}%` }}
                    />
                  </div>
                  <span
                    className="text-base font-black text-[#261A66]"
                    style={{ fontFeatureSettings: "'tnum' 1" }}
                  >
                    {selectedProject.progressPercent}%
                  </span>
                </div>
              </div>

              <div className="flex flex-col gap-3.5">
                {selectedProject.stages.length === 0 ? (
                  <div className="rounded-2xl bg-white border border-[#E2E0EC] p-6 text-xs text-[#7C7894]">
                    Stages have not been published for this build yet.
                  </div>
                ) : (
                  selectedProject.stages.map((stg: any, idx: number) => {
                    const checklist = Array.isArray(stg.checklist) ? stg.checklist : [];
                    const passedCount = checklist.filter((c: any) => c.isPassed).length;
                    return (
                      <div
                        key={stg.id || idx}
                        className="rounded-2xl bg-white border border-[#E2E0EC] p-5 shadow-[0_6px_20px_rgba(38,26,102,0.04)] flex flex-col gap-3.5"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-[10px] font-mono font-bold uppercase text-[#7C7894]">
                                Stage {stg.stageNumber || idx + 1}
                              </span>
                              {stg.weightPercent && (
                                <span className="text-[10px] font-mono text-[#7C7894]">
                                  · {stg.weightPercent}% Weight
                                </span>
                              )}
                              {stg.targetEndDate && (
                                <span className="text-[10px] font-mono text-[#7C7894]">
                                  · {stg.targetEndDate}
                                </span>
                              )}
                            </div>
                            {(() => {
                              const stNorm = String(stg.status || "Scheduled").trim().toLowerCase();
                              const isReached =
                                stNorm === "approved" ||
                                stNorm === "ready for review" ||
                                stNorm === "in progress" ||
                                stNorm.includes("change") ||
                                stNorm.includes("revision") ||
                                stNorm.includes("fix") ||
                                stNorm.includes("dispute");
                              return isReached ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setInspectedStageId(String(stg.id));
                                    setStageDetailTab("checklist");
                                    if (isModuleEnabled("stages")) {
                                      setActiveModule("stages");
                                    }
                                  }}
                                  className="text-left group mt-0.5 flex items-center gap-1.5 cursor-pointer"
                                >
                                  <h3 className="text-sm sm:text-base font-extrabold text-[#261A66] group-hover:text-[#D84C0B] group-hover:underline transition-colors">
                                    {stg.title}
                                  </h3>
                                  <span className="text-[11px] font-bold text-[#EF5F18] opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                                    View Details →
                                  </span>
                                </button>
                              ) : (
                                <h3 className="text-sm sm:text-base font-extrabold text-[#7C7894] mt-0.5">
                                  {stg.title}
                                </h3>
                              );
                            })()}
                          </div>
                          <span
                            className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${getStageStatusBadge(
                              stg.status
                            )}`}
                          >
                            {stg.status || "Scheduled"}
                          </span>
                        </div>

                        {stg.description && (
                          <p className="text-xs text-[#5E5A7D] leading-relaxed">{stg.description}</p>
                        )}

                        {checklist.length > 0 && (
                          <div className="p-3.5 rounded-xl bg-[#F7F7FA] border border-[#EFEEF5] flex flex-col gap-1.5">
                            <div className="flex items-center justify-between text-[10px] font-mono font-bold uppercase text-[#7C7894] mb-1">
                              <span>Inspection Checklist</span>
                              <span>
                                {passedCount}/{checklist.length} Passed
                              </span>
                            </div>
                            {checklist.map((item: any) => (
                              <div key={item.id} className="flex items-center gap-2 text-xs">
                                <span
                                  className={`w-4 h-4 rounded flex items-center justify-center text-[10px] font-bold shrink-0 ${
                                    item.isPassed
                                      ? "bg-emerald-600 text-white"
                                      : "bg-white border border-[#CBC8DA] text-transparent"
                                  }`}
                                >
                                  ✓
                                </span>
                                <span
                                  className={
                                    item.isPassed ? "text-[#261A66] font-medium" : "text-[#7C7894]"
                                  }
                                >
                                  {item.label}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}

                        {Array.isArray(stg.proofMedia) && stg.proofMedia.length > 0 && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-1">
                            {stg.proofMedia.map((m: any) => (
                              <a
                                key={m.id}
                                href={m.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="group rounded-xl border border-[#E2E0EC] hover:border-[#EF5F18] bg-[#F7F7FA] overflow-hidden transition-all flex flex-col"
                              >
                                {m.url && (
                                  <div className="h-32 w-full bg-[#EFEEF5] overflow-hidden">
                                    <img
                                      src={m.url}
                                      alt={m.title || "Site Proof"}
                                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                    />
                                  </div>
                                )}
                                <div className="p-2.5 flex flex-col gap-0.5">
                                  <span className="text-xs font-bold text-[#261A66] truncate">
                                    {m.title || "Site Media Proof"}
                                  </span>
                                  <span className="text-[10px] font-mono text-[#7C7894] truncate">
                                    {(m.gpsLabel || m.gpsLocation) ? `${m.gpsLabel || m.gpsLocation} · ` : ""}
                                    {m.capturedAt || m.timestamp || "Open Proof ↗"}
                                  </span>
                                </div>
                              </a>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          ))}

        {/* ── MODULE 2: STAGE SIGN-OFF (Owner Building Stages Parity — Strict Ready-for-Review Only) ── */}
        {activeModule === "stages" &&
          (!isModuleEnabled("stages") ? (
            renderLockedGate("stages")
          ) : !selectedProject ? (
            <div className="rounded-2xl bg-white border border-[#E2E0EC] p-8 text-center text-xs text-[#7C7894]">
              No assigned project available for stage sign-off.
            </div>
          ) : (() => {
            const orderedStages = [...selectedProject.stages].sort(
              (a: any, b: any) => Number(a.stageNumber || 0) - Number(b.stageNumber || 0)
            );
            const approvedCnt = orderedStages.filter(
              (s: any) => String(s.status || "").trim().toLowerCase() === "approved"
            ).length;
            const readyCnt = orderedStages.filter(
              (s: any) => String(s.status || "").trim().toLowerCase() === "ready for review"
            ).length;
            const upcomingCnt = orderedStages.length - approvedCnt - readyCnt;
            const visibleStages = orderedStages.filter((s: any) => {
              const st = String(s.status || "").trim().toLowerCase();
              if (stageFilter === "review") return st === "ready for review";
              if (stageFilter === "approved") return st === "approved";
              if (stageFilter === "upcoming") return st !== "approved" && st !== "ready for review";
              return true;
            });

            const isStageReached = (status: unknown) => {
              const st = String(status || "Scheduled").trim().toLowerCase();
              return (
                st === "approved" ||
                st === "ready for review" ||
                st === "in progress" ||
                st.includes("change") ||
                st.includes("revision") ||
                st.includes("fix") ||
                st.includes("dispute")
              );
            };

            const inspectedStageIndex = inspectedStageId
              ? orderedStages.findIndex((s: any) => String(s.id) === String(inspectedStageId))
              : -1;
            const rawInspectedStage =
              inspectedStageIndex >= 0 ? orderedStages[inspectedStageIndex] : null;
            const inspectedStage =
              rawInspectedStage && isStageReached(rawInspectedStage.status)
                ? rawInspectedStage
                : null;

            if (inspectedStage) {
              const stStatusNorm = String(inspectedStage.status || "Scheduled").trim().toLowerCase();
              const stIsReady = stStatusNorm === "ready for review";
              const stIsApproved = stStatusNorm === "approved";
              const stIsInProgress = stStatusNorm === "in progress";
              const stIsRevision =
                stStatusNorm.includes("change") ||
                stStatusNorm.includes("revision") ||
                stStatusNorm.includes("fix");
              const stChecklist: any[] = Array.isArray(inspectedStage.checklist)
                ? inspectedStage.checklist
                : [];
              const stPassedCount = stChecklist.filter(
                (c: any) => c.isPassed || c.isCompleted
              ).length;
              const stProofs: any[] = Array.isArray(inspectedStage.proofMedia)
                ? inspectedStage.proofMedia
                : Array.isArray(inspectedStage.proofItems)
                ? inspectedStage.proofItems
                : [];
              const stComments: any[] = Array.isArray(inspectedStage.comments)
                ? inspectedStage.comments
                : [];
              const prevStage = inspectedStageIndex > 0 ? orderedStages[inspectedStageIndex - 1] : null;
              const nextStage =
                inspectedStageIndex < orderedStages.length - 1
                  ? orderedStages[inspectedStageIndex + 1]
                  : null;

              return (
                <div className="flex flex-col gap-4">
                  {/* Top Breadcrumb Navigation */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setInspectedStageId(null)}
                      className="inline-flex items-center gap-1.5 h-8.5 px-3 rounded-lg bg-white border border-[#E2E0EC] hover:border-[#EF5F18] text-xs font-bold text-[#261A66] hover:text-[#D84C0B] cursor-pointer transition-colors"
                    >
                      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                        <path d="M19 12H5M12 19l-7-7 7-7" />
                      </svg>
                      Back to All Building Stages
                    </button>
                    <div className="text-[11px] font-semibold text-[#7C7894]">
                      {selectedProject.title} <span className="mx-1">/</span>
                      <span className="text-[#261A66] font-bold">
                        Stage {inspectedStage.stageNumber || inspectedStageIndex + 1}
                      </span>
                    </div>
                  </div>

                  {/* Stage Detail Hero Card (Matching Owner ProjectStageDetailPage) */}
                  <section
                    className={`bg-white rounded-2xl border p-5 sm:p-6 shadow-2xs flex flex-col gap-4 ${
                      stIsReady ? "border-[#EF5F18] ring-1 ring-[#EF5F18]/20" : "border-[#E2E0EC]"
                    }`}
                  >
                    <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                      <div className="flex items-start gap-3.5 min-w-0">
                        <span
                          className={`w-10 h-10 rounded-xl flex items-center justify-center text-sm font-black shrink-0 ${
                            stIsApproved
                              ? "bg-emerald-100 text-emerald-800"
                              : stIsReady
                              ? "bg-[#EF5F18] text-white"
                              : stIsInProgress
                              ? "bg-indigo-100 text-[#261A66]"
                              : stIsRevision
                              ? "bg-rose-100 text-rose-700"
                              : "bg-[#EFEEF5] text-[#7C7894]"
                          }`}
                        >
                          {stIsApproved ? "✓" : inspectedStage.stageNumber || inspectedStageIndex + 1}
                        </span>
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="px-2 py-0.5 rounded-md bg-[#F7F7FA] border border-[#E2E0EC] text-[10.5px] font-bold text-[#261A66]">
                              Stage {inspectedStage.stageNumber || inspectedStageIndex + 1} of {orderedStages.length}
                            </span>
                            {inspectedStage.weightPercent ? (
                              <span className="px-2 py-0.5 rounded-md bg-[#F7F7FA] border border-[#E2E0EC] text-[10.5px] font-bold text-[#5E5A7D]">
                                {inspectedStage.weightPercent}% of Budget
                              </span>
                            ) : null}
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${getStageStatusBadge(
                                inspectedStage.status
                              )}`}
                            >
                              {inspectedStage.status || "Scheduled"}
                            </span>
                          </div>
                          <h2 className="text-lg sm:text-xl font-black text-[#261A66] tracking-tight">
                            {inspectedStage.title}
                          </h2>
                          {inspectedStage.description ? (
                            <p className="text-xs text-[#5E5A7D] leading-relaxed max-w-2xl">
                              {inspectedStage.description}
                            </p>
                          ) : null}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                        {inspectedStage.trancheAmount ? (
                          <div className="px-3.5 py-2.5 rounded-xl bg-[#F7F7FA] border border-[#E2E0EC] text-right">
                            <span className="text-[10px] font-bold uppercase text-[#A3A0B8] block">
                              Stage Allocation
                            </span>
                            <span
                              className="text-base font-black text-[#261A66]"
                              style={{ fontFeatureSettings: "'tnum' 1" }}
                            >
                              {formatNaira(inspectedStage.trancheAmount)}
                            </span>
                          </div>
                        ) : null}
                        <div className="px-3.5 py-2.5 rounded-xl bg-[#F7F7FA] border border-[#E2E0EC] text-right">
                          <span className="text-[10px] font-bold uppercase text-[#A3A0B8] block">
                            Target / Ball In Court
                          </span>
                          <span className="text-xs font-extrabold text-[#261A66]">
                            {inspectedStage.ballInCourt || inspectedStage.dueDate || "Per Schedule"}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Stage Sign-Off Action Bar inside Detail View */}
                    {stIsReady ? (
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-4 border-t border-[#EFEEF5]">
                        <input
                          type="text"
                          placeholder="Add technical inspection note or punch-list comment..."
                          value={stageNote[inspectedStage.id] || ""}
                          onChange={(e) =>
                            setStageNote((prev) => ({
                              ...prev,
                              [inspectedStage.id]: e.target.value,
                            }))
                          }
                          className="flex-1 h-9.5 px-3 rounded-lg bg-[#F7F7FA] border border-[#E2E0EC] text-xs outline-none focus:border-[#EF5F18] focus:bg-white"
                        />
                        <button
                          type="button"
                          disabled={
                            busyAction === `app-${inspectedStage.id}` ||
                            busyAction === `rej-${inspectedStage.id}`
                          }
                          onClick={async () => {
                            const ok = await runRepAction(
                              {
                                action: "approve_stage",
                                projectId: selectedProject.id,
                                projectTitle: selectedProject.title,
                                stageId: inspectedStage.id,
                                note: stageNote[inspectedStage.id] || "",
                              },
                              `app-${inspectedStage.id}`
                            );
                            if (ok) {
                              setStageNote((prev) => ({ ...prev, [inspectedStage.id]: "" }));
                              showToast(`Stage approved & logged for ${rep.ownerName}.`);
                            }
                          }}
                          className="h-9.5 px-4 rounded-lg bg-[#1F6B3E] hover:bg-[#175530] text-white text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                        >
                          {busyAction === `app-${inspectedStage.id}` ? "Approving..." : "Approve Stage"}
                        </button>
                        <button
                          type="button"
                          disabled={
                            busyAction === `app-${inspectedStage.id}` ||
                            busyAction === `rej-${inspectedStage.id}`
                          }
                          onClick={async () => {
                            const ok = await runRepAction(
                              {
                                action: "reject_stage",
                                projectId: selectedProject.id,
                                projectTitle: selectedProject.title,
                                stageId: inspectedStage.id,
                                note: stageNote[inspectedStage.id] || "Needs revision before sign-off",
                              },
                              `rej-${inspectedStage.id}`
                            );
                            if (ok) {
                              setStageNote((prev) => ({ ...prev, [inspectedStage.id]: "" }));
                              showToast("Revision request sent to builder & logged.");
                            }
                          }}
                          className="h-9.5 px-4 rounded-lg bg-rose-50 border border-rose-200 hover:bg-rose-100 text-rose-700 text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                        >
                          {busyAction === `rej-${inspectedStage.id}`
                            ? "Sending Revision..."
                            : "Request Revision"}
                        </button>
                      </div>
                    ) : stIsApproved ? (
                      <div className="pt-3 border-t border-[#EFEEF5] flex items-center gap-2 text-xs font-semibold text-emerald-700">
                        <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                          <polyline points="20 6 9 17 4 12" />
                        </svg>
                        <span>
                          Stage verified &amp; approved
                          {inspectedStage.verifiedBy ? ` by ${inspectedStage.verifiedBy}` : ""}
                          {inspectedStage.completedDate ? ` · ${inspectedStage.completedDate}` : ""}.
                        </span>
                      </div>
                    ) : stIsRevision ? (
                      <div className="pt-3 border-t border-[#EFEEF5] flex items-center gap-2 text-xs font-semibold text-rose-700">
                        <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
                        <span>
                          Revision requested — awaiting updated proof submission from the builder.
                        </span>
                      </div>
                    ) : (
                      <div className="pt-3 border-t border-[#EFEEF5] flex items-center gap-2 text-xs text-[#5E5A7D]">
                        <span className="w-2 h-2 rounded-full bg-[#261A66] shrink-0" />
                        <span>
                          {stIsInProgress
                            ? "Builder is currently working on this stage. Sign-off unlocks once they submit proof and mark it Ready for Review."
                            : "Upcoming stage — locked until earlier stages are completed and approved."}
                        </span>
                      </div>
                    )}
                  </section>

                  {/* Detail Sub-Tabs (Checklist / Proof Media / Discussion) */}
                  <div className="flex flex-wrap items-center gap-2">
                    {[
                      {
                        id: "checklist" as const,
                        label: `Site Checklist (${stPassedCount}/${stChecklist.length})`,
                      },
                      {
                        id: "proof" as const,
                        label: `Proof & Site Media (${stProofs.length})`,
                      },
                      {
                        id: "comments" as const,
                        label: `Stage Comments (${stComments.length})`,
                      },
                    ].map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setStageDetailTab(t.id)}
                        className={`h-8.5 px-3.5 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                          stageDetailTab === t.id
                            ? "bg-[#EF5F18] text-white border-[#EF5F18] shadow-2xs"
                            : "bg-white text-[#5E5A7D] border-[#E2E0EC] hover:border-[#EF5F18] hover:text-[#261A66]"
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>

                  {/* TAB 1: SITE CHECKLIST */}
                  {stageDetailTab === "checklist" && (
                    <section className="bg-white rounded-2xl border border-[#E2E0EC] p-5 shadow-2xs flex flex-col gap-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-extrabold text-[#261A66]">
                          Inspection Checklist
                        </h3>
                        <span className="text-xs font-bold text-[#5E5A7D]">
                          {stPassedCount} of {stChecklist.length} items completed
                        </span>
                      </div>
                      {stChecklist.length === 0 ? (
                        <p className="text-xs text-[#7C7894] py-4 text-center">
                          No checklist items have been added for this stage yet.
                        </p>
                      ) : (
                        <div className="divide-y divide-[#EFEEF5]">
                          {stChecklist.map((item: any, cIdx: number) => {
                            const passed = Boolean(item.isPassed || item.isCompleted);
                            return (
                              <div
                                key={item.id || cIdx}
                                className="py-3 flex items-start justify-between gap-3"
                              >
                                <div className="flex items-start gap-2.5 min-w-0">
                                  <span
                                    className={`w-5 h-5 rounded-md flex items-center justify-center text-[11px] font-bold shrink-0 mt-0.5 ${
                                      passed
                                        ? "bg-emerald-600 text-white"
                                        : item.ownerFlagged
                                        ? "bg-rose-100 text-rose-700 border border-rose-300"
                                        : "bg-[#F7F7FA] border border-[#CBC8DA] text-transparent"
                                    }`}
                                  >
                                    {passed ? "✓" : item.ownerFlagged ? "!" : "✓"}
                                  </span>
                                  <div className="min-w-0">
                                    <p
                                      className={`text-xs font-bold ${
                                        passed ? "text-[#261A66]" : "text-[#5E5A7D]"
                                      }`}
                                    >
                                      {item.label}
                                    </p>
                                    {item.requiredProof && (
                                      <p className="text-[11px] text-[#7C7894] mt-0.5">
                                        Required proof: {item.requiredProof}
                                      </p>
                                    )}
                                    {item.notes && (
                                      <p className="text-[11px] text-[#B33C08] mt-1 font-medium">
                                        Note: {item.notes}
                                      </p>
                                    )}
                                  </div>
                                </div>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${
                                    passed
                                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                      : item.ownerFlagged
                                      ? "bg-rose-50 text-rose-700 border-rose-200"
                                      : "bg-[#F7F7FA] text-[#7C7894] border-[#E2E0EC]"
                                  }`}
                                >
                                  {passed ? "Completed" : item.ownerFlagged ? "Flagged" : "Pending"}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </section>
                  )}

                  {/* TAB 2: PROOF & SITE MEDIA */}
                  {stageDetailTab === "proof" && (
                    <section className="bg-white rounded-2xl border border-[#E2E0EC] p-5 shadow-2xs flex flex-col gap-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-extrabold text-[#261A66]">
                          Submitted Site Proof &amp; Lab Reports
                        </h3>
                        <span className="text-xs font-bold text-[#7C7894]">
                          {stProofs.length} file{stProofs.length === 1 ? "" : "s"}
                        </span>
                      </div>
                      {stProofs.length === 0 ? (
                        <p className="text-xs text-[#7C7894] py-6 text-center">
                          No geo-tagged photos, videos, or lab reports have been uploaded for this stage yet.
                        </p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                          {stProofs.map((m: any, mIdx: number) => {
                            const mediaUrl = m.url || m.thumbnailUrl || "";
                            const isPdf =
                              m.type === "lab_report" ||
                              String(mediaUrl).toLowerCase().endsWith(".pdf");
                            return (
                              <button
                                key={m.id || mIdx}
                                type="button"
                                onClick={() => setPreviewProofItem(m)}
                                className="group text-left rounded-xl border border-[#E2E0EC] hover:border-[#EF5F18] bg-[#F7F7FA] overflow-hidden flex flex-col cursor-pointer transition-all"
                              >
                                <div className="h-36 w-full bg-[#EFEEF5] overflow-hidden flex items-center justify-center relative">
                                  {mediaUrl && !isPdf ? (
                                    <img
                                      src={mediaUrl}
                                      alt={m.title || "Site Proof"}
                                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                    />
                                  ) : (
                                    <div className="flex flex-col items-center gap-1 text-[#5E5A7D]">
                                      <svg className="w-8 h-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                                        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                                        <polyline points="14 2 14 8 20 8" />
                                      </svg>
                                      <span className="text-[10px] font-bold uppercase">
                                        {m.type === "lab_report" ? "Lab Report PDF" : "Site Proof"}
                                      </span>
                                    </div>
                                  )}
                                  <span className="absolute top-2 right-2 px-2 py-0.5 rounded-md bg-[#261A66]/85 text-white text-[9.5px] font-bold uppercase">
                                    {m.type === "lab_report" ? "Report" : m.type || "Photo"}
                                  </span>
                                </div>
                                <div className="p-3 flex flex-col gap-1">
                                  <p className="text-xs font-extrabold text-[#261A66] group-hover:text-[#D84C0B] truncate">
                                    {m.title || "Site Proof Media"}
                                  </p>
                                  {m.caption && (
                                    <p className="text-[11px] text-[#5E5A7D] line-clamp-2">
                                      {m.caption}
                                    </p>
                                  )}
                                  <div className="flex items-center justify-between gap-2 text-[10px] text-[#7C7894] pt-1">
                                    <span className="truncate">
                                      {m.gpsCoords || m.gpsLabel || m.uploadedBy || "Site Team"}
                                    </span>
                                    <span className="shrink-0">
                                      {m.uploadedAt || m.capturedAt || m.timestamp || ""}
                                    </span>
                                  </div>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </section>
                  )}

                  {/* TAB 3: STAGE DISCUSSION & COMMENTS */}
                  {stageDetailTab === "comments" && (
                    <section className="bg-white rounded-2xl border border-[#E2E0EC] p-5 shadow-2xs flex flex-col gap-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-extrabold text-[#261A66]">
                          Inspection Notes &amp; Stage Comments
                        </h3>
                        <span className="text-[11px] font-semibold text-[#7C7894]">
                          Synced live with {selectedProject.companyName || "Contractor"}
                        </span>
                      </div>
                      {stComments.length === 0 ? (
                        <p className="text-xs text-[#7C7894] py-4 text-center">
                          No comments or revision notes logged on this stage yet. Start a discussion with the contractor below.
                        </p>
                      ) : (
                        <div className="flex flex-col gap-2.5">
                          {stComments.map((c: any, cmIdx: number) => (
                            <div
                              key={c.id || cmIdx}
                              className={`p-3.5 rounded-xl border ${
                                c.isClient || c.isCompany === false
                                  ? "bg-[#FFF4EE] border-[#FDCAA9]"
                                  : "bg-[#F7F7FA] border-[#EFEEF5]"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                  <span className="text-xs font-extrabold text-[#261A66]">
                                    {c.authorName || "Participant"}
                                  </span>
                                  {c.authorRole && (
                                    <span className="px-2 py-0.5 rounded-full bg-white border border-[#E2E0EC] text-[10px] font-bold text-[#5E5A7D]">
                                      {c.authorRole}
                                    </span>
                                  )}
                                </div>
                                <span className="text-[10px] text-[#7C7894]">
                                  {c.timestamp || ""}
                                </span>
                              </div>
                              <p className="text-xs text-[#261A66] mt-1.5 leading-relaxed">
                                {c.text}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Live Comment Input Box (Chat with Contractor on this Stage) */}
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          const draft = (stageCommentInput[inspectedStage.id] || "").trim();
                          if (!draft) return;
                          const ok = await runRepAction(
                            {
                              action: "add_stage_comment",
                              projectId: selectedProject.id,
                              projectTitle: selectedProject.title,
                              stageId: inspectedStage.id,
                              text: draft,
                            },
                            `cm-${inspectedStage.id}`
                          );
                          if (ok) {
                            setStageCommentInput((prev) => ({
                              ...prev,
                              [inspectedStage.id]: "",
                            }));
                            showToast("Comment posted to stage thread.");
                          }
                        }}
                        className="pt-3 border-t border-[#EFEEF5] flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
                      >
                        <input
                          type="text"
                          value={stageCommentInput[inspectedStage.id] || ""}
                          onChange={(e) =>
                            setStageCommentInput((prev) => ({
                              ...prev,
                              [inspectedStage.id]: e.target.value,
                            }))
                          }
                          placeholder={`Message ${selectedProject.companyName || "contractor"} about ${inspectedStage.title}...`}
                          className="flex-1 h-10 px-3.5 rounded-xl bg-[#F7F7FA] border border-[#E2E0EC] text-xs text-[#261A66] outline-none focus:border-[#EF5F18] focus:bg-white transition-colors"
                        />
                        <button
                          type="submit"
                          disabled={
                            busyAction === `cm-${inspectedStage.id}` ||
                            !(stageCommentInput[inspectedStage.id] || "").trim()
                          }
                          className="h-10 px-4 rounded-xl bg-[#EF5F18] hover:bg-[#D84C0B] text-white text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-colors shrink-0"
                        >
                          {busyAction === `cm-${inspectedStage.id}` ? "Posting..." : "Post Comment"}
                        </button>
                      </form>
                    </section>
                  )}

                  {/* Bottom Prev / Next Stage Navigation */}
                  <div className="flex items-center justify-between gap-2 pt-1">
                    {prevStage ? (
                      <button
                        type="button"
                        onClick={() => {
                          setInspectedStageId(String(prevStage.id));
                          setStageDetailTab("checklist");
                        }}
                        className="h-9 px-3.5 rounded-lg bg-white border border-[#E2E0EC] hover:border-[#EF5F18] text-xs font-bold text-[#261A66] cursor-pointer transition-colors"
                      >
                        ← Stage {prevStage.stageNumber || inspectedStageIndex}: {prevStage.title}
                      </button>
                    ) : (
                      <span />
                    )}
                    {nextStage && isStageReached(nextStage.status) ? (
                      <button
                        type="button"
                        onClick={() => {
                          setInspectedStageId(String(nextStage.id));
                          setStageDetailTab("checklist");
                        }}
                        className="h-9 px-3.5 rounded-lg bg-white border border-[#E2E0EC] hover:border-[#EF5F18] text-xs font-bold text-[#261A66] cursor-pointer transition-colors"
                      >
                        Stage {nextStage.stageNumber || inspectedStageIndex + 2}: {nextStage.title} →
                      </button>
                    ) : nextStage ? (
                      <span className="h-9 px-3.5 rounded-lg bg-[#F7F7FA] border border-[#EFEEF5] text-xs font-semibold text-[#A3A0B8] inline-flex items-center">
                        Stage {nextStage.stageNumber || inspectedStageIndex + 2}: Locked (Not Reached Yet)
                      </span>
                    ) : null}
                  </div>
                </div>
              );
            }

            return (
              <div className="flex flex-col gap-4">
                {/* Headline Summary Card (Matching Owner ProjectStagesPage) */}
                <section className="bg-white rounded-2xl border border-[#E2E0EC] p-5 sm:p-6 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h2 className="text-lg sm:text-xl font-black text-[#261A66] tracking-tight">
                      Building Stages &amp; Sign-Off — {selectedProject.title}
                    </h2>
                    <p className="text-xs text-[#7C7894] mt-0.5 max-w-xl leading-relaxed">
                      Work is divided into {orderedStages.length} sequential stages. You can only approve or request revisions on stages marked <strong>Ready for Review</strong> by the builder.
                    </p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <div className="px-3.5 py-2.5 rounded-xl bg-[#F7F7FA] border border-[#E2E0EC] text-right">
                      <span className="text-[10px] font-bold text-[#A3A0B8] uppercase block">
                        Stages Finished
                      </span>
                      <span
                        className="text-base font-black text-[#1F6B3E]"
                        style={{ fontFeatureSettings: "'tnum' 1" }}
                      >
                        {approvedCnt} of {orderedStages.length}
                      </span>
                    </div>
                    <div className="px-3.5 py-2.5 rounded-xl bg-[#FFF4EE] border border-[#FDCAA9] text-right">
                      <span className="text-[10px] font-bold text-[#B33C08] uppercase block">
                        Completed
                      </span>
                      <span
                        className="text-base font-black text-[#D84C0B]"
                        style={{ fontFeatureSettings: "'tnum' 1" }}
                      >
                        {selectedProject.progressPercent}%
                      </span>
                    </div>
                  </div>
                </section>

                {/* Filter Bar */}
                <div className="flex flex-wrap items-center gap-2">
                  {[
                    { id: "all" as const, label: `All Stages (${orderedStages.length})` },
                    { id: "review" as const, label: `Ready for Review (${readyCnt})` },
                    { id: "approved" as const, label: `Approved (${approvedCnt})` },
                    { id: "upcoming" as const, label: `In Progress & Upcoming (${upcomingCnt})` },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setStageFilter(tab.id)}
                      className={`h-8.5 px-3.5 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                        stageFilter === tab.id
                          ? "bg-[#261A66] text-white border-[#261A66] shadow-2xs"
                          : "bg-white text-[#5E5A7D] border-[#E2E0EC] hover:border-[#EF5F18] hover:text-[#261A66]"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {/* Sequential Stage Cards */}
                {visibleStages.length === 0 ? (
                  <div className="rounded-2xl bg-white border border-[#E2E0EC] p-8 text-center text-xs text-[#7C7894]">
                    {stageFilter === "review"
                      ? `No stages are currently marked Ready for Review on ${selectedProject.title}. Once the builder submits proof for the active stage, it will unlock here for your sign-off.`
                      : `No stages match this filter for ${selectedProject.title}.`}
                  </div>
                ) : (
                  visibleStages.map((stg: any, idx: number) => {
                    const statusNorm = String(stg.status || "Scheduled").trim().toLowerCase();
                    const isReadyForReview = statusNorm === "ready for review";
                    const isApproved = statusNorm === "approved";
                    const isInProgress = statusNorm === "in progress";
                    const isChangesRequested =
                      statusNorm.includes("change") || statusNorm.includes("revision");
                    const isScheduled = !isReadyForReview && !isApproved && !isInProgress && !isChangesRequested;

                    const checklist = Array.isArray(stg.checklist) ? stg.checklist : [];
                    const passedCount = checklist.filter((c: any) => c.isPassed).length;

                    return (
                      <div
                        key={stg.id || idx}
                        className={`rounded-2xl bg-white border p-5 shadow-2xs flex flex-col gap-3.5 transition-all ${
                          isReadyForReview
                            ? "border-[#EF5F18] ring-1 ring-[#EF5F18]/20"
                            : isScheduled
                            ? "border-[#EFEEF5] opacity-80"
                            : "border-[#E2E0EC]"
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="flex items-start gap-3 min-w-0">
                            <span
                              className={`w-8 h-8 rounded-xl flex items-center justify-center text-xs font-extrabold shrink-0 mt-0.5 ${
                                isApproved
                                  ? "bg-emerald-100 text-emerald-800"
                                  : isReadyForReview
                                  ? "bg-[#EF5F18] text-white"
                                  : isInProgress
                                  ? "bg-indigo-100 text-[#261A66]"
                                  : "bg-[#EFEEF5] text-[#7C7894]"
                              }`}
                            >
                              {isApproved ? "✓" : stg.stageNumber || idx + 1}
                            </span>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2 text-[10.5px] font-mono text-[#7C7894]">
                                <span className="font-bold uppercase">
                                  Stage {stg.stageNumber || idx + 1}
                                </span>
                                {stg.weightPercent ? <span>· {stg.weightPercent}% Weight</span> : null}
                                {stg.trancheAmount ? (
                                  <span
                                    className="font-bold text-[#261A66]"
                                    style={{ fontFeatureSettings: "'tnum' 1" }}
                                  >
                                    · {formatNaira(stg.trancheAmount)}
                                  </span>
                                ) : null}
                              </div>
                              {!isScheduled ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setInspectedStageId(String(stg.id));
                                    setStageDetailTab("checklist");
                                  }}
                                  className="text-left group mt-0.5 flex items-center gap-2 cursor-pointer"
                                >
                                  <h3 className="text-sm sm:text-base font-extrabold text-[#261A66] group-hover:text-[#D84C0B] group-hover:underline transition-colors">
                                    {stg.title}
                                  </h3>
                                  <span className="text-[11px] font-bold text-[#EF5F18] shrink-0">
                                    View Details →
                                  </span>
                                </button>
                              ) : (
                                <h3 className="text-sm sm:text-base font-extrabold text-[#7C7894] mt-0.5">
                                  {stg.title}
                                </h3>
                              )}
                              {stg.description && (
                                <p className="text-xs text-[#5E5A7D] mt-0.5 leading-relaxed">
                                  {stg.description}
                                </p>
                              )}
                            </div>
                          </div>

                          <span
                            className={`px-2.5 py-1 rounded-full text-[11px] font-bold border shrink-0 ${getStageStatusBadge(
                              stg.status
                            )}`}
                          >
                            {stg.status || "Scheduled"}
                          </span>
                        </div>

                        {/* Checklist Preview (when present) */}
                        {checklist.length > 0 && (
                          <div className="p-3 rounded-xl bg-[#F7F7FA] border border-[#EFEEF5] flex flex-col gap-1.5">
                            <div className="flex items-center justify-between text-[10px] font-mono font-bold uppercase text-[#7C7894]">
                              <span>Inspection Checklist</span>
                              <span>
                                {passedCount}/{checklist.length} Checked
                              </span>
                            </div>
                            {checklist.map((item: any) => (
                              <div key={item.id} className="flex items-center gap-2 text-xs">
                                <span
                                  className={`w-4 h-4 rounded flex items-center justify-center text-[10px] font-bold shrink-0 ${
                                    item.isPassed
                                      ? "bg-emerald-600 text-white"
                                      : "bg-white border border-[#CBC8DA] text-transparent"
                                  }`}
                                >
                                  ✓
                                </span>
                                <span
                                  className={
                                    item.isPassed ? "text-[#261A66] font-medium" : "text-[#7C7894]"
                                  }
                                >
                                  {item.label}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Submitted Proof Media */}
                        {Array.isArray(stg.proofMedia) && stg.proofMedia.length > 0 && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                            {stg.proofMedia.map((m: any) => (
                              <a
                                key={m.id}
                                href={m.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="group rounded-xl border border-[#E2E0EC] hover:border-[#EF5F18] bg-[#F7F7FA] overflow-hidden flex items-center gap-2.5 p-2 transition-all"
                              >
                                {m.url && (
                                  <img
                                    src={m.url}
                                    alt={m.title || "Proof"}
                                    className="w-12 h-12 rounded-lg object-cover shrink-0 bg-[#EFEEF5]"
                                  />
                                )}
                                <div className="min-w-0 flex-1">
                                  <p className="text-xs font-bold text-[#261A66] truncate group-hover:text-[#D84C0B]">
                                    {m.title || "Site Proof Media"}
                                  </p>
                                  <p className="text-[10px] font-mono text-[#7C7894] truncate">
                                    {m.capturedAt || m.timestamp || "Open Proof ↗"}
                                  </p>
                                </div>
                              </a>
                            ))}
                          </div>
                        )}

                        {/* Recent Comments */}
                        {Array.isArray(stg.comments) && stg.comments.length > 0 && (
                          <div className="p-3 rounded-xl bg-[#F7F7FA] border border-[#EFEEF5] flex flex-col gap-1.5">
                            {stg.comments.slice(-2).map((c: any) => (
                              <div key={c.id} className="text-xs">
                                <span className="font-bold text-[#261A66]">{c.authorName}: </span>
                                <span className="text-[#5E5A7D]">{c.text}</span>
                                <span className="text-[10px] text-[#7C7894] ml-2 font-mono">
                                  {c.timestamp}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* STRICT STATUS-GATED FOOTER */}
                        {isReadyForReview ? (
                          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-3 border-t border-[#EFEEF5]">
                            <input
                              type="text"
                              placeholder="Add technical inspection note or punch-list comment..."
                              value={stageNote[stg.id] || ""}
                              onChange={(e) =>
                                setStageNote((prev) => ({ ...prev, [stg.id]: e.target.value }))
                              }
                              className="flex-1 h-9.5 px-3 rounded-lg bg-[#F7F7FA] border border-[#E2E0EC] text-xs outline-none focus:border-[#EF5F18] focus:bg-white"
                            />
                            <button
                              type="button"
                              disabled={
                                busyAction === `app-${stg.id}` ||
                                busyAction === `rej-${stg.id}`
                              }
                              onClick={async () => {
                                const ok = await runRepAction(
                                  {
                                    action: "approve_stage",
                                    projectId: selectedProject.id,
                                    projectTitle: selectedProject.title,
                                    stageId: stg.id,
                                    note: stageNote[stg.id] || "",
                                  },
                                  `app-${stg.id}`
                                );
                                if (ok) {
                                  setStageNote((prev) => ({ ...prev, [stg.id]: "" }));
                                  showToast(`Stage approved & logged for ${rep.ownerName}.`);
                                }
                              }}
                              className="h-9.5 px-4 rounded-lg bg-[#1F6B3E] hover:bg-[#175530] text-white text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                            >
                              {busyAction === `app-${stg.id}` ? "Approving..." : "Approve Stage"}
                            </button>
                            <button
                              type="button"
                              disabled={
                                busyAction === `app-${stg.id}` ||
                                busyAction === `rej-${stg.id}`
                              }
                              onClick={async () => {
                                const ok = await runRepAction(
                                  {
                                    action: "reject_stage",
                                    projectId: selectedProject.id,
                                    projectTitle: selectedProject.title,
                                    stageId: stg.id,
                                    note: stageNote[stg.id] || "Needs revision before sign-off",
                                  },
                                  `rej-${stg.id}`
                                );
                                if (ok) {
                                  setStageNote((prev) => ({ ...prev, [stg.id]: "" }));
                                  showToast("Revision request sent to builder & logged.");
                                }
                              }}
                              className="h-9.5 px-4 rounded-lg bg-rose-50 border border-rose-200 hover:bg-rose-100 text-rose-700 text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                            >
                              {busyAction === `rej-${stg.id}` ? "Sending Revision..." : "Request Revision"}
                            </button>
                          </div>
                        ) : isApproved ? (
                          <div className="pt-2.5 border-t border-[#EFEEF5] flex items-center gap-2 text-xs font-semibold text-emerald-700">
                            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                              <polyline points="20 6 9 17 4 12" />
                            </svg>
                            <span>
                              Stage verified &amp; approved{stg.verifiedBy ? ` by ${stg.verifiedBy}` : ""}.
                            </span>
                          </div>
                        ) : isInProgress ? (
                          <div className="pt-2.5 border-t border-[#EFEEF5] flex items-center gap-2 text-xs text-[#5E5A7D]">
                            <span className="w-2 h-2 rounded-full bg-[#261A66] shrink-0" />
                            <span>
                              Builder is currently working on this stage. Sign-off unlocks once they submit proof and mark it <strong>Ready for Review</strong>.
                            </span>
                          </div>
                        ) : isChangesRequested ? (
                          <div className="pt-2.5 border-t border-[#EFEEF5] flex items-center gap-2 text-xs font-semibold text-rose-700">
                            <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
                            <span>
                              Revision requested — awaiting updated proof submission from the builder.
                            </span>
                          </div>
                        ) : (
                          <div className="pt-2.5 border-t border-[#EFEEF5] flex items-center gap-2 text-xs text-[#7C7894]">
                            <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                              <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                            </svg>
                            <span>
                              Not reached yet — unlocks automatically after earlier stages are approved and submitted by the builder.
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            );
          })())}

        {/* ── MODULE 3: PAYMENTS & ESCROW (Full Owner Dashboard Parity) ── */}
        {activeModule === "payments" &&
          (!isModuleEnabled("payments") ? (
            renderLockedGate("payments")
          ) : (
            <div className="flex flex-col gap-5">
              {/* 5 Summary Cards Matching Owner Transactions Page */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
                {/* 1. Total Agreed Budget */}
                <div className="bg-white p-4.5 rounded-2xl border border-[#E2E0EC] shadow-2xs hover:border-[#FBA674] transition-all flex flex-col justify-between">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#A3A0B8]">
                      Total Agreed Budget
                    </span>
                    <VantagedTooltip content="The full agreed contract budget across all assigned builds you oversee for this Owner.">
                      <button
                        type="button"
                        aria-label="More information"
                        className="w-4 h-4 rounded-full bg-[#EFEEF5] hover:bg-[#E2E0EC] text-[#7C7894] hover:text-[#261A66] text-[10px] font-bold flex items-center justify-center cursor-help shrink-0"
                      >
                        ?
                      </button>
                    </VantagedTooltip>
                  </div>
                  <div
                    className="text-xl font-black text-[#261A66] mt-2 tracking-tight"
                    style={{ fontFeatureSettings: "'tnum' 1" }}
                  >
                    {formatNaira(totalAgreedBudgetNaira)}
                  </div>
                </div>

                {/* 2. Money Paid Out */}
                <div className="bg-white p-4.5 rounded-2xl border border-[#E2E0EC] shadow-2xs hover:border-[#A3D9B1] transition-all flex flex-col justify-between">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#A3A0B8]">
                      Money Paid Out
                    </span>
                    <VantagedTooltip content="Total funds already disbursed to builders for verified stages on assigned sites.">
                      <button
                        type="button"
                        aria-label="More information"
                        className="w-4 h-4 rounded-full bg-[#EFEEF5] hover:bg-[#E2E0EC] text-[#7C7894] hover:text-[#261A66] text-[10px] font-bold flex items-center justify-center cursor-help shrink-0"
                      >
                        ?
                      </button>
                    </VantagedTooltip>
                  </div>
                  <div
                    className="text-xl font-black text-[#261A66] mt-2 tracking-tight"
                    style={{ fontFeatureSettings: "'tnum' 1" }}
                  >
                    {formatNaira(totalDisbursedNaira)}
                  </div>
                </div>

                {/* 3. Money Deposited on Vantaged */}
                <div className="bg-white p-4.5 rounded-2xl border border-[#E2E0EC] shadow-2xs hover:border-[#FBA674] transition-all flex flex-col justify-between">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#A3A0B8]">
                      Deposited on Vantaged
                    </span>
                    <VantagedTooltip content="Milestone funds currently locked in Vantaged escrow awaiting verified stage approval.">
                      <button
                        type="button"
                        aria-label="More information"
                        className="w-4 h-4 rounded-full bg-[#EFEEF5] hover:bg-[#E2E0EC] text-[#7C7894] hover:text-[#261A66] text-[10px] font-bold flex items-center justify-center cursor-help shrink-0"
                      >
                        ?
                      </button>
                    </VantagedTooltip>
                  </div>
                  <div
                    className="text-xl font-black text-[#D84C0B] mt-2 tracking-tight"
                    style={{ fontFeatureSettings: "'tnum' 1" }}
                  >
                    {formatNaira(totalEscrowLockedNaira)}
                  </div>
                  {data?.walletSummary && (
                    <div className="text-[10.5px] font-semibold text-[#7C7894] mt-1">
                      Main: {formatNaira(data.walletSummary.mainBalanceNaira)} · Projects:{" "}
                      {formatNaira(data.walletSummary.fundedProjectsTotalNaira)}
                    </div>
                  )}
                </div>

                {/* 4. Final Security Hold (5%) */}
                <div className="bg-white p-4.5 rounded-2xl border border-[#E2E0EC] shadow-2xs hover:border-[#ADA5DE] transition-all flex flex-col justify-between">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#A3A0B8]">
                      Final Security Hold (5%)
                    </span>
                    <VantagedTooltip content="5% of every stage payment held back until final handover snagging passes.">
                      <button
                        type="button"
                        aria-label="More information"
                        className="w-4 h-4 rounded-full bg-[#EFEEF5] hover:bg-[#E2E0EC] text-[#7C7894] hover:text-[#261A66] text-[10px] font-bold flex items-center justify-center cursor-help shrink-0"
                      >
                        ?
                      </button>
                    </VantagedTooltip>
                  </div>
                  <div
                    className="text-xl font-black text-[#261A66] mt-2 tracking-tight"
                    style={{ fontFeatureSettings: "'tnum' 1" }}
                  >
                    {formatNaira(totalRetainageNaira)}
                  </div>
                </div>

                {/* 5. Waiting on Builder / Approval Cap */}
                <div className="bg-[#FFF4EE] p-4.5 rounded-2xl border border-[#FDCAA9] shadow-2xs flex flex-col justify-between">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#B33C08]">
                      Waiting on Builder
                    </span>
                    <VantagedTooltip content={`Disbursed tranches awaiting 3-day builder bank confirmation. Your Rep escrow approval cap: ${perms.maxEscrowLimit ? `₦${perms.maxEscrowLimit}M` : "View Only"}.`}>
                      <button
                        type="button"
                        aria-label="More information"
                        className="w-4 h-4 rounded-full bg-[#FDCAA9]/70 text-[#8F320D] text-[10px] font-bold flex items-center justify-center cursor-help shrink-0"
                      >
                        ?
                      </button>
                    </VantagedTooltip>
                  </div>
                  <div
                    className="text-xl font-black text-[#722306] mt-2 tracking-tight"
                    style={{ fontFeatureSettings: "'tnum' 1" }}
                  >
                    {formatNaira(totalWaitingOnBuilderNaira)}
                  </div>
                  <span className="text-[10px] font-bold text-[#B33C08] mt-1">
                    Rep Cap: {perms.maxEscrowLimit ? `₦${perms.maxEscrowLimit}M` : "View Only"}
                  </span>
                </div>
              </div>

              {/* Analytics Row: Month-by-Month Spend & Forecast (2 cols) + Where Money Is Going (1 col) */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                <div className="lg:col-span-2 bg-white rounded-2xl border border-[#E2E0EC] p-5 sm:p-6 shadow-2xs flex flex-col gap-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h3 className="text-base font-extrabold text-[#261A66]">
                        Money Spent Month-by-Month &amp; What&apos;s Coming Next
                      </h3>
                      <p className="text-xs text-[#7C7894] mt-0.5">
                        Actual monthly disbursements and estimated upcoming stage tranches across assigned sites
                      </p>
                    </div>
                    <div className="flex items-center gap-3 text-xs shrink-0">
                      <div className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full bg-[#EF5F18]" />
                        <span className="text-[#5E5A7D] font-semibold">Money Paid</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full bg-[#7768B4]" />
                        <span className="text-[#5E5A7D] font-semibold">Coming Up (Est.)</span>
                      </div>
                    </div>
                  </div>

                  <div className="h-52 w-full pt-4 flex flex-col justify-end">
                    <div className="grid grid-cols-9 h-full items-end gap-2 sm:gap-4 px-2 border-b border-[#E2E0EC] pb-2">
                      {monthlyFinanceBars.map((bar) => {
                        const pct =
                          bar.amount > 0
                            ? Math.max(10, Math.round((bar.amount / maxMonthlyBar) * 84))
                            : 0;
                        return (
                          <div
                            key={bar.key}
                            className="flex flex-col items-center gap-1.5 h-full justify-end group relative"
                          >
                            {bar.isCurrent && (
                              <div className="absolute -top-3 px-1.5 py-0.5 rounded bg-[#EF5F18] text-white text-[9px] font-extrabold whitespace-nowrap">
                                This Month
                              </div>
                            )}
                            <VantagedTooltip
                              wrapperClassName="w-full h-full flex flex-col items-center justify-end gap-1.5"
                              content={`${bar.label}${bar.isEstimate ? " (Estimated)" : ""}: ${formatNaira(bar.amount)}`}
                            >
                              <span
                                className="text-[10px] font-bold text-[#5E5A7D] opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap"
                                style={{ fontFeatureSettings: "'tnum' 1" }}
                              >
                                {bar.amount > 0 ? formatNaira(bar.amount) : "₦0"}
                              </span>
                              <div
                                style={{ height: pct > 0 ? `${pct}%` : "3px" }}
                                className={`w-full max-w-[28px] rounded-t-md transition-all ${
                                  bar.isEstimate
                                    ? "bg-[#ADA5DE]/60 border-t-2 border-dashed border-[#483699]"
                                    : bar.isCurrent
                                    ? "bg-[#EF5F18] shadow-xs ring-2 ring-[#FDCAA9]"
                                    : bar.amount > 0
                                    ? "bg-[#EF5F18]/80 group-hover:bg-[#EF5F18]"
                                    : "bg-[#E2E0EC]"
                                }`}
                              />
                              <span
                                className={`text-[11px] whitespace-nowrap ${
                                  bar.isCurrent
                                    ? "font-extrabold text-[#261A66]"
                                    : "font-semibold text-[#7C7894]"
                                }`}
                              >
                                {bar.label}
                              </span>
                            </VantagedTooltip>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Right 1 Col: Where Is Your Money Going? */}
                <div className="bg-white rounded-2xl border border-[#E2E0EC] p-5 sm:p-6 shadow-2xs flex flex-col gap-4">
                  <div>
                    <h3 className="text-base font-extrabold text-[#261A66]">
                      Where Is The Money Going?
                    </h3>
                    <p className="text-xs text-[#7C7894] mt-0.5">
                      Budget allocation across assigned sites
                    </p>
                  </div>

                  {projects.length === 0 ? (
                    <p className="text-xs text-[#7C7894] my-auto text-center">
                      No assigned sites to break down yet.
                    </p>
                  ) : (
                    <div className="flex flex-col divide-y divide-[#EFEEF5]">
                      {projects.map((p) => {
                        const sitePaid = (data?.payments || [])
                          .filter(
                            (pay: any) =>
                              pay.metadata?.projectId === p.id &&
                              String(pay.status || "").toUpperCase() !== "LOCKED_IN_ESCROW"
                          )
                          .reduce((s, pay: any) => s + Number(pay.amountNaira || pay.amount || 0), 0);
                        const sharePct =
                          totalAgreedBudgetNaira > 0
                            ? Math.round((Number(p.budgetNaira || 0) / totalAgreedBudgetNaira) * 100)
                            : 0;
                        return (
                          <div key={p.id} className="py-3 flex flex-col gap-1">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-bold text-[#261A66] truncate">{p.title}</span>
                              <span
                                className="font-mono font-extrabold text-[#261A66] shrink-0"
                                style={{ fontFeatureSettings: "'tnum' 1" }}
                              >
                                {formatNaira(p.budgetNaira || 0)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between text-[11px] text-[#7C7894]">
                              <span>Paid: {formatNaira(sitePaid)}</span>
                              <span className="font-mono font-bold text-[#D84C0B]">
                                {sharePct}% of portfolio
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Full Payment History & Receipts Table (Owner Transactions Parity) */}
              <div className="bg-white rounded-2xl border border-[#E2E0EC] shadow-2xs overflow-hidden flex flex-col">
                <div className="p-5 sm:p-6 border-b border-[#E2E0EC] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-extrabold text-[#261A66]">
                      Payment History &amp; Receipts
                    </h3>
                    <p className="text-xs text-[#7C7894] mt-0.5">
                      Verified record of escrow deposits, builder payouts, and platform escrow take-rate splits.
                    </p>
                  </div>
                  <span className="text-xs font-bold px-3 py-1.5 rounded-md bg-[#EFEEF5] text-[#261A66] self-start sm:self-auto">
                    {filteredPayments.length} of {data.payments.length} Payments
                  </span>
                </div>

                {/* Search & Filters */}
                <div className="p-4 sm:px-6 border-b border-[#E2E0EC] bg-[#F7F7FA]/60 flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="relative flex-1 max-w-md">
                    <input
                      type="text"
                      value={paySearch}
                      onChange={(e) => setPaySearch(e.target.value)}
                      placeholder="Search receipt code, building, or stage..."
                      className="w-full h-9 pl-9 pr-3 text-xs bg-white border border-[#E2E0EC] rounded-lg text-[#261A66] placeholder-[#A3A0B8] focus:outline-none focus:border-[#EF5F18]"
                    />
                    <svg
                      className="w-4 h-4 absolute left-3 top-2.5 text-[#A3A0B8]"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    >
                      <circle cx="11" cy="11" r="8" />
                      <line x1="21" y1="21" x2="16.65" y2="16.65" />
                    </svg>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <select
                      value={payProjectFilter}
                      onChange={(e) => setPayProjectFilter(e.target.value)}
                      className="h-9 px-3 rounded-lg bg-white border border-[#E2E0EC] text-[#261A66] font-bold text-xs outline-none cursor-pointer"
                    >
                      <option value="ALL">All Assigned Sites</option>
                      {projects.map((p) => (
                        <option key={p.id} value={p.title}>
                          {p.title}
                        </option>
                      ))}
                    </select>

                    <select
                      value={payStatusFilter}
                      onChange={(e) => setPayStatusFilter(e.target.value)}
                      className="h-9 px-3 rounded-lg bg-white border border-[#E2E0EC] text-[#261A66] font-bold text-xs outline-none cursor-pointer"
                    >
                      <option value="ALL">All Statuses</option>
                      <option value="DISBURSED">Received by Builder</option>
                      <option value="LOCKED_IN_ESCROW">Deposited on Vantaged</option>
                      <option value="AWAITING_CONFIRMATION">Waiting on Builder</option>
                    </select>

                    {(paySearch || payProjectFilter !== "ALL" || payStatusFilter !== "ALL") && (
                      <button
                        type="button"
                        onClick={() => {
                          setPaySearch("");
                          setPayProjectFilter("ALL");
                          setPayStatusFilter("ALL");
                        }}
                        className="h-9 px-2.5 rounded-md text-xs font-bold text-[#D84C0B] hover:bg-[#FFF4EE] cursor-pointer"
                      >
                        Clear Filters
                      </button>
                    )}
                  </div>
                </div>

                {/* Ledger Table */}
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[#E2E0EC] bg-[#F7F7FA]/80 text-[11px] font-extrabold uppercase tracking-wider text-[#7C7894]">
                        <th className="py-3 px-5">Building &amp; Milestone</th>
                        <th className="py-3 px-3">Date</th>
                        <th className="py-3 px-3 text-right">Amount</th>
                        <th className="py-3 px-3 text-center">Status</th>
                        <th className="py-3 px-5 text-right">Reference</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFEEF5]">
                      {filteredPayments.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-10 text-center text-xs text-[#7C7894]">
                            No payments match your current filters.
                          </td>
                        </tr>
                      ) : (
                        filteredPayments.map((pay: any) => {
                          const statusStr = String(pay.status || "DISBURSED").toUpperCase();
                          const statusLabel =
                            statusStr === "LOCKED_IN_ESCROW"
                              ? "Deposited on Vantaged"
                              : statusStr === "AWAITING_CONFIRMATION"
                              ? "Waiting on Builder"
                              : "Received by Builder";
                          const dateStr = pay.createdAt
                            ? new Date(pay.createdAt).toLocaleDateString("en-GB", {
                                day: "2-digit",
                                month: "short",
                                year: "numeric",
                              })
                            : "—";
                          return (
                            <tr key={pay.id || pay.reference} className="hover:bg-[#F7F7FA]/60">
                              <td className="py-3.5 px-5">
                                <p className="font-bold text-[#261A66]">
                                  {pay.metadata?.projectTitle || "Assigned Build"}
                                </p>
                                <p className="text-[11px] text-[#7C7894]">
                                  {pay.metadata?.stageTitle || pay.metadata?.paymentType || "Escrow Tranche"}
                                </p>
                              </td>
                              <td className="py-3.5 px-3 text-[#5E5A7D] font-medium whitespace-nowrap">
                                {dateStr}
                              </td>
                              <td
                                className="py-3.5 px-3 text-right font-mono font-extrabold text-[#261A66] whitespace-nowrap"
                                style={{ fontFeatureSettings: "'tnum' 1" }}
                              >
                                <div>{formatNaira(pay.amountNaira || pay.amount || 0)}</div>
                                {pay.metadata?.platformFeePercent ? (
                                  <div className="text-[10px] font-normal text-[#7C7894]">
                                    {pay.metadata.platformFeePercent}% escrow fee
                                  </div>
                                ) : null}
                              </td>
                              <td className="py-3.5 px-3 text-center">
                                <span
                                  className={`inline-flex px-2.5 py-1 rounded-full text-[10px] font-bold border whitespace-nowrap ${
                                    statusStr === "LOCKED_IN_ESCROW"
                                      ? "bg-[#FFF4EE] text-[#B33C08] border-[#FDCAA9]"
                                      : statusStr === "AWAITING_CONFIRMATION"
                                      ? "bg-amber-50 text-[#170F42] border-amber-300"
                                      : "bg-emerald-50 text-emerald-700 border-emerald-200"
                                  }`}
                                >
                                  {statusLabel}
                                </span>
                              </td>
                              <td className="py-3.5 px-5 text-right font-mono text-[11px] text-[#5E5A7D] whitespace-nowrap">
                                {pay.reference || pay.id}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ))}

        {/* ── MODULE 4: CHANGE REQUESTS ── */}
        {activeModule === "changes" &&
          (!isModuleEnabled("changes") ? (
            renderLockedGate("changes")
          ) : !selectedProject ? (
            <div className="rounded-2xl bg-white border border-[#E2E0EC] p-8 text-center text-xs text-[#7C7894]">
              No assigned project available.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!crTitle.trim()) return;
                  const ok = await runRepAction(
                    {
                      action: "submit_change_request",
                      projectId: selectedProject.id,
                      projectTitle: selectedProject.title,
                      title: crTitle.trim(),
                      description: crDesc.trim(),
                      estimatedImpactNaira: Number(crImpact) || 0,
                    },
                    "submit-cr"
                  );
                  if (ok) {
                    setCrTitle("");
                    setCrDesc("");
                    setCrImpact("");
                    showToast("Change request submitted to Owner & Builder.");
                  }
                }}
                className="lg:col-span-5 rounded-2xl bg-white border border-[#E2E0EC] p-5 shadow-[0_6px_20px_rgba(38,26,102,0.04)] flex flex-col gap-3 self-start"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-extrabold text-[#261A66]">Submit Variation Order</h3>
                  {perms.maxChangeLimit ? (
                    <span className="px-2 py-0.5 rounded-full bg-[#FFF4EE] border border-[#FDCAA9] text-[10px] font-mono font-bold text-[#B33C08]">
                      Cap: ₦{perms.maxChangeLimit}M
                    </span>
                  ) : null}
                </div>
                <input
                  type="text"
                  required
                  placeholder="Variation title (e.g. Upgrade perimeter drainage spec)"
                  value={crTitle}
                  onChange={(e) => setCrTitle(e.target.value)}
                  className="h-10 px-3 rounded-lg bg-[#F7F7FA] border border-[#E2E0EC] text-xs outline-none focus:border-[#EF5F18] focus:bg-white"
                />
                <input
                  type="number"
                  min={0}
                  placeholder="Estimated cost impact (₦)"
                  value={crImpact}
                  onChange={(e) => setCrImpact(e.target.value)}
                  className="h-10 px-3 rounded-lg bg-[#F7F7FA] border border-[#E2E0EC] text-xs font-mono outline-none focus:border-[#EF5F18] focus:bg-white"
                />
                <textarea
                  rows={4}
                  placeholder="Technical justification & BOQ impact notes..."
                  value={crDesc}
                  onChange={(e) => setCrDesc(e.target.value)}
                  className="p-3 rounded-lg bg-[#F7F7FA] border border-[#E2E0EC] text-xs outline-none focus:border-[#EF5F18] focus:bg-white"
                />
                <button
                  type="submit"
                  disabled={busyAction === "submit-cr"}
                  className="h-10 px-4 rounded-lg bg-[#B33C08] hover:bg-[#963106] text-white text-xs font-bold cursor-pointer disabled:opacity-50 transition-colors"
                >
                  Submit Change Request
                </button>
              </form>

              <div className="lg:col-span-7 rounded-2xl bg-white border border-[#E2E0EC] p-5 shadow-[0_6px_20px_rgba(38,26,102,0.04)]">
                <h3 className="text-sm font-extrabold text-[#261A66] mb-3">
                  Change Request History ({selectedProject.changeRequests.length})
                </h3>
                {selectedProject.changeRequests.length === 0 ? (
                  <p className="text-xs text-[#7C7894] py-4">
                    No variations submitted for this build yet.
                  </p>
                ) : (
                  <div className="flex flex-col gap-3">
                    {selectedProject.changeRequests.map((cr: any) => (
                      <div
                        key={cr.id}
                        className="p-4 rounded-xl border border-[#EFEEF5] bg-[#F7F7FA]/50 flex flex-col gap-1.5"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <p className="font-bold text-xs sm:text-sm text-[#261A66]">{cr.title}</p>
                          <span
                            className="font-mono font-extrabold text-xs text-[#D84C0B] shrink-0"
                            style={{ fontFeatureSettings: "'tnum' 1" }}
                          >
                            {formatNaira(cr.estimatedImpactNaira ?? cr.costImpact ?? cr.amount ?? 0)}
                          </span>
                        </div>
                        {cr.description && (
                          <p className="text-xs text-[#5E5A7D] leading-relaxed">{cr.description}</p>
                        )}
                        <div className="flex items-center justify-between pt-1 text-[10px] text-[#7C7894]">
                          <span>Submitted by {cr.submittedBy}</span>
                          <span className="px-2 py-0.5 rounded-full bg-white border border-[#E2E0EC] font-bold text-[#261A66]">
                            {cr.status}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}

        {/* ── MODULE 5: BUILDER CHAT ── */}
        {activeModule === "messages" &&
          (!isModuleEnabled("messages") ? (
            renderLockedGate("messages")
          ) : !selectedProject ? (
            <div className="rounded-2xl bg-white border border-[#E2E0EC] p-8 text-center text-xs text-[#7C7894]">
              No assigned project available for builder chat.
            </div>
          ) : (
            <div className="rounded-2xl bg-white border border-[#E2E0EC] shadow-[0_6px_20px_rgba(38,26,102,0.04)] flex flex-col h-[560px] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#EFEEF5] flex items-center justify-between bg-[#F7F7FA]/60">
                <div>
                  <h3 className="text-sm font-extrabold text-[#261A66]">
                    {selectedProject.title}
                  </h3>
                  <p className="text-[11px] text-[#7C7894]">
                    Direct thread with <strong>{selectedProject.companyName}</strong> · Visible to{" "}
                    {rep.ownerName}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[10px] font-bold text-emerald-700">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  Synced Thread
                </span>
              </div>

              <div className="flex-1 overflow-y-auto p-5 flex flex-col gap-3">
                {(!activeConv?.messages || activeConv.messages.length === 0) ? (
                  <p className="text-xs text-[#7C7894] my-auto text-center">
                    Start the site conversation with {selectedProject.companyName}.
                  </p>
                ) : (
                  activeConv.messages.map((m: any) => {
                    const isRepSide = m.sender === "owner";
                    return (
                      <div
                        key={m.id}
                        className={`max-w-[78%] rounded-2xl px-4 py-2.5 text-xs ${
                          isRepSide
                            ? "self-end bg-[#261A66] text-white rounded-br-sm"
                            : "self-start bg-[#F7F7FA] border border-[#E2E0EC] text-[#261A66] rounded-bl-sm"
                        }`}
                      >
                        <p className="text-[10px] font-bold opacity-75 mb-1">
                          {m.senderName || (isRepSide ? rep.name : selectedProject.companyName)}
                        </p>
                        <p className="leading-relaxed">{m.text}</p>
                        <p className="text-[9px] font-mono opacity-65 mt-1 text-right">
                          {m.timestamp}
                        </p>
                      </div>
                    );
                  })
                )}
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!chatText.trim()) return;
                  const ok = await runRepAction(
                    {
                      action: "send_message",
                      projectId: selectedProject.id,
                      projectTitle: selectedProject.title,
                      companyId: selectedProject.companyId,
                      companyName: selectedProject.companyName,
                      text: chatText.trim(),
                    },
                    "send-msg"
                  );
                  if (ok) setChatText("");
                }}
                className="p-3.5 border-t border-[#EFEEF5] bg-white flex items-center gap-2"
              >
                <input
                  type="text"
                  placeholder="Write a message to the builder..."
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                  className="flex-1 h-10 px-3.5 rounded-xl bg-[#F7F7FA] border border-[#E2E0EC] text-xs outline-none focus:border-[#EF5F18] focus:bg-white"
                />
                <button
                  type="submit"
                  disabled={busyAction === "send-msg"}
                  className="h-10 px-5 rounded-xl bg-[#B33C08] hover:bg-[#963106] text-white text-xs font-bold cursor-pointer disabled:opacity-50 transition-colors"
                >
                  Send
                </button>
              </form>
            </div>
          ))}

        {/* ── MODULE 6: SHARE LINKS ── */}
        {activeModule === "share" &&
          (!isModuleEnabled("share") ? (
            renderLockedGate("share")
          ) : !selectedProject ? (
            <div className="rounded-2xl bg-white border border-[#E2E0EC] p-8 text-center text-xs text-[#7C7894]">
              No assigned project available.
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <div className="rounded-2xl bg-white border border-[#E2E0EC] p-5 shadow-[0_6px_20px_rgba(38,26,102,0.04)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-extrabold text-[#261A66]">
                    Generate Read-Only Live Share Link
                  </h3>
                  <p className="text-xs text-[#7C7894] mt-0.5">
                    Create a time-bounded progress link for family members or co-investors on{" "}
                    <strong className="text-[#261A66]">{selectedProject.title}</strong>.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={shareDays}
                    onChange={(e) => setShareDays(Number(e.target.value))}
                    className="h-10 px-3 rounded-lg bg-[#F7F7FA] border border-[#E2E0EC] text-xs font-bold text-[#261A66]"
                  >
                    <option value={1}>24 Hours</option>
                    <option value={7}>7 Days</option>
                    <option value={30}>30 Days</option>
                  </select>
                  <button
                    type="button"
                    disabled={busyAction === "mk-share"}
                    onClick={async () => {
                      const ok = await runRepAction(
                        {
                          action: "create_share_link",
                          projectId: selectedProject.id,
                          projectTitle: selectedProject.title,
                          projectLocation: selectedProject.location,
                          expiresInDays: shareDays,
                        },
                        "mk-share"
                      );
                      if (ok) showToast("Live Share Link created!");
                    }}
                    className="h-10 px-4 rounded-lg bg-[#B33C08] hover:bg-[#963106] text-white text-xs font-bold cursor-pointer disabled:opacity-50 transition-colors"
                  >
                    Generate Link
                  </button>
                </div>
              </div>

              <div className="rounded-2xl bg-white border border-[#E2E0EC] p-5 shadow-[0_6px_20px_rgba(38,26,102,0.04)]">
                <h3 className="text-sm font-extrabold text-[#261A66] mb-3">
                  Active Share Links ({data.shareLinks.length})
                </h3>
                {data.shareLinks.length === 0 ? (
                  <p className="text-xs text-[#7C7894]">No active share links yet.</p>
                ) : (
                  <div className="flex flex-col gap-2.5">
                    {data.shareLinks.map((lnk: any) => (
                      <div
                        key={lnk.id || lnk.token}
                        className="p-3.5 rounded-xl border border-[#EFEEF5] bg-[#F7F7FA]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-[#261A66] truncate">{lnk.projectTitle}</p>
                          <p className="text-[11px] font-mono text-[#7C7894] truncate">
                            {lnk.url} · {lnk.expiryLabel} · {lnk.viewsCount || 0} views
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const full = `${window.location.origin}${lnk.url}`;
                            navigator.clipboard?.writeText(full).catch(() => {});
                            setCopiedLink(lnk.token);
                            setTimeout(() => setCopiedLink(null), 2000);
                          }}
                          className="h-8 px-3.5 rounded-lg bg-white border border-[#E2E0EC] hover:border-[#EF5F18] text-[11px] font-bold text-[#261A66] cursor-pointer shrink-0"
                        >
                          {copiedLink === lnk.token ? "Copied ✓" : "Copy Link"}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}

        {/* ── MODULE 7: INVITE PEOPLE ── */}
        {activeModule === "invite" &&
          (!isModuleEnabled("invite") ? (
            renderLockedGate("invite")
          ) : (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!inviteEmail.trim()) return;
                const ok = await runRepAction(
                  {
                    action: "invite_observer",
                    email: inviteEmail.trim().toLowerCase(),
                    projectTitle: selectedProject?.title || "Assigned Project",
                  },
                  "invite-obs"
                );
                if (ok) {
                  setInviteEmail("");
                  showToast("Observer invitation logged for Owner audit.");
                }
              }}
              className="rounded-2xl bg-white border border-[#E2E0EC] p-6 shadow-[0_6px_20px_rgba(38,26,102,0.04)] max-w-lg flex flex-col gap-3"
            >
              <h3 className="text-sm font-extrabold text-[#261A66]">Invite Project Observer</h3>
              <p className="text-xs text-[#7C7894] leading-relaxed">
                Authorized by <strong>{rep.ownerName}</strong> to invite collaborators or family observers to follow build milestones.
              </p>
              <input
                type="email"
                required
                placeholder="observer@email.com"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                className="h-10 px-3 rounded-lg bg-[#F7F7FA] border border-[#E2E0EC] text-xs outline-none focus:border-[#EF5F18] focus:bg-white"
              />
              <button
                type="submit"
                disabled={busyAction === "invite-obs"}
                className="h-10 px-5 rounded-lg bg-[#B33C08] hover:bg-[#963106] text-white text-xs font-bold cursor-pointer self-start disabled:opacity-50 transition-colors"
              >
                Send Observer Invite
              </button>
            </form>
          ))}
      </main>

      {/* Link / Switch Property Owner Modal */}
      {linkModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#170F42]/55 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !linkBusy && setLinkModalOpen(false)}
        >
          <div
            className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl bg-white border border-[#E2E0EC] p-6 shadow-[0_24px_60px_rgba(38,26,102,0.22)] flex flex-col gap-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#D84C0B]">
                  Switch / Add Property Owner
                </span>
                <h3 className="text-base font-extrabold text-[#261A66] mt-0.5">
                  Link a New Owner Code
                </h3>
                <p className="text-xs text-[#7C7894] mt-1">
                  Enter the Link Code issued by another Property Owner to oversee their projects under your existing Representative account.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLinkModalOpen(false)}
                className="text-xs font-bold text-[#7C7894] hover:text-[#261A66] cursor-pointer"
              >
                ✕
              </button>
            </div>

            {linkError && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
                {linkError}
              </div>
            )}

            {!linkPreview ? (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const cleaned = linkCodeInput.trim().toUpperCase();
                  if (!cleaned) return;
                  setLinkBusy(true);
                  setLinkError(null);
                  try {
                    const res = await fetch(
                      `/api/client-reps/${encodeURIComponent(cleaned)}`,
                      { cache: "no-store", credentials: "same-origin" }
                    );
                    const json = await res.json();
                    if (!res.ok || !json?.success || !json?.data) {
                      setLinkError(json?.error || "Invalid or expired link code.");
                      return;
                    }
                    setLinkPreview(json.data);
                  } catch {
                    setLinkError("Could not reach Vantaged server.");
                  } finally {
                    setLinkBusy(false);
                  }
                }}
                className="flex flex-col gap-3"
              >
                <div>
                  <label className="block text-xs font-bold text-[#261A66] mb-1">
                    Owner Link Code
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="VTG-REP-XXXX-XXXX"
                    value={linkCodeInput}
                    onChange={(e) => setLinkCodeInput(e.target.value.toUpperCase())}
                    className="w-full h-10 px-3 rounded-lg border border-[#E2E0EC] bg-[#F7F7FA] font-mono text-sm font-bold tracking-widest text-[#261A66] focus:border-[#EF5F18] focus:bg-white outline-none uppercase"
                  />
                </div>
                <button
                  type="submit"
                  disabled={linkBusy}
                  className="h-10 rounded-lg bg-[#B33C08] hover:bg-[#963106] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {linkBusy ? "Verifying Code..." : "Verify Link Code →"}
                </button>
              </form>
            ) : (
              <div className="flex flex-col gap-3">
                <div className="p-3.5 rounded-xl bg-[#F7F7FA] border border-[#E2E0EC] text-xs flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[#7C7894]">Property Owner</span>
                    <span className="font-bold text-[#261A66]">{linkPreview.ownerName}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#7C7894]">Discipline</span>
                    <span className="font-bold text-[#261A66]">{linkPreview.discipline}</span>
                  </div>
                  {linkPreview.assignedProjects?.length > 0 && (
                    <div className="flex items-center justify-between">
                      <span className="text-[#7C7894]">Assigned Site</span>
                      <span className="font-bold text-[#261A66] truncate max-w-[190px]">
                        {linkPreview.assignedProjects[0].title}
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={linkBusy}
                    onClick={() => {
                      setLinkPreview(null);
                      setLinkError(null);
                    }}
                    className="h-10 px-4 rounded-lg border border-[#E2E0EC] bg-white hover:bg-[#F7F7FA] text-xs font-bold text-[#261A66] cursor-pointer"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={linkBusy}
                    onClick={async () => {
                      setLinkBusy(true);
                      setLinkError(null);
                      try {
                        const res = await fetch(
                          `/api/client-reps/${encodeURIComponent(linkPreview.linkCode)}`,
                          {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            credentials: "same-origin",
                            body: JSON.stringify({ fullName: rep.name }),
                          }
                        );
                        const json = await res.json();
                        if (!res.ok || !json?.success) {
                          setLinkError(json?.error || "Failed to link new Owner.");
                          return;
                        }
                        activeRepIdRef.current = json.data?.repId || linkPreview.repId;
                        setLinkModalOpen(false);
                        setActiveModule("overview");
                        await syncRepSession({ force: true });
                        showToast(`Linked to ${linkPreview.ownerName}!`);
                      } catch {
                        setLinkError("Network error while linking new Owner.");
                      } finally {
                        setLinkBusy(false);
                      }
                    }}
                    className="flex-1 h-10 rounded-lg bg-[#B33C08] hover:bg-[#963106] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    {linkBusy
                      ? "Linking..."
                      : `Link & Switch to ${linkPreview.ownerName} →`}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Proof Media Lightbox Modal */}
      {previewProofItem && (
        <div
          className="fixed inset-0 z-50 bg-[#170F42]/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPreviewProofItem(null)}
        >
          <div
            className="max-w-2xl w-full bg-white rounded-2xl border border-[#E2E0EC] shadow-2xl overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-[#EFEEF5] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-extrabold text-[#261A66] truncate">
                  {previewProofItem.title || "Site Proof Media"}
                </p>
                <p className="text-[11px] text-[#7C7894] truncate">
                  {previewProofItem.uploadedBy || "Site Team"}
                  {previewProofItem.uploadedAt ? ` · ${previewProofItem.uploadedAt}` : ""}
                  {previewProofItem.gpsCoords ? ` · ${previewProofItem.gpsCoords}` : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewProofItem(null)}
                className="h-8 px-3 rounded-lg bg-[#F7F7FA] border border-[#E2E0EC] hover:border-[#EF5F18] text-xs font-bold text-[#261A66] cursor-pointer shrink-0"
              >
                Close
              </button>
            </div>
            <div className="bg-[#0C0824] max-h-[65vh] overflow-auto flex items-center justify-center p-3">
              {(previewProofItem.url || previewProofItem.thumbnailUrl) &&
              !(
                previewProofItem.type === "lab_report" ||
                String(previewProofItem.url || previewProofItem.thumbnailUrl)
                  .toLowerCase()
                  .endsWith(".pdf")
              ) ? (
                <img
                  src={previewProofItem.url || previewProofItem.thumbnailUrl}
                  alt={previewProofItem.title || "Proof"}
                  className="max-h-[60vh] w-auto rounded-lg object-contain"
                />
              ) : (
                <div className="py-12 px-6 text-center text-white flex flex-col items-center gap-3">
                  <p className="text-sm font-bold">
                    {previewProofItem.title || "Document / Lab Report"}
                  </p>
                  {(previewProofItem.url || previewProofItem.thumbnailUrl) && (
                    <a
                      href={previewProofItem.url || previewProofItem.thumbnailUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-9 px-4 rounded-lg bg-[#EF5F18] hover:bg-[#D84C0B] text-white text-xs font-bold inline-flex items-center"
                    >
                      Open File in New Tab ↗
                    </a>
                  )}
                </div>
              )}
            </div>
            {previewProofItem.caption && (
              <div className="px-5 py-3 bg-[#F7F7FA] border-t border-[#EFEEF5] text-xs text-[#5E5A7D]">
                {previewProofItem.caption}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
