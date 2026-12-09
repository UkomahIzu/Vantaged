"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useDemoMode } from "../hooks/useDemoMode";
import { useOwnerSubscription } from "../hooks/useOwnerSubscription";
import { getActiveProjects } from "../pages/projects dashboard/projectStore";
import {
  CONTRACTOR_SYNC_EVENT,
  SHARED_SYNC_EVENT,
  normalizeCanonicalProjectId,
} from "../../../shared/vantagedSyncBridge";

export interface ActiveProject {
  id: string;
  jobId: string;
  shortName: string;
  title: string;
  location: string;
  specs: string;
  status: "In progress" | "Inspection pending" | "Final sign-off";
  scope: {
    title: string;
    description: string;
  };
  contractor: {
    name: string;
    rating: string;
    milestonesCompleted: number;
    assignedRep: string;
  };
  steps: {
    title: string;
    timeOrDate: string;
    status: "completed" | "active" | "pending";
    timeRemaining?: string;
  }[];
  milestoneFunded: string;
}

export const OWNER_ACTIVE_PROJECTS: ActiveProject[] = [
  {
    id: "proj-lekki",
    jobId: "JOB-4821",
    shortName: "Lekki Villa",
    title: "Lekki Phase 1 Luxury Villa",
    location: "Plot 14, Admiralty Way, Lekki",
    specs: "4-Bedroom Detached + Penthouse",
    status: "In progress",
    scope: {
      title: "First Floor Concrete Slab & Supporting Pillars",
      description:
        "Includes: Heavy-duty steel reinforcement · Ready-mix concrete pour · Concrete strength testing · On-site Representative inspection",
    },
    contractor: {
      name: "Julius B. Consortium",
      rating: "4.8 ★",
      milestonesCompleted: 14,
      assignedRep: "Engr. Chidi O.",
    },
    steps: [
      { title: "Site boundary mapping", timeOrDate: "Mon, 08:30", status: "completed" },
      { title: "Foundation & ground floor", timeOrDate: "Mon, 09:20", status: "completed" },
      { title: "Stage budget approved & funded", timeOrDate: "Today, 09:12", status: "completed" },
      {
        title: "Work in progress",
        timeOrDate: "Started 09:40 · ~1h 10m left",
        status: "active",
      },
      { title: "Ready for sign-off", timeOrDate: "Expected 15:30", status: "pending" },
    ],
    milestoneFunded: "₦18,450,000",
  },
  {
    id: "proj-enclave",
    jobId: "JOB-3914",
    shortName: "The Enclave",
    title: "The Enclave Waterfront Resort",
    location: "Epe Waterfront Corridor, Lagos",
    specs: "Boutique Eco-Resort & Spa Villa",
    status: "In progress",
    scope: {
      title: "Deep Ground Pillars & Foundation Piling",
      description:
        "Includes: 24 reinforced concrete foundation pillars · Strong steel cage placement · Water-resistant concrete mix · Soil strength test review",
    },
    contractor: {
      name: "Crane & Stone Structural",
      rating: "4.9 ★",
      milestonesCompleted: 9,
      assignedRep: "Engr. Folake Ade",
    },
    steps: [
      { title: "Soil strength ground test", timeOrDate: "Oct 02, 10:00", status: "completed" },
      { title: "Foundation layout mapping", timeOrDate: "Oct 05, 08:30", status: "completed" },
      { title: "Stage funds released", timeOrDate: "Oct 08, 14:15", status: "completed" },
      {
        title: "Foundation steel cage setup",
        timeOrDate: "Started 08:15 · ~2h 45m left",
        status: "active",
      },
      { title: "Foundation strength check", timeOrDate: "Expected Thu 12:00", status: "pending" },
    ],
    milestoneFunded: "₦32,800,000",
  },
  {
    id: "proj-guzape",
    jobId: "JOB-5102",
    shortName: "Guzape Hills",
    title: "Guzape Hills Residence",
    location: "Guzape District, Asokoro Extension, Abuja",
    specs: "6-Bedroom Contemporary Mansion",
    status: "In progress",
    scope: {
      title: "Roof Steel Frame & Parapet Concrete Casting",
      description:
        "Includes: Durable galvanized steel roof framing · High-grade waterproof roof cover · Rain gutters and drainage pipes · Representative roof strength test",
    },
    contractor: {
      name: "SolidGround Engineering",
      rating: "4.8 ★",
      milestonesCompleted: 18,
      assignedRep: "Arc. Bello K.",
    },
    steps: [
      { title: "First floor concrete drying", timeOrDate: "Sep 28, 09:00", status: "completed" },
      { title: "Upper floor brick walling", timeOrDate: "Oct 03, 11:30", status: "completed" },
      { title: "Roofing budget funded", timeOrDate: "Oct 07, 16:40", status: "completed" },
      {
        title: "Lifting roof steel beams",
        timeOrDate: "Started 10:00 · ~3h 20m left",
        status: "active",
      },
      { title: "Roof edge finishing sign-off", timeOrDate: "Expected Fri 16:00", status: "pending" },
    ],
    milestoneFunded: "₦26,200,000",
  },
  {
    id: "proj-eko",
    jobId: "JOB-6205",
    shortName: "Eko Sky Tower",
    title: "Eko Atlantic Sky Tower",
    location: "Marina District, Eko Atlantic City",
    specs: "14-Storey Mixed-Use Commercial",
    status: "In progress",
    scope: {
      title: "Level 4 Concrete Walls & High-Strength Floor Cables",
      description:
        "Includes: Continuous concrete wall pouring · Steel floor cables tightening · Concrete quality and moisture monitoring · Laser wall alignment check",
    },
    contractor: {
      name: "Cappa & D'Alberto",
      rating: "4.9 ★",
      milestonesCompleted: 7,
      assignedRep: "Engr. Tunde Coker",
    },
    steps: [
      { title: "Level 3 floor concrete drying", timeOrDate: "Sep 22, 10:00", status: "completed" },
      { title: "Wall lifting equipment setup", timeOrDate: "Sep 28, 08:30", status: "completed" },
      { title: "Floor cable strength test", timeOrDate: "Oct 02, 14:15", status: "completed" },
      {
        title: "Central core concrete pouring",
        timeOrDate: "Started 07:30 · ~4h 15m left",
        status: "active",
      },
      { title: "Level 4 walls inspection sign-off", timeOrDate: "Expected Sat 17:00", status: "pending" },
    ],
    milestoneFunded: "₦65,000,000",
  },
  {
    id: "proj-banana",
    jobId: "JOB-7311",
    shortName: "Banana Horizon",
    title: "Banana Island Horizon Penthouse",
    location: "Zone C, Banana Island, Ikoyi",
    specs: "Ultra-Luxury Triplex Penthouse",
    status: "In progress",
    scope: {
      title: "Italian Marble Flooring & Smart Home Wiring",
      description:
        "Includes: Premium marble floor tiling · Smart home automation cabling · Quiet AC vent insulation · Master bathroom jacuzzi waterproofing",
    },
    contractor: {
      name: "Hitech Construction",
      rating: "4.9 ★",
      milestonesCompleted: 22,
      assignedRep: "Engr. Amina Lawal",
    },
    steps: [
      { title: "Ceiling frame check", timeOrDate: "Sep 18, 11:00", status: "completed" },
      { title: "Smart lighting & cable wiring", timeOrDate: "Sep 25, 14:00", status: "completed" },
      { title: "Marble tiles delivered to site", timeOrDate: "Sep 30, 09:30", status: "completed" },
      {
        title: "Marble floor installation",
        timeOrDate: "Started 09:00 · ~1h 45m left",
        status: "active",
      },
      { title: "Quality punch-list check", timeOrDate: "Expected Mon 14:00", status: "pending" },
    ],
    milestoneFunded: "₦28,500,000",
  },
  {
    id: "proj-vi",
    jobId: "JOB-8140",
    shortName: "VI Plaza",
    title: "Victoria Island Commercial Plaza",
    location: "Adeola Odeku St, Victoria Island",
    specs: "Premium Office & Retail Complex",
    status: "In progress",
    scope: {
      title: "Ground Leveling, Soil Rolling & Water Drainage",
      description:
        "Includes: Site water drainage pumps · Heavy roller ground compaction · Soil compactness strength check · Property boundary survey",
    },
    contractor: {
      name: "Costain West Africa",
      rating: "4.7 ★",
      milestonesCompleted: 3,
      assignedRep: "Engr. Emeka Obi",
    },
    steps: [
      { title: "Site boundary clearing", timeOrDate: "Sep 12, 08:00", status: "completed" },
      { title: "Steel ground support wall installation", timeOrDate: "Sep 20, 11:30", status: "completed" },
      { title: "Water drainage pumps active", timeOrDate: "Sep 28, 10:15", status: "completed" },
      {
        title: "Heavy ground soil rolling",
        timeOrDate: "Started 08:30 · ~2h 00m left",
        status: "active",
      },
      { title: "Soil firmness sign-off", timeOrDate: "Expected Wed 16:30", status: "pending" },
    ],
    milestoneFunded: "₦15,000,000",
  },
];

