"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SidebarNav } from "../../components/SidebarNav";
import { HeaderBar } from "../../components/HeaderBar";
import { getProjectDetail, ProjectDetailData, ProjectStage } from "./projectData";
import {
  IconCheck,
  IconClose,
  IconLock,
  IconShieldCheck,
  IconArrowRight,
  IconArrowLeft,
  IconAlertTriangle,
  IconDownload,
  IconPrinter,
  IconReceipt,
  IconClock,
  IconCamera,
  IconCheckCircle,
  IconMapPin,
  IconMaximize,
} from "./ProjectIcons";
import { useScrollRestoration } from "../../hooks/useScrollRestoration";
import { ProposalNegotiationChat } from "../../../../shared/ProposalNegotiationChat";
import { getOwnerSession } from "../../../../shared/vantagedAuth";
import { SHARED_SYNC_EVENT } from "../../../../shared/vantagedSyncBridge";

import {
  acceptProposedPlan,
  cacheDynamicPlanRecord,
  getBriefForPlan,
  parseBudgetToNaira,
  updateBriefStatus,
  ProjectBrief,
} from "./projectStore";

interface ProjectPlanReviewPageProps {
  projectId?: string;
}

export function ProjectPlanReviewPage({ projectId = "proj-lekki" }: ProjectPlanReviewPageProps) {
  const scrollRef = useScrollRestoration<HTMLElement>(`proj_plan_review_${projectId}`);
  const router = useRouter();
  const baseProject = useMemo(() => getProjectDetail(projectId), [projectId]);
  const [remoteBrief, setRemoteBrief] = useState<ProjectBrief | null>(null);

  useEffect(() => {
    const loadPlanRecord = async () => {
      // 1. Check cached dynamic plan in localStorage first
      if (typeof window !== "undefined") {
        try {
          const cached = localStorage.getItem(`vantaged_dynamic_plan_${projectId}`);
          if (cached) {
            setRemoteBrief(JSON.parse(cached));
          } else {
            const localBrief = getBriefForPlan(projectId);
            if (localBrief) setRemoteBrief(localBrief);
          }
        } catch {}
      }

      // 2. Fetch latest plan from backend /api/project-requests (captures company price/stage edits)
      try {
        const res = await fetch(
          `/api/project-requests?planId=${encodeURIComponent(projectId)}`,
          { cache: "no-store" }
        );
        if (res.ok) {
          const json = await res.json();
          const match: ProjectBrief | undefined = Array.isArray(json?.data)
            ? json.data[0]
            : undefined;
          if (match) {
            setRemoteBrief(match);
            cacheDynamicPlanRecord(match);
            if (match.status === "Plan Accepted & Active") {
              setPlanStatus("ACCEPTED");
            } else if (match.status === "Revisions Requested") {
              setPlanStatus("CHANGES_REQUESTED");
            } else if (match.status === "Proposal Ready") {
              setPlanStatus("PROPOSED");
            }
          }
        }
      } catch {}
    };

    loadPlanRecord();
    window.addEventListener(SHARED_SYNC_EVENT, loadPlanRecord);
    window.addEventListener("storage", loadPlanRecord);
    return () => {
      window.removeEventListener(SHARED_SYNC_EVENT, loadPlanRecord);
      window.removeEventListener("storage", loadPlanRecord);
    };
  }, [projectId]);

  const linkedBrief = remoteBrief || getBriefForPlan(projectId);

  const project: ProjectDetailData = useMemo(() => {
    if (!linkedBrief) return baseProject;

    const proposedPlan = linkedBrief.proposedPlan;
    const rawBudget =
      linkedBrief.proposedBudget ||
      proposedPlan?.proposedBudget ||
      linkedBrief.estimatedBudget;
    const parsedValue = rawBudget ? parseBudgetToNaira(rawBudget) : baseProject.contractValue;

    let mappedStages: ProjectStage[] = baseProject.stages;
    const rawProposedStages =
      proposedPlan && Array.isArray(proposedPlan.stages) && proposedPlan.stages.length > 0
        ? proposedPlan.stages
        : Array.isArray((linkedBrief as any).stages) && (linkedBrief as any).stages.length > 0
        ? (linkedBrief as any).stages
        : null;

    if (rawProposedStages) {
      const count = rawProposedStages.length;
      const baseWeight = Math.floor(100 / count);
      const remainder = 100 - baseWeight * count;
      mappedStages = rawProposedStages.map((stg: any, idx: number) => {
        const weight = idx === count - 1 ? baseWeight + remainder : baseWeight;
        const resolvedWeight =
          typeof stg.weightPercent === "number" && stg.weightPercent > 0
            ? stg.weightPercent
            : weight;
        return {
          id: `stg-dyn-${stg.order || idx + 1}`,
          stageNumber: stg.order || idx + 1,
          title: stg.title,
          category: proposedPlan?.category || linkedBrief.category || "Construction",
          description: stg.evidence || stg.description || "Geofenced site photos & inspection checklist",
          weightPercent: resolvedWeight,
          trancheAmount: Math.round((parsedValue * resolvedWeight) / 100),
          status: "Scheduled",
          startDate: `Stage ${stg.order || idx + 1}`,
          targetEndDate: proposedPlan?.typicalDuration || "Per Schedule",
          checklist: [
            {
              id: `chk-${idx + 1}-1`,
              label: stg.evidence || stg.description || "Geofenced site photos & inspection checklist",
              isPassed: false,
            },
          ],
          proofMedia: [],
        };
      });
    }

    const resolvedCategory: ProjectDetailData["category"] =
      linkedBrief.category === "Commercial" || linkedBrief.category === "Industrial"
        ? "Commercial"
        : linkedBrief.category === "Waterfront" || linkedBrief.category === "Marine & Waterfront"
        ? "Waterfront"
        : "Residential";

    return {
      ...baseProject,
      id: projectId,
      title: linkedBrief.title || baseProject.title,
      location: linkedBrief.location || baseProject.location,
      category: resolvedCategory,
      contractValue: parsedValue,
      contractor: {
        ...baseProject.contractor,
        name: linkedBrief.companyName || proposedPlan?.companyName || baseProject.contractor.name,
        directorName: proposedPlan?.directorName || baseProject.contractor.directorName,
      },
      stages: mappedStages,
    };
  }, [baseProject, linkedBrief, projectId]);

  const storageKey = `vantaged_plan_status_${projectId}`;
  const feedbackKey = `vantaged_plan_feedback_${projectId}`;

  const [planStatus, setPlanStatus] = useState<"PROPOSED" | "ACCEPTED" | "CHANGES_REQUESTED">("PROPOSED");
  const [changeFeedback, setChangeFeedback] = useState<string>("");

  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved && (saved === "PROPOSED" || saved === "ACCEPTED" || saved === "CHANGES_REQUESTED")) {
        setPlanStatus(saved);
      }
      const savedFb = localStorage.getItem(feedbackKey);
      if (savedFb) {
        setChangeFeedback(savedFb);
      }
    } catch {}
  }, [storageKey, feedbackKey]);

  const [isAcceptModalOpen, setIsAcceptModalOpen] = useState(false);
  const [isChangeModalOpen, setIsChangeModalOpen] = useState(false);
  const [isOriginatingBriefModalOpen, setIsOriginatingBriefModalOpen] = useState(false);
  const [expandedStageId, setExpandedStageId] = useState<string | null>(null);

  const formatNaira = (val: number) => {
    if (val >= 1000000000) {
      return `₦${(val / 1000000000).toFixed(2)}B`;
    }
    if (val >= 1000000) {
      return `₦${(val / 1000000).toFixed(1)}M`;
    }
    return `₦${val.toLocaleString("en-NG")}`;
  };

  const depositAmount = project.contractValue * 0.1; // 10% mobilization deposit
  const retentionAmount = project.contractValue * 0.05; // 5% retention
  const stageWeightsTotal = project.stages.reduce((acc, s) => acc + s.weightPercent, 0);

  const handleAcceptPlan = () => {
    setPlanStatus("ACCEPTED");
    acceptProposedPlan(projectId, linkedBrief);
    if (linkedBrief) {
      updateBriefStatus(linkedBrief.id, "Plan Accepted & Active");
    }
  };

  const handleRequestChanges = () => {
    if (!changeFeedback.trim()) return;
    const ownerSession = getOwnerSession();
    setPlanStatus("CHANGES_REQUESTED");
    if (linkedBrief) {
      updateBriefStatus(linkedBrief.id, "Revisions Requested");
    }
    fetch("/api/project-requests", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: linkedBrief?.id || projectId,
        planId: projectId,
        upsert: true,
        status: "Revisions Requested",
        appendMessage: {
          sender: "owner",
          senderName: ownerSession?.fullName || "Property Owner",
          text: `[Change Request] ${changeFeedback.trim()}`,
        },
      }),
    }).catch(() => {});
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem(storageKey, "CHANGES_REQUESTED");
        localStorage.setItem(feedbackKey, changeFeedback.trim());
      } catch {}
    }
  };

  return (
    <div
      style={{ fontFamily: "'Outfit', var(--vt-font-sans), sans-serif" }}
      className="flex flex-col md:flex-row h-screen w-screen max-w-full max-h-full overflow-hidden bg-[var(--vt-color-background-subtle,#F7F7FA)] text-[var(--vt-color-text-default,#261A66)] select-none relative font-sans"
    >
      <SidebarNav currentActiveItem="projects" />

      <main ref={scrollRef} className="relative z-10 flex-1 h-full max-h-screen overflow-y-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-5 flex flex-col gap-5 pb-24 md:pb-5">
        <HeaderBar
          leftSlot={
            <div className="flex items-center gap-2.5">
              <Link
                href="/owner/projects"
                title="Back to Projects"
                className="w-8 h-8 rounded-lg bg-white hover:bg-[var(--vt-color-orange-50,#FFF4EE)] border border-[var(--vt-color-border-default,#E2E0EC)] hover:border-[var(--vt-color-orange-300,#FBA674)] text-[var(--vt-color-indigo-900,#261A66)] hover:text-[var(--vt-color-orange-700,#B33C08)] flex items-center justify-center transition-all shadow-2xs cursor-pointer"
              >
                <IconArrowLeft className="w-4 h-4" />
              </Link>
              <div className="flex items-center gap-1.5 text-xs">
                <Link href="/owner/projects" className="text-[var(--vt-color-neutral-500,#7C7894)] hover:text-[var(--vt-color-indigo-900,#261A66)] font-semibold transition-colors">
                  Projects
                </Link>
                <span className="text-[var(--vt-color-neutral-300,#CBC8DA)] font-medium">/</span>
                <span className="text-[var(--vt-color-neutral-500,#7C7894)] font-semibold">Plan & Contract</span>
                <span className="text-[var(--vt-color-neutral-300,#CBC8DA)] font-medium">/</span>
                <span className="text-[var(--vt-color-indigo-900,#261A66)] font-bold truncate max-w-[220px]">
                  {project.title}
                </span>
              </div>
            </div>
          }
        />

        {/* ── Top Proposal Banner ── */}
        <section className="shrink-0 bg-white rounded-2xl border border-[var(--vt-color-border-default,#E2E0EC)] p-5 sm:p-6 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[var(--vt-color-orange-50,#FFF4EE)] text-[var(--vt-color-orange-700,#B33C08)] border border-[var(--vt-color-orange-200,#FDCAA9)]">
                Pre-Construction Agreement
              </span>
              <span className="text-xs text-[var(--vt-color-neutral-400,#A3A0B8)]">•</span>
              <span className="text-xs font-semibold text-[var(--vt-color-neutral-500,#7C7894)]">
                Proposed by {project.contractor.name}
              </span>
            </div>

            <h1 className="text-xl sm:text-2xl font-black text-[var(--vt-color-indigo-900,#261A66)] tracking-tight">
              Building Plan & Payment Agreement
            </h1>
            <p className="text-xs text-[var(--vt-color-neutral-500,#7C7894)] mt-0.5 max-w-2xl leading-relaxed">
              Review the building stages, dates, and payment breakdown sent by your builder before construction begins. When you accept, the agreement locks safely and work starts.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => window.print()}
              className="h-10 px-3.5 rounded-lg bg-white border border-[var(--vt-color-border-default,#E2E0EC)] hover:bg-[var(--vt-color-neutral-50,#F7F7FA)] text-xs font-bold text-[var(--vt-color-neutral-600,#5E5A7D)] transition-colors cursor-pointer inline-flex items-center gap-1.5"
            >
              <IconPrinter className="w-3.5 h-3.5" />
              <span>Print Plan</span>
            </button>

            {planStatus === "PROPOSED" && (
              <>
                <button
                  type="button"
                  onClick={() => setIsChangeModalOpen(true)}
                  className="h-10 px-3.5 rounded-lg bg-white border border-[var(--vt-color-orange-300,#FBA674)] hover:bg-[var(--vt-color-orange-50,#FFF4EE)] text-xs font-bold text-[var(--vt-color-orange-800,#8F320D)] transition-colors cursor-pointer"
                >
                  Request Changes
                </button>
                <button
                  type="button"
                  onClick={() => setIsAcceptModalOpen(true)}
                  className="h-10 px-4 rounded-lg bg-[var(--vt-color-green-600,#248246)] hover:bg-[var(--vt-color-green-700,#1F6B3E)] text-white text-xs font-bold transition-all shadow-2xs cursor-pointer inline-flex items-center gap-1.5"
                >
                  <IconCheck className="w-4 h-4" />
                  <span>Accept Plan & Lock</span>
                </button>
              </>
            )}
          </div>
        </section>

        {/* ── Status Banner ── */}
        {planStatus === "ACCEPTED" ? (
          <div className="p-4 sm:p-5 rounded-2xl bg-[var(--vt-color-green-50,#E9F6EC)] border border-[var(--vt-color-green-200,#A3D9B1)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[var(--vt-color-green-900,#0F331E)] shadow-2xs">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-[var(--vt-color-green-600,#248246)] text-white flex items-center justify-center shrink-0 shadow-xs">
                <IconCheck className="w-5 h-5 stroke-[2.5]" />
              </div>
              <div>
                <span className="font-black text-sm text-[var(--vt-color-green-950,#061F10)] block">
                  Plan Accepted & Agreement Locked (Version 1.0)
                </span>
                <span className="text-[11.5px] text-[var(--vt-color-green-800,#17512F)]">
                  The building plan is now active. This project has moved into your <strong>Active Projects</strong> section.
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
              <Link
                href="/owner/projects?tab=active"
                className="h-9 px-3.5 rounded-lg bg-white border border-[var(--vt-color-green-300,#81C792)] hover:bg-[var(--vt-color-green-50,#E9F6EC)] text-xs font-bold text-[var(--vt-color-green-800,#17512F)] transition-colors inline-flex items-center gap-1.5"
              >
                <span>View Active Projects</span>
              </Link>
              <Link
                href={`/owner/projects/${project.id}`}
                className="h-9 px-4 rounded-lg bg-[var(--vt-color-green-600,#248246)] hover:bg-[var(--vt-color-green-700,#1F6B3E)] text-white text-xs font-bold transition-all shadow-2xs inline-flex items-center gap-1.5"
              >
                <span>Open Project Dashboard</span>
                <IconArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        ) : planStatus === "CHANGES_REQUESTED" ? (
          <div className="p-4 rounded-xl bg-[var(--vt-color-orange-50,#FFF4EE)] border border-[var(--vt-color-orange-200,#FDCAA9)] flex items-center gap-2 text-xs text-[var(--vt-color-orange-900,#722306)]">
            <IconAlertTriangle className="w-5 h-5 text-[var(--vt-color-orange-600,#D84C0B)] shrink-0" />
            <span>
              <strong>Changes Requested:</strong> Your feedback has been sent to {project.contractor.name}. The builder is revising the stages and will send an updated proposal.
            </span>
          </div>
        ) : (
          <div className="p-4 rounded-xl bg-[var(--vt-color-neutral-50,#F7F7FA)] border border-[var(--vt-color-border-default,#E2E0EC)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[var(--vt-color-orange-500,#EF5F18)] text-white flex items-center justify-center shrink-0">
                <IconShieldCheck className="w-4 h-4" />
              </div>
              <div>
                <span className="font-bold text-[var(--vt-color-indigo-900,#261A66)] block">
                  Proposal Submitted by {project.contractor.name}
                </span>
                <span className="text-[11px] text-[var(--vt-color-neutral-500,#7C7894)]">
                  Director: {project.contractor.directorName} • Sent on 15 Jan 2026
                </span>
              </div>
            </div>
            <div className="text-right">
              <span className="text-[10px] uppercase font-bold text-[var(--vt-color-neutral-400,#A3A0B8)] block">Review Status</span>
              <span className="font-bold text-[var(--vt-color-orange-700,#B33C08)]">Awaiting Your Acceptance</span>
            </div>
          </div>
        )}

        {/* ── Originating Project Brief Card ── */}
        {linkedBrief && (
          <section className="shrink-0 bg-white rounded-2xl border border-[var(--vt-color-border-default,#E2E0EC)] p-5 shadow-2xs flex flex-col gap-3.5 font-sans">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[var(--vt-color-neutral-100,#EFEEF5)] pb-3">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-[var(--vt-color-orange-50,#FFF4EE)] text-[var(--vt-color-orange-600,#D84C0B)] border border-[var(--vt-color-orange-200,#FDCAA9)] flex items-center justify-center shrink-0 shadow-2xs">
                  <IconReceipt className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs sm:text-sm font-black text-[var(--vt-color-indigo-900,#261A66)]">
                      Originating Project Brief
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[var(--vt-color-neutral-100,#EFEEF5)] text-[var(--vt-color-neutral-600,#5E5A7D)]">
                      Ref: {linkedBrief.id.toUpperCase()}
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--vt-color-neutral-500,#7C7894)] mt-0.5">
                    Submitted by you on {linkedBrief.dateSubmitted} to {linkedBrief.companyName}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsOriginatingBriefModalOpen(true)}
                className="h-8 px-3 rounded-lg bg-white hover:bg-[var(--vt-color-orange-50,#FFF4EE)] border border-[var(--vt-color-border-default,#E2E0EC)] hover:border-[var(--vt-color-orange-200,#FDCAA9)] text-xs font-bold text-[var(--vt-color-indigo-900,#261A66)] hover:text-[var(--vt-color-orange-700,#B33C08)] transition-colors self-start sm:self-auto cursor-pointer shadow-2xs font-sans inline-flex items-center gap-1.5"
              >
                <span>View Full Brief</span>
                <IconMaximize className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3.5 rounded-xl bg-[var(--vt-color-neutral-50,#F7F7FA)] border border-[var(--vt-color-neutral-100,#EFEEF5)]">
                <span className="text-[10px] uppercase font-bold text-[var(--vt-color-neutral-400,#A3A0B8)] block">
                  Your Requested Budget
                </span>
                <span className="text-sm font-black text-[var(--vt-color-indigo-900,#261A66)] mt-0.5 block">
                  {linkedBrief.estimatedBudget}
                </span>
                <span className="text-[10.5px] text-[var(--vt-color-neutral-500,#7C7894)] mt-0.5 block">
                  Contractor proposed: <strong className="text-[var(--vt-color-orange-600,#D84C0B)]">{formatNaira(project.contractValue)}</strong>
                </span>
              </div>

              <div className="p-3.5 rounded-xl bg-[var(--vt-color-neutral-50,#F7F7FA)] border border-[var(--vt-color-neutral-100,#EFEEF5)]">
                <span className="text-[10px] uppercase font-bold text-[var(--vt-color-neutral-400,#A3A0B8)] block">
                  Project Title &amp; Location
                </span>
                <span className="text-xs font-extrabold text-[var(--vt-color-indigo-900,#261A66)] mt-0.5 block truncate">
                  {linkedBrief.title}
                </span>
                <span className="text-[10.5px] text-[var(--vt-color-neutral-500,#7C7894)] mt-0.5 inline-flex items-center gap-1">
                  <IconMapPin className="w-3 h-3 text-[var(--vt-color-orange-500,#EF5F18)]" />
                  <span>{linkedBrief.category} • {linkedBrief.location}</span>
                </span>
              </div>

              <div className="p-3.5 rounded-xl bg-[var(--vt-color-neutral-50,#F7F7FA)] border border-[var(--vt-color-neutral-100,#EFEEF5)]">
                <span className="text-[10px] uppercase font-bold text-[var(--vt-color-neutral-400,#A3A0B8)] block">
                  Contractor Scoping Note
                </span>
                <span className="text-[11.5px] text-[var(--vt-color-neutral-600,#5E5A7D)] mt-0.5 line-clamp-2 block leading-relaxed">
                  {linkedBrief.contractorNotes || "Proposal formulated based on owner's original architectural requirements."}
                </span>
              </div>
            </div>
          </section>
        )}

        {/* ── Key Contract Numbers ── */}
        <section className="shrink-0 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white p-4.5 rounded-2xl border border-[var(--vt-color-border-default,#E2E0EC)] shadow-2xs flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-[var(--vt-color-neutral-400,#A3A0B8)]">
                Total Contract Price
              </span>
              <span className="w-7 h-7 rounded-lg bg-[var(--vt-color-orange-50,#FFF4EE)] text-[var(--vt-color-orange-600,#D84C0B)] border border-[var(--vt-color-orange-200,#FDCAA9)] flex items-center justify-center">
                <IconReceipt className="w-3.5 h-3.5" />
              </span>
            </div>
            <div>
              <div className="text-xl sm:text-2xl font-black text-[var(--vt-color-indigo-900,#261A66)]">
                {formatNaira(project.contractValue)}
              </div>
              <span className="text-[11px] text-[var(--vt-color-neutral-500,#7C7894)] mt-0.5 block">
                100% of building budget
              </span>
            </div>
          </div>

          <div className="bg-white p-4.5 rounded-2xl border border-[var(--vt-color-border-default,#E2E0EC)] shadow-2xs flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-[var(--vt-color-neutral-400,#A3A0B8)]">
                Mobilisation Deposit (10%)
              </span>
              <span className="w-7 h-7 rounded-lg bg-[var(--vt-color-neutral-100,#EFEEF5)] text-[var(--vt-color-indigo-900,#261A66)] flex items-center justify-center">
                <IconClock className="w-3.5 h-3.5" />
              </span>
            </div>
            <div>
              <div className="text-xl sm:text-2xl font-black text-[var(--vt-color-indigo-900,#261A66)]">
                {formatNaira(depositAmount)}
              </div>
              <span className="text-[11px] text-[var(--vt-color-neutral-500,#7C7894)] mt-0.5 block">
                Due when plan is accepted
              </span>
            </div>
          </div>

          <div className="bg-white p-4.5 rounded-2xl border border-[var(--vt-color-border-default,#E2E0EC)] shadow-2xs flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-[var(--vt-color-neutral-400,#A3A0B8)]">
                Total Stages &amp; Weights
              </span>
              <span className="w-7 h-7 rounded-lg bg-[var(--vt-color-green-50,#E9F6EC)] text-[var(--vt-color-green-700,#1F6B3E)] border border-[var(--vt-color-green-200,#A3D9B1)] flex items-center justify-center">
                <IconCheckCircle className="w-3.5 h-3.5" />
              </span>
            </div>
            <div>
              <div className="text-xl sm:text-2xl font-black text-[var(--vt-color-green-700,#1F6B3E)]">
                {project.stages.length} Stages ({stageWeightsTotal}%)
              </div>
              <span className="text-[11px] text-[var(--vt-color-neutral-500,#7C7894)] mt-0.5 block">
                All {project.stages.length} milestones mapped (100%)
              </span>
            </div>
          </div>

          <div className="bg-white p-4.5 rounded-2xl border border-[var(--vt-color-border-default,#E2E0EC)] shadow-2xs flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-[var(--vt-color-neutral-400,#A3A0B8)]">
                Retention Holdback (5%)
              </span>
              <span className="w-7 h-7 rounded-lg bg-[var(--vt-color-neutral-100,#EFEEF5)] text-[var(--vt-color-indigo-900,#261A66)] flex items-center justify-center">
                <IconLock className="w-3.5 h-3.5" />
              </span>
            </div>
            <div>
              <div className="text-xl sm:text-2xl font-black text-[var(--vt-color-indigo-900,#261A66)]">
                {formatNaira(retentionAmount)}
              </div>
              <span className="text-[11px] text-[var(--vt-color-neutral-500,#7C7894)] mt-0.5 block">
                Held until final handover
              </span>
            </div>
          </div>
        </section>

        {/* ── Proposed Stages & Milestones (Placed Front & Center Before Chat) ── */}
        <section className="shrink-0 bg-white rounded-2xl border border-[var(--vt-color-border-default,#E2E0EC)] shadow-2xs overflow-hidden flex flex-col pb-4">
          <div className="p-5 border-b border-[var(--vt-color-border-default,#E2E0EC)] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-black text-[var(--vt-color-indigo-900,#261A66)]">
                Proposed Building Stages ({project.stages.length} Milestones)
              </h3>
              <p className="text-xs text-[var(--vt-color-neutral-500,#7C7894)] mt-0.5">
                Every stage proposed by {project.contractor.name}, showing payment tranche, percentage weight, and required proof before escrow release.
              </p>
            </div>
            <span className="text-xs font-bold text-[var(--vt-color-green-700,#1F6B3E)] bg-[var(--vt-color-green-50,#E9F6EC)] px-3 py-1 rounded-full border border-[var(--vt-color-green-200,#A3D9B1)] self-start sm:self-auto">
              {project.stages.length} Stages · {stageWeightsTotal}%
            </span>
          </div>

          <div className="overflow-x-auto w-full">
            <table className="w-full min-w-[760px] text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[var(--vt-color-border-default,#E2E0EC)] bg-[var(--vt-color-neutral-50,#F7F7FA)] text-[10.5px] font-extrabold uppercase tracking-wider text-[var(--vt-color-neutral-500,#7C7894)]">
                  <th className="py-3 px-4">Stage &amp; Required Proof / Deliverables</th>
                  <th className="py-3 px-4 text-center">Weight</th>
                  <th className="py-3 px-4 text-right">Tranche Amount</th>
                  <th className="py-3 px-4">Schedule</th>
                  <th className="py-3 px-4">Proof Rules</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--vt-color-border-default,#E2E0EC)]/70">
                {project.stages.map((stg) => {
                  const isExpanded = expandedStageId === stg.id;
                  return (
                    <React.Fragment key={stg.id}>
                      <tr
                        onClick={() => setExpandedStageId(isExpanded ? null : stg.id)}
                        className="hover:bg-[var(--vt-color-neutral-50,#F7F7FA)]/60 transition-colors cursor-pointer group"
                      >
                        <td className="py-3.5 px-4">
                          <div className="flex items-start gap-2.5">
                            <span className="w-6 h-6 rounded-md bg-[var(--vt-color-orange-50,#FFF4EE)] border border-[var(--vt-color-orange-200,#FDCAA9)] font-bold text-xs flex items-center justify-center text-[var(--vt-color-orange-700,#B33C08)] shrink-0 mt-0.5">
                              {stg.stageNumber}
                            </span>
                            <div>
                              <span className="font-bold text-xs sm:text-[13px] text-[var(--vt-color-indigo-900,#261A66)] group-hover:text-[var(--vt-color-orange-600,#D84C0B)] transition-colors block">
                                {stg.title}
                              </span>
                              {stg.description && (
                                <p className="text-[11.5px] text-[var(--vt-color-neutral-600,#5E5A7D)] max-w-xl mt-0.5 leading-relaxed">
                                  {stg.description}
                                </p>
                              )}
                            </div>
                          </div>
                        </td>

                        <td className="py-3.5 px-4 text-center font-bold text-xs text-[var(--vt-color-indigo-900,#261A66)] whitespace-nowrap">
                          {stg.weightPercent}%
                        </td>

                        <td
                          className="py-3.5 px-4 text-right font-black text-sm text-[var(--vt-color-indigo-900,#261A66)] whitespace-nowrap"
                          style={{ fontFeatureSettings: "'tnum' 1" }}
                        >
                          {formatNaira(stg.trancheAmount)}
                        </td>

                        <td className="py-3.5 px-4 text-[11px] text-[var(--vt-color-neutral-600,#5E5A7D)] whitespace-nowrap">
                          <span>{stg.startDate}</span>
                          <span className="text-[var(--vt-color-neutral-400,#A3A0B8)] mx-1">→</span>
                          <span>{stg.targetEndDate}</span>
                        </td>

                        <td className="py-3.5 px-4 text-[11px] text-[var(--vt-color-neutral-600,#5E5A7D)] whitespace-nowrap">
                          <span className="inline-flex items-center gap-1 text-[var(--vt-color-green-700,#1F6B3E)] font-bold">
                            <IconCamera className="w-3.5 h-3.5" />
                            <span>Min 3 GPS Photos</span>
                          </span>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-[var(--vt-color-neutral-50,#F7F7FA)]/80 animate-in fade-in duration-150">
                          <td colSpan={5} className="py-3.5 px-6">
                            <div className="flex flex-col gap-2">
                              <span className="font-bold text-[11px] text-[var(--vt-color-indigo-900,#261A66)] uppercase tracking-wider">
                                Required Inspection Checklist for Stage {stg.stageNumber}:
                              </span>
                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                                {stg.checklist.map((item, idx) => (
                                  <div
                                    key={item.id || idx}
                                    className="p-2.5 rounded-lg bg-white border border-[var(--vt-color-border-default,#E2E0EC)] flex items-start gap-2"
                                  >
                                    <span className="w-4 h-4 rounded-full bg-[var(--vt-color-orange-50,#FFF4EE)] text-[var(--vt-color-orange-700,#B33C08)] text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                                      {idx + 1}
                                    </span>
                                    <span className="text-xs text-[var(--vt-color-neutral-700,#484564)] font-medium">
                                      {item.label}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* ── Live Price & Plan Discussion Box (Owner ↔ Company) ── */}
        <section className="shrink-0">
          <ProposalNegotiationChat
            requestId={linkedBrief?.id || projectId}
            planId={linkedBrief?.planId || projectId}
            currentRole="owner"
            currentUserName={getOwnerSession()?.fullName || "Property Owner"}
            counterpartyName={project.contractor.name}
            projectTitle={project.title}
            ownerId={linkedBrief?.ownerId || getOwnerSession()?.userId}
            ownerEmail={linkedBrief?.ownerEmail || getOwnerSession()?.email}
            companyId={linkedBrief?.companyId}
            companyName={linkedBrief?.companyName || project.contractor.name}
          />
        </section>

        {/* ── Agreed Payment Structure Breakdown ── */}
        <section className="shrink-0 bg-white rounded-2xl border border-[var(--vt-color-border-default,#E2E0EC)] p-5 sm:p-6 shadow-2xs flex flex-col gap-4 pb-8">
          <div className="border-b border-[var(--vt-color-border-default,#E2E0EC)] pb-3">
            <h3 className="text-base font-black text-[var(--vt-color-indigo-900,#261A66)]">
              Agreed Payment Structure Breakdown
            </h3>
            <p className="text-xs text-[var(--vt-color-neutral-500,#7C7894)] mt-0.5">
              A secure escrow structure combining upfront mobilization, milestone disbursements, and a 5% quality hold.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="p-4 rounded-xl bg-[var(--vt-color-neutral-50,#F7F7FA)] border border-[var(--vt-color-border-default,#E2E0EC)] flex flex-col justify-between">
              <div>
                <span className="font-bold text-[var(--vt-color-indigo-900,#261A66)] block">
                  1. Mobilisation Deposit (10%)
                </span>
                <p className="text-[11.5px] text-[var(--vt-color-neutral-500,#7C7894)] mt-1">
                  Due upfront before Stage 1 starts. Enables contractor to mobilize plant, iron rods, and site crew.
                </p>
              </div>
              <div className="pt-3 border-t border-[var(--vt-color-border-default,#E2E0EC)] text-right">
                <span className="text-base font-black text-[var(--vt-color-indigo-900,#261A66)]">{formatNaira(depositAmount)}</span>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[var(--vt-color-neutral-50,#F7F7FA)] border border-[var(--vt-color-border-default,#E2E0EC)] flex flex-col justify-between">
              <div>
                <span className="font-bold text-[var(--vt-color-indigo-900,#261A66)] block">
                  2. Stage Tranche Releases (85%)
                </span>
                <p className="text-[11.5px] text-[var(--vt-color-neutral-500,#7C7894)] mt-1">
                  Distributed across 6 stages. Each payment is released only after you verify the completed work.
                </p>
              </div>
              <div className="pt-3 border-t border-[var(--vt-color-border-default,#E2E0EC)] text-right">
                <span className="text-base font-black text-[var(--vt-color-indigo-900,#261A66)]">{formatNaira(project.contractValue * 0.85)}</span>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[var(--vt-color-neutral-50,#F7F7FA)] border border-[var(--vt-color-border-default,#E2E0EC)] flex flex-col justify-between">
              <div>
                <span className="font-bold text-[var(--vt-color-indigo-900,#261A66)] block">
                  3. Retention Hold (5%)
                </span>
                <p className="text-[11.5px] text-[var(--vt-color-neutral-500,#7C7894)] mt-1">
                  Withheld safely in escrow during construction. Released at final key handover after defects check.
                </p>
              </div>
              <div className="pt-3 border-t border-[var(--vt-color-border-default,#E2E0EC)] text-right">
                <span className="text-base font-black text-[var(--vt-color-indigo-900,#261A66)]">{formatNaira(retentionAmount)}</span>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* ── ACCEPT PLAN MODAL ── */}
      {isAcceptModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="w-full max-w-md bg-white border border-[var(--vt-color-border-default,#E2E0EC)] rounded-2xl shadow-2xl p-6 flex flex-col gap-4 font-sans">
            <div className="flex items-center justify-between border-b pb-3 border-[var(--vt-color-border-default,#E2E0EC)]">
              <div>
                <h3 className="text-base font-black text-[var(--vt-color-indigo-900,#261A66)]">
                  Accept Building Plan
                </h3>
                <p className="text-xs text-[var(--vt-color-neutral-500,#7C7894)] mt-0.5">
                  Confirm plan lock and mobilize construction
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAcceptModalOpen(false)}
                className="w-8 h-8 rounded-lg bg-[var(--vt-color-neutral-100,#EFEEF5)] hover:bg-[var(--vt-color-neutral-200,#E2E0EC)] text-[var(--vt-color-neutral-600,#5E5A7D)] flex items-center justify-center transition-colors cursor-pointer"
              >
                <IconClose className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-[var(--vt-color-neutral-600,#5E5A7D)] leading-relaxed">
              By accepting, the proposed {project.stages.length} stages, dates, weights, and payment structure will <strong>lock together</strong> into Official Agreement Version 1.0. Future changes will require a formal Change Request.
            </p>

            <div className="p-3.5 rounded-xl bg-[var(--vt-color-green-50,#E9F6EC)] border border-[var(--vt-color-green-200,#A3D9B1)] text-xs text-[var(--vt-color-green-900,#0F331E)]">
              <span className="font-bold block">Next step after acceptance:</span>
              <span>The 10% mobilization deposit ({formatNaira(depositAmount)}) will fall due into your project escrow vault so the builder can start Stage 1.</span>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--vt-color-border-default,#E2E0EC)]">
              <button
                type="button"
                onClick={() => setIsAcceptModalOpen(false)}
                className="h-9 px-4 rounded-md bg-white border border-[var(--vt-color-border-default,#E2E0EC)] text-xs font-bold text-[var(--vt-color-neutral-600,#5E5A7D)] hover:bg-[var(--vt-color-neutral-50,#F7F7FA)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  handleAcceptPlan();
                  setIsAcceptModalOpen(false);
                }}
                className="h-9 px-4 rounded-md bg-[var(--vt-color-green-600,#248246)] hover:bg-[var(--vt-color-green-700,#1F6B3E)] text-white text-xs font-bold cursor-pointer shadow-2xs transition-colors inline-flex items-center gap-1.5"
              >
                <IconCheck className="w-4 h-4" />
                <span>Confirm & Lock Plan</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── REQUEST CHANGES MODAL ── */}
      {isChangeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="w-full max-w-md bg-white border border-[var(--vt-color-border-default,#E2E0EC)] rounded-2xl shadow-2xl p-6 flex flex-col gap-4 font-sans">
            <div className="flex items-center justify-between border-b pb-3 border-[var(--vt-color-border-default,#E2E0EC)]">
              <div>
                <h3 className="text-base font-black text-[var(--vt-color-orange-900,#722306)]">
                  Request Plan Changes
                </h3>
                <p className="text-xs text-[var(--vt-color-neutral-500,#7C7894)] mt-0.5">
                  Send comments back to {project.contractor.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsChangeModalOpen(false)}
                className="w-8 h-8 rounded-lg bg-[var(--vt-color-neutral-100,#EFEEF5)] hover:bg-[var(--vt-color-neutral-200,#E2E0EC)] text-[var(--vt-color-neutral-600,#5E5A7D)] flex items-center justify-center transition-colors cursor-pointer"
              >
                <IconClose className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-col gap-1.5 text-xs">
              <label htmlFor="plan-feedback" className="font-bold text-[var(--vt-color-indigo-900,#261A66)]">
                What changes are needed?
              </label>
              <textarea
                id="plan-feedback"
                rows={4}
                value={changeFeedback}
                onChange={(e) => setChangeFeedback(e.target.value)}
                placeholder="E.g., Please adjust the mobilization deposit to 5% and extend Stage 2 finish date by 10 days..."
                className="w-full p-2.5 rounded-lg bg-[var(--vt-color-neutral-50,#F7F7FA)] border border-[var(--vt-color-border-default,#E2E0EC)] text-xs text-[var(--vt-color-neutral-900,#191530)] focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-[var(--vt-color-orange-500,#EF5F18)]/20"
              />
              <span className="text-[10.5px] text-[var(--vt-color-neutral-400,#A3A0B8)]">
                The contractor will be notified to adjust dates/payments and send an updated proposal.
              </span>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--vt-color-border-default,#E2E0EC)]">
              <button
                type="button"
                onClick={() => setIsChangeModalOpen(false)}
                className="h-9 px-4 rounded-md bg-white border border-[var(--vt-color-border-default,#E2E0EC)] text-xs font-bold text-[var(--vt-color-neutral-600,#5E5A7D)] hover:bg-[var(--vt-color-neutral-50,#F7F7FA)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  handleRequestChanges();
                  setIsChangeModalOpen(false);
                }}
                disabled={!changeFeedback.trim()}
                className="h-9 px-4 rounded-md bg-[var(--vt-color-orange-500,#EF5F18)] hover:bg-[var(--vt-color-orange-600,#D84C0B)] disabled:opacity-50 text-white text-xs font-bold cursor-pointer shadow-2xs transition-colors"
              >
                Send Feedback to Builder
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── ORIGINATING BRIEF FULL DETAILS MODAL ── */}
      {isOriginatingBriefModalOpen && linkedBrief && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="w-full max-w-lg bg-white border border-[var(--vt-color-border-default,#E2E0EC)] rounded-2xl shadow-2xl overflow-hidden font-sans flex flex-col">
            <div className="p-5 bg-[var(--vt-color-indigo-900,#261A66)] text-white flex items-center justify-between">
              <div>
                <h3 className="text-base font-extrabold text-white truncate max-w-sm">
                  {linkedBrief.title}
                </h3>
                <p className="text-xs text-[var(--vt-color-indigo-200,#D5D2EF)] font-medium mt-0.5">
                  Originating Brief Ref: {linkedBrief.id.toUpperCase()} • Submitted {linkedBrief.dateSubmitted}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsOriginatingBriefModalOpen(false)}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-5 flex flex-col gap-4 text-xs font-sans max-h-[75vh] overflow-y-auto">
              <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-[var(--vt-color-neutral-50,#F7F7FA)] border border-[var(--vt-color-border-default,#E2E0EC)]">
                <div>
                  <span className="text-[10px] uppercase font-bold text-[var(--vt-color-neutral-400,#A3A0B8)] block">
                    Owner Requested Budget
                  </span>
                  <p className="text-sm font-extrabold text-[var(--vt-color-orange-600,#D84C0B)] mt-0.5">
                    {linkedBrief.estimatedBudget}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-[var(--vt-color-neutral-400,#A3A0B8)] block">
                    Proposed Contract Price
                  </span>
                  <p className="text-sm font-extrabold text-[var(--vt-color-green-700,#1F6B3E)] mt-0.5">
                    {formatNaira(project.contractValue)}
                  </p>
                </div>
              </div>

              <div>
                <span className="text-[10px] uppercase font-bold text-[var(--vt-color-neutral-400,#A3A0B8)] block mb-1">
                  Recipient Contractor
                </span>
                <p className="text-xs font-bold text-[var(--vt-color-indigo-900,#261A66)]">
                  {linkedBrief.companyName}
                </p>
              </div>

              <div>
                <span className="text-[10px] uppercase font-bold text-[var(--vt-color-neutral-400,#A3A0B8)] block mb-1">
                  Site Location
                </span>
                <p className="text-xs font-semibold text-[var(--vt-color-indigo-900,#261A66)]">
                  {linkedBrief.location}
                </p>
              </div>

              <div>
                <span className="text-[10px] uppercase font-bold text-[var(--vt-color-neutral-400,#A3A0B8)] block mb-1">
                  Owner Requested Scope
                </span>
                <p className="text-xs text-[var(--vt-color-neutral-600,#5E5A7D)] leading-relaxed bg-[var(--vt-color-neutral-50,#F7F7FA)] p-3 rounded-xl border border-[var(--vt-color-border-default,#E2E0EC)]">
                  {linkedBrief.description}
                </p>
              </div>

              {linkedBrief.contractorNotes && (
                <div>
                  <span className="text-[10px] uppercase font-bold text-[var(--vt-color-orange-600,#D84C0B)] block mb-1">
                    Contractor Scoping Note
                  </span>
                  <p className="text-xs text-[var(--vt-color-orange-950,#421202)] leading-relaxed bg-[var(--vt-color-orange-50,#FFF4EE)] p-3 rounded-xl border border-[var(--vt-color-orange-200,#FDCAA9)]">
                    {linkedBrief.contractorNotes}
                  </p>
                </div>
              )}
            </div>

            <div className="p-4 bg-[var(--vt-color-neutral-50,#F7F7FA)] border-t border-[var(--vt-color-border-default,#E2E0EC)] flex items-center justify-end font-sans">
              <button
                type="button"
                onClick={() => setIsOriginatingBriefModalOpen(false)}
                className="h-9 px-4 rounded-md bg-white border border-[var(--vt-color-border-default,#E2E0EC)] text-xs font-bold text-[var(--vt-color-neutral-600,#5E5A7D)] hover:bg-[var(--vt-color-neutral-50,#F7F7FA)] cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