interface ActiveProjectProgressCardProps {
  projects?: ActiveProject[];
}

export function ActiveProjectProgressCard({
  projects: initialProjects = OWNER_ACTIVE_PROJECTS,
}: ActiveProjectProgressCardProps) {
  const { isDemoMode } = useDemoMode();
  const subscription = useOwnerSubscription();
  const [liveProjects, setLiveProjects] = useState<ActiveProject[]>([]);

  useEffect(() => {
    const sync = () => {
      if (isDemoMode) {
        setLiveProjects(initialProjects.slice(0, Math.max(1, subscription.totalSlots)));
        return;
      }
      const stored = getActiveProjects();
      const mapped: ActiveProject[] = stored.map((p) => {
        const canonicalId = normalizeCanonicalProjectId(p.id);
        let realStages: any[] = [];
        let realTranches: any[] = [];
        if (typeof window !== "undefined") {
          try {
            const rawStages = localStorage.getItem(`vantaged_stages_${canonicalId}`);
            if (rawStages) {
              const parsed = JSON.parse(rawStages);
              if (Array.isArray(parsed)) realStages = parsed;
            }
          } catch {}
          try {
            const rawTranches = localStorage.getItem(`vantaged_tranches_${canonicalId}`);
            if (rawTranches) {
              const parsed = JSON.parse(rawTranches);
              if (Array.isArray(parsed)) realTranches = parsed;
            }
          } catch {}
        }

        const approvedCount = realStages.filter((s) => s.status === "Approved").length;
        const activeStage =
          realStages.find((s) => s.status === "Ready for Review") ||
          realStages.find((s) => s.status === "Fix Requested") ||
          realStages.find((s) => s.status === "In Progress") ||
          realStages.find((s) => s.status !== "Approved") ||
          realStages[realStages.length - 1] ||
          null;

        // Pick up to 5 stages centered around the active stage so the 5-segment track is always meaningful
        let visibleStages = realStages;
        if (realStages.length > 5) {
          const activeIdx = activeStage
            ? Math.max(0, realStages.findIndex((s) => s.id === activeStage.id))
            : 0;
          const start = Math.max(0, Math.min(activeIdx - 2, realStages.length - 5));
          visibleStages = realStages.slice(start, start + 5);
        }

        const steps: ActiveProject["steps"] =
          visibleStages.length > 0
            ? visibleStages.map((s) => {
                const isDone = s.status === "Approved";
                const isActive =
                  s.status === "In Progress" ||
                  s.status === "Ready for Review" ||
                  s.status === "Fix Requested";
                return {
                  title: `Stage ${s.stageNumber}: ${s.title}`,
                  timeOrDate: isDone
                    ? "Approved & verified"
                    : s.status === "Ready for Review"
                    ? "Ready for your review"
                    : s.status === "Fix Requested"
                    ? "Fix requested"
                    : isActive
                    ? `In progress · ${s.weightPercent || 0}%`
                    : `Scheduled · ${s.weightPercent || 0}%`,
                  status: isDone ? "completed" : isActive ? "active" : "pending",
                };
              })
            : [
                {
                  title: "Project agreement confirmed",
                  timeOrDate: p.lastUpdated || "Active",
                  status: "completed",
                },
                {
                  title: p.stageSubtitle || "Stage 1 in progress",
                  timeOrDate: `${p.progressPercent}% verified`,
                  status: "active",
                },
                {
                  title: "Stage proof review",
                  timeOrDate: "Pending submission",
                  status: "pending",
                },
              ];

        const fundedSum = realTranches.reduce((acc, t) => {
          const st = String(t.status || "").toLowerCase();
          if (
            st.includes("released") ||
            st.includes("paid") ||
            st.includes("funded") ||
            st.includes("escrow") ||
            st.includes("completed")
          ) {
            return acc + (Number(t.amount) || 0);
          }
          return acc;
        }, 0);

        const formattedFunded =
          fundedSum > 0
            ? `₦${fundedSum.toLocaleString("en-NG")}`
            : p.escrowAmount || "₦0";

        const derivedStatus: ActiveProject["status"] =
          activeStage?.status === "Ready for Review"
            ? "Inspection pending"
            : realStages.length > 0 && approvedCount === realStages.length
            ? "Final sign-off"
            : "In progress";

        return {
          id: p.id,
          jobId: p.jobId,
          shortName: p.title.split(" ").slice(0, 2).join(" "),
          title: p.title,
          location: p.location,
          specs: p.specs,
          status: derivedStatus,
          scope: {
            title: activeStage
              ? `Stage ${activeStage.stageNumber}: ${activeStage.title}`
              : p.currentScope || "Stage 1: Site Mobilization & Setup",
            description:
              activeStage?.description ||
              p.snippetLines?.join(" · ") ||
              "Active milestone tracked live on Vantaged",
          },
          contractor: {
            name: p.contractor?.name || "Verified Builder",
            rating: p.contractor?.rating || "4.9 ★",
            milestonesCompleted: approvedCount,
            assignedRep: p.contractor?.assignedRep || "Site Engineer",
          },
          steps,
          milestoneFunded: formattedFunded,
        };
      });
      setLiveProjects(mapped);
    };
    sync();
    window.addEventListener("vantaged_storage_update", sync);
    window.addEventListener(SHARED_SYNC_EVENT, sync);
    window.addEventListener(CONTRACTOR_SYNC_EVENT, sync);
    window.addEventListener("vantaged_demo_toggle", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("vantaged_storage_update", sync);
      window.removeEventListener(SHARED_SYNC_EVENT, sync);
      window.removeEventListener(CONTRACTOR_SYNC_EVENT, sync);
      window.removeEventListener("vantaged_demo_toggle", sync);
      window.removeEventListener("storage", sync);
    };
  }, [isDemoMode, initialProjects, subscription.totalSlots]);

  const projects = liveProjects;

  const [currentIndex, setCurrentIndex] = useState(0);
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);

  // Clamp index safely whenever the project list changes
  useEffect(() => {
    if (projects.length > 0 && currentIndex >= projects.length) {
      setCurrentIndex(0);
    }
  }, [projects.length, currentIndex]);

  const hasMultipleProjects = projects.length > 1;
  const safeIndex = Math.min(currentIndex, Math.max(0, projects.length - 1));
  const currentProject = projects[safeIndex] || projects[0];

  // Empty state when user has no active projects yet:
  if (projects.length === 0) {
    return (
      <div
        style={{ fontFamily: "'Outfit', var(--vt-font-sans), sans-serif" }}
        className="bg-white border border-[var(--vt-color-border-default,#E2E0EC)] rounded-2xl p-6 sm:p-8 shadow-[0_4px_20px_rgba(38,26,102,0.04)] select-none font-sans flex flex-col md:flex-row items-center justify-between gap-6"
      >
        <div className="flex-1 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded text-[11px] font-mono font-bold bg-[var(--vt-color-orange-50,#FFF4EE)] text-[var(--vt-color-orange-700,#B33C08)] border border-[var(--vt-color-orange-200,#FDCAA9)]">
              {subscription.tierName.toUpperCase()} · {subscription.totalSlots} PROJECT SLOT READY
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              100% Escrow Protection Active
            </span>
          </div>

          <h2 className="text-xl sm:text-2xl font-extrabold text-[var(--vt-color-indigo-900,#261A66)] tracking-tight">
            Ready to break ground on your first construction site?
          </h2>

          <p className="text-xs sm:text-sm text-[var(--vt-color-neutral-600,#5E5A7D)] max-w-2xl leading-relaxed">
            Your platform account includes <strong>{subscription.totalSlots} active project slot</strong> with bank escrow custody, daily visual site photos, and independent COREN milestone inspection audits. Connect with verified builders or submit your architectural brief to start.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row md:flex-col gap-2.5 shrink-0 w-full sm:w-auto">
          <Link
            href="/owner/find-companies"
            className="h-11 px-5 rounded-xl bg-[var(--vt-color-orange-500,#EF5F18)] hover:bg-[var(--vt-color-orange-600,#D84C0B)] text-white text-xs font-bold flex items-center justify-center gap-2 transition-all shadow-[0_2px_8px_rgba(239,95,24,0.3)] hover:shadow-[0_4px_14px_rgba(239,95,24,0.4)]"
          >
            <span>Find Verified Builders</span>
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </Link>

          <Link
            href="/owner/client-reps"
            className="h-11 px-5 rounded-xl bg-white hover:bg-[var(--vt-color-neutral-50,#F7F7FA)] border border-[var(--vt-color-border-default,#E2E0EC)] text-[var(--vt-color-indigo-900,#261A66)] text-xs font-bold flex items-center justify-center gap-2 transition-all shadow-2xs"
          >
            <span>Invite Representative</span>
          </Link>
        </div>
      </div>
    );
  }

  const goToIndex = (index: number) => {
    if (index >= 0 && index < projects.length) {
      setCurrentIndex(index);
    }
  };

  const scrollPrev = () => {
    if (safeIndex > 0) {
      goToIndex(safeIndex - 1);
    }
  };

  const scrollNext = () => {
    if (safeIndex < projects.length - 1) {
      goToIndex(safeIndex + 1);
    }
  };

  const project = currentProject;
  const stepsGridCols =
    project.steps.length === 1
      ? "grid-cols-1"
      : project.steps.length === 2
      ? "grid-cols-2"
      : project.steps.length === 3
      ? "grid-cols-1 sm:grid-cols-3"
      : project.steps.length === 4
      ? "grid-cols-2 sm:grid-cols-4"
      : "grid-cols-2 sm:grid-cols-5";

  return (
    <div
      style={{ fontFamily: "'Outfit', var(--vt-font-sans), sans-serif" }}
      className="bg-white border border-[var(--vt-color-border-default,#E2E0EC)] rounded-xl p-5 sm:p-6 shadow-[0_6px_20px_rgba(38,26,102,0.06)] flex flex-col font-sans select-none w-full transition-all relative"
    >
      {/* ── Carousel Controls Header (Only if owner has more than one active project) ── */}
      {hasMultipleProjects && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 mb-4 border-b border-[var(--vt-color-neutral-100,#EFEEF5)]">
          {/* Left: Section tag, 1/3 indicator & Property Selector Dropdown */}
          <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap relative">
            <span className="text-[11px] font-bold tracking-wider text-[var(--vt-color-orange-600,#D84C0B)] uppercase font-sans">
              ACTIVE PROJECTS
            </span>
            <span className="px-2 py-0.5 rounded-md bg-[var(--vt-color-orange-50,#FFF4EE)] text-[var(--vt-color-orange-700,#B33C08)] border border-[var(--vt-color-orange-200,#FDCAA9)] text-[10px] font-extrabold font-mono">
              {safeIndex + 1}/{projects.length}
            </span>

            {/* Select Property Dropdown Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setIsDropdownOpen(!isDropdownOpen)}
                className="h-8 px-3 rounded-md bg-white hover:bg-[var(--vt-color-orange-50,#FFF4EE)] border border-[var(--vt-color-border-default,#E2E0EC)] hover:border-[var(--vt-color-orange-300,#FBA674)] text-xs font-bold text-[var(--vt-color-indigo-900,#261A66)] hover:text-[var(--vt-color-orange-700,#B33C08)] flex items-center gap-1.5 transition-all cursor-pointer shadow-2xs font-sans"
              >
                <span className="truncate max-w-[150px] sm:max-w-[240px]">
                  {currentProject.title}
                </span>
                <svg
                  className={`w-3.5 h-3.5 text-[var(--vt-color-neutral-400,#A3A0B8)] transition-transform duration-200 shrink-0 ${
                    isDropdownOpen ? "rotate-180" : ""
                  }`}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                >
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </button>

              {/* Dropdown Menu Overlay */}
              {isDropdownOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setIsDropdownOpen(false)}
                  />
                  <div className="absolute left-0 top-9.5 w-60 sm:w-72 bg-white border border-[var(--vt-color-border-default,#E2E0EC)] rounded-xl shadow-xl py-1 z-40 animate-in fade-in zoom-in-95 duration-150">
                    <div className="max-h-60 overflow-y-auto divide-y divide-[var(--vt-color-neutral-100,#EFEEF5)]">
                      {projects.map((p, idx) => {
                        const isSelected = safeIndex === idx;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              goToIndex(idx);
                              setIsDropdownOpen(false);
                            }}
                            className={`w-full text-left px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer block truncate ${
                              isSelected
                                ? "bg-[var(--vt-color-orange-50,#FFF4EE)] text-[var(--vt-color-orange-700,#B33C08)]"
                                : "text-[var(--vt-color-indigo-900,#261A66)] hover:bg-[var(--vt-color-orange-50,#FFF4EE)] hover:text-[var(--vt-color-orange-600,#D84C0B)]"
                            }`}
                          >
                            {p.title}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Right: Prev & Next Carousel Navigation Buttons */}
          <div className="flex items-center gap-1.5 self-end sm:self-auto shrink-0">
            <button
              type="button"
              onClick={scrollPrev}
              disabled={safeIndex === 0}
              title="Previous project"
              aria-label="Previous project"
              className="h-8 w-8 rounded-md bg-white hover:bg-[var(--vt-color-orange-50,#FFF4EE)] hover:text-[var(--vt-color-orange-600,#D84C0B)] hover:border-[var(--vt-color-orange-300,#FBA674)] disabled:opacity-35 disabled:hover:bg-white disabled:hover:text-[var(--vt-color-neutral-400,#A3A0B8)] disabled:hover:border-[var(--vt-color-border-default,#E2E0EC)] disabled:cursor-not-allowed text-[var(--vt-color-indigo-900,#261A66)] border border-[var(--vt-color-border-default,#E2E0EC)] flex items-center justify-center transition-all cursor-pointer shadow-2xs"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <polyline points="15 18 9 12 15 6" />
              </svg>
            </button>
            <button
              type="button"
              onClick={scrollNext}
              disabled={safeIndex === projects.length - 1}
              title="Next project"
              aria-label="Next project"
              className="h-8 w-8 rounded-md bg-white hover:bg-[var(--vt-color-orange-50,#FFF4EE)] hover:text-[var(--vt-color-orange-600,#D84C0B)] hover:border-[var(--vt-color-orange-300,#FBA674)] disabled:opacity-35 disabled:hover:bg-white disabled:hover:text-[var(--vt-color-neutral-400,#A3A0B8)] disabled:hover:border-[var(--vt-color-border-default,#E2E0EC)] disabled:cursor-not-allowed text-[var(--vt-color-indigo-900,#261A66)] border border-[var(--vt-color-border-default,#E2E0EC)] flex items-center justify-center transition-all cursor-pointer shadow-2xs"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <polyline points="9 18 15 12 9 6" />
              </svg>
            </button>
          </div>
        </div>
      )}

      {/* ── Active Project Card Body (Direct Switch — Always Crisp & Synced) ── */}
      <div key={project.id} className="w-full flex flex-col justify-between animate-in fade-in duration-150">
        {/* Top Row: Active Project badge */}
        {!hasMultipleProjects && (
          <div className="flex items-center gap-2 mb-3">
            <span className="text-[11px] font-bold tracking-wider text-[var(--vt-color-orange-600,#D84C0B)] uppercase font-sans">
              ACTIVE PROJECT
            </span>
          </div>
        )}

        {/* 1. Project Title & Location Subtitle */}
        <div className="mb-4">
          <div className="flex items-center gap-2.5 flex-wrap mb-0.5">
            <h2 className="text-xl sm:text-2xl font-extrabold text-[var(--vt-color-indigo-900,#261A66)] tracking-tight leading-snug">
              <Link
                href={`/owner/projects/${project.id}`}
                className="hover:text-[var(--vt-color-orange-600,#D84C0B)] transition-colors"
              >
                {project.title}
              </Link>
            </h2>
            {project.status === "Inspection pending" && (
              <span className="px-2.5 py-0.5 rounded-full bg-[#FFF4EE] border border-[#FDCAA9] text-[#B33C08] text-[10.5px] font-bold">
                Ready for Review
              </span>
            )}
          </div>
          <p className="text-xs text-[var(--vt-color-neutral-500,#7C7894)] font-sans">
            {project.location} • {project.specs}
          </p>
        </div>

        {/* 2. Scope Box */}
        <div className="bg-[var(--vt-color-neutral-50,#F7F7FA)]/80 border border-[var(--vt-color-border-default,#E2E0EC)] rounded-lg p-3.5 sm:p-4 mb-4 flex items-start sm:items-center gap-3.5">
          <div className="w-10 h-10 rounded-md bg-[var(--vt-color-orange-50,#FFF4EE)] text-[var(--vt-color-orange-600,#D84C0B)] border border-[var(--vt-color-orange-200,#FDCAA9)] flex items-center justify-center shrink-0">
            <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
            </svg>
          </div>

          <div className="min-w-0 flex-1">
            <span className="text-[10px] font-bold text-[var(--vt-color-orange-700,#B33C08)] uppercase tracking-wider block font-sans">
              CURRENT STAGE SCOPE
            </span>
            <h3 className="text-sm sm:text-base font-bold text-[var(--vt-color-indigo-900,#261A66)] leading-tight mt-0.5">
              {project.scope.title}
            </h3>
            <p className="text-xs text-[var(--vt-color-neutral-500,#7C7894)] mt-0.5 leading-relaxed font-sans">
              {project.scope.description}
            </p>
          </div>
        </div>

        {/* 3. Contractor & Assigned Rep Row */}
        <div className="flex items-center gap-2 text-xs text-[var(--vt-color-neutral-600,#5E5A7D)] mb-4 font-sans flex-wrap">
          <span>Lead Contractor:</span>
          <span className="font-bold text-[var(--vt-color-indigo-900,#261A66)]">
            {project.contractor.name}
          </span>
          <span className="text-[var(--vt-color-neutral-500,#7C7894)] font-sans">
            ({project.contractor.rating} · {project.contractor.milestonesCompleted} verified milestone{project.contractor.milestonesCompleted === 1 ? "" : "s"})
          </span>
          <span className="hidden md:inline text-[var(--vt-color-neutral-300,#CBC8DA)]">•</span>
          <span className="hidden md:inline text-[var(--vt-color-neutral-500,#7C7894)]">
            Representative: <strong className="text-[var(--vt-color-indigo-900,#261A66)]">{project.contractor.assignedRep}</strong> (On-site)
          </span>
        </div>

        {/* 4. Dynamic Stage Progress Track */}
        <div className={`grid ${stepsGridCols} gap-3 sm:gap-4 mb-4`}>
          {project.steps.map((step, stepIdx) => (
            <div key={stepIdx} className="flex flex-col gap-1.5 min-w-0">
              <div
                className={`h-1.5 w-full rounded-full ${
                  step.status === "completed"
                    ? "bg-[var(--vt-color-orange-500,#EF5F18)]"
                    : step.status === "active"
                    ? "bg-[var(--vt-color-orange-500,#EF5F18)] shadow-[0_0_8px_rgba(239,95,24,0.4)]"
                    : "bg-[var(--vt-color-neutral-200,#E2E0EC)]"
                }`}
              />
              <h4
                className={`text-xs font-bold leading-tight font-sans line-clamp-2 ${
                  step.status === "active"
                    ? "text-[var(--vt-color-orange-600,#D84C0B)]"
                    : step.status === "completed"
                    ? "text-[var(--vt-color-indigo-900,#261A66)]"
                    : "text-[var(--vt-color-neutral-400,#A3A0B8)]"
                }`}
              >
                {step.title}
              </h4>
              <span
                className={`text-[11px] font-sans truncate ${
                  step.status === "pending"
                    ? "text-[var(--vt-color-neutral-400,#A3A0B8)]"
                    : "text-[var(--vt-color-neutral-500,#7C7894)]"
                }`}
              >
                {step.timeOrDate}
              </span>
            </div>
          ))}
        </div>

        {/* 5. Bottom Milestone Value & Action Button */}
        <div className="pt-4 border-t border-[var(--vt-color-neutral-100,#EFEEF5)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <span className="text-xs font-medium text-[var(--vt-color-neutral-500,#7C7894)] block font-sans">
              Total milestone value funded
            </span>
            <div className="text-2xl sm:text-3xl font-extrabold text-[var(--vt-color-green-700,#1F6B3E)] font-sans tracking-tight mt-0.5 tabular-nums">
              {project.milestoneFunded}
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href={`/owner/projects/${project.id}`}
              className="h-10 px-6 rounded-md bg-[var(--vt-color-orange-500,#EF5F18)] hover:bg-[var(--vt-color-orange-600,#D84C0B)] active:bg-[var(--vt-color-orange-700,#B33C08)] text-white text-xs font-bold transition-all cursor-pointer shadow-[0_2px_8px_rgba(239,95,24,0.3)] hover:shadow-[0_4px_14px_rgba(239,95,24,0.4)] font-sans flex items-center gap-2"
            >
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                <circle cx="12" cy="10" r="3" />
              </svg>
              <span>Track project</span>
            </Link>
          </div>
        </div>
      </div>

      {/* ── Carousel Dot Indicators at Bottom (Only if > 1 project) ── */}
      {hasMultipleProjects && (
        <div className="flex items-center gap-1.5 justify-center mt-3 pt-2">
          {projects.map((_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => goToIndex(i)}
              aria-label={`Go to project ${i + 1}`}
              className={`h-1.5 rounded-full transition-all cursor-pointer ${
                safeIndex === i
                  ? "w-6 bg-[var(--vt-color-orange-500,#EF5F18)]"
                  : "w-1.5 bg-[var(--vt-color-neutral-300,#CBC8DA)] hover:bg-[var(--vt-color-neutral-400,#A3A0B8)]"
              }`}
            />
          ))}
        </div>
      )}
    </div>
  );
}
