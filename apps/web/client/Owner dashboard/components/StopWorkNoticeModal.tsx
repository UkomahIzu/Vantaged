"use client";

import React, { useState, useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ProjectItem } from "./ProjectFolderCard";
import { getActiveProjects } from "../pages/projects dashboard/projectStore";
import { useDemoMode } from "../hooks/useDemoMode";
import {
  CONTRACTOR_SYNC_EVENT,
  SHARED_SYNC_EVENT,
  pushCompanyLiveNotification,
} from "../../../shared/vantagedSyncBridge";

const STOP_WORK_REASONS = [
  "Safety Hazard on Site",
  "Unapproved Materials / Deviation",
  "Structural Quality Defect",
  "Unauthorized Scope Change",
  "Escrow / Milestone Dispute",
] as const;

interface StopWorkNoticeModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultProjectId?: string;
}

export function StopWorkNoticeModal({
  isOpen,
  onClose,
  defaultProjectId,
}: StopWorkNoticeModalProps) {
  const router = useRouter();
  const { isDemoMode } = useDemoMode();
  const [activeProjects, setActiveProjects] = useState<ProjectItem[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>(defaultProjectId || "");
  const [reason, setReason] = useState<string>(STOP_WORK_REASONS[0]);
  const [notes, setNotes] = useState("");
  const [issuedProject, setIssuedProject] = useState<ProjectItem | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const syncProjects = () => {
      if (typeof window === "undefined") return;
      const projects = getActiveProjects();
      setActiveProjects(projects);
      setSelectedProjectId((prev) => {
        if (defaultProjectId && projects.some((p) => p.id === defaultProjectId)) {
          return defaultProjectId;
        }
        if (prev && projects.some((p) => p.id === prev)) {
          return prev;
        }
        return projects[0]?.id || "";
      });
    };

    syncProjects();
    window.addEventListener(SHARED_SYNC_EVENT, syncProjects);
    window.addEventListener(CONTRACTOR_SYNC_EVENT, syncProjects);
    window.addEventListener("vantaged_demo_toggle", syncProjects);
    window.addEventListener("storage", syncProjects);
    return () => {
      window.removeEventListener(SHARED_SYNC_EVENT, syncProjects);
      window.removeEventListener(CONTRACTOR_SYNC_EVENT, syncProjects);
      window.removeEventListener("vantaged_demo_toggle", syncProjects);
      window.removeEventListener("storage", syncProjects);
    };
  }, [isOpen, isDemoMode, defaultProjectId]);

  const selectedProject = useMemo(
    () => activeProjects.find((p) => p.id === selectedProjectId) || activeProjects[0] || null,
    [activeProjects, selectedProjectId]
  );

  const handleClose = () => {
    setIssuedProject(null);
    setNotes("");
    setReason(STOP_WORK_REASONS[0]);
    onClose();
  };

  const handleIssueStopWork = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProject) return;

    const timestamp = new Date().toLocaleString("en-NG", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });

    const summary =
      notes.trim() ||
      `Formal Stop-Work Notice issued by property owner due to: ${reason}. All site activity must pause pending formal inspection.`;

    // Sync to Owner Disputes & Company Project Issues
    if (typeof window !== "undefined") {
      try {
        const disputeId = `SWN-${Date.now().toString().slice(-5)}`;
        const ownerDisputesKey = `vantaged_disputes_${selectedProject.id}`;
        const existingOwner = JSON.parse(localStorage.getItem(ownerDisputesKey) || "[]");
        const nextOwner = [
          {
            id: disputeId,
            title: `Stop-Work Notice: ${reason}`,
            category: "Stop-Work Directive",
            severity: "Critical",
            status: "Active Hold",
            createdAt: timestamp,
            description: summary,
            stageTitle: selectedProject.status || "Active Stage",
          },
          ...(Array.isArray(existingOwner) ? existingOwner : []),
        ];
        localStorage.setItem(ownerDisputesKey, JSON.stringify(nextOwner));

        const companyIssuesKey = `vantaged_cproj_issues_${selectedProject.id}`;
        const existingCompany = JSON.parse(localStorage.getItem(companyIssuesKey) || "[]");
        const nextCompany = [
          {
            id: disputeId,
            title: `Stop-Work Notice: ${reason}`,
            category: "Stop-Work Directive",
            severity: "High",
            status: "Open",
            raisedBy: "Client (Owner)",
            date: timestamp,
            description: summary,
          },
          ...(Array.isArray(existingCompany) ? existingCompany : []),
        ];
        localStorage.setItem(companyIssuesKey, JSON.stringify(nextCompany));

        pushCompanyLiveNotification({
          projectId: selectedProject.id,
          projectTitle: selectedProject.title,
          title: `Stop-Work Notice Issued — ${selectedProject.title}`,
          description: `${reason}. ${summary}`,
          category: "site",
          href: `/contractor/projects/${selectedProject.id}/disputes`,
        });

        window.dispatchEvent(new Event(SHARED_SYNC_EVENT));
        window.dispatchEvent(new Event(CONTRACTOR_SYNC_EVENT));
      } catch {
        // ignore storage errors
      }
    }

    setIssuedProject(selectedProject);
  };

  if (!isOpen || typeof document === "undefined") return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      style={{ fontFamily: "'Outfit', var(--vt-font-sans), sans-serif" }}
      className="fixed inset-0 z-[120] flex items-center justify-center p-3 sm:p-4 bg-black/50 backdrop-blur-xs select-none font-sans animate-in fade-in duration-150"
      onClick={handleClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ fontFamily: "'Outfit', var(--vt-font-sans), sans-serif" }}
        className="w-full max-w-xl max-h-[90vh] bg-white border border-[var(--vt-color-border-default,#E2E0EC)] rounded-2xl shadow-2xl flex flex-col overflow-hidden animate-in zoom-in-95 duration-150"
      >
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-[var(--vt-color-border-default,#E2E0EC)] flex items-center justify-between gap-3 bg-[#FFF5F5]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#FFE4E6] text-[#BE123C] border border-[#FECDD3] flex items-center justify-center shrink-0">
              <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <polygon points="7.86 2 16.14 2 22 7.86 22 16.14 16.14 22 7.86 22 2 16.14 2 7.86 7.86 2" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-[#881337] tracking-tight">
                Issue Stop-Work Notice
              </h2>
              <p className="text-xs text-[#9F1239]/80">
                Select the project site to pause construction pending inspection
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            title="Close"
            className="w-8 h-8 rounded-lg bg-white hover:bg-[#FFE4E6] border border-[#FECDD3] text-[#9F1239] flex items-center justify-center transition-colors cursor-pointer"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 text-xs">
          {issuedProject ? (
            <div className="py-4 flex flex-col items-center text-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-[#FFE4E6] border border-[#FECDD3] text-[#BE123C] flex items-center justify-center">
                <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                  <line x1="12" y1="8" x2="12" y2="12" />
                  <line x1="12" y1="16" x2="12.01" y2="16" />
                </svg>
              </div>
              <h3 className="text-base font-extrabold text-[var(--vt-color-indigo-900,#261A66)]">
                Stop-Work Notice Logged &amp; Dispatched
              </h3>
              <p className="text-xs text-[var(--vt-color-neutral-600,#5E5A7D)] max-w-sm leading-relaxed">
                A formal stop-work directive for <strong>{issuedProject.title}</strong> ({reason}) has been logged and sent to{" "}
                <strong>{issuedProject.contractor.name}</strong>.
              </p>

              <div className="flex items-center gap-2.5 mt-2">
                <button
                  type="button"
                  onClick={() => {
                    const id = issuedProject.id;
                    handleClose();
                    router.push(`/owner/projects/${id}/disputes`);
                  }}
                  className="h-9 px-4 rounded-xl bg-[var(--vt-color-indigo-900,#261A66)] hover:bg-[var(--vt-color-indigo-950,#191142)] text-white text-xs font-bold cursor-pointer"
                >
                  Open Project Disputes
                </button>
                <button
                  type="button"
                  onClick={handleClose}
                  className="h-9 px-4 rounded-xl bg-[var(--vt-color-neutral-100,#EFEEF5)] hover:bg-[var(--vt-color-neutral-200,#E2E0EC)] text-[var(--vt-color-indigo-900,#261A66)] text-xs font-bold cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleIssueStopWork} className="flex flex-col gap-4">
              {/* 1. Project Picker Grid */}
              <div>
                <label className="block text-xs font-bold text-[var(--vt-color-indigo-900,#261A66)] mb-2">
                  1. Which project do you want to issue a stop-work notice for?
                </label>

                {activeProjects.length === 0 ? (
                  <div className="p-6 rounded-xl border border-dashed border-[var(--vt-color-border-default,#E2E0EC)] bg-[var(--vt-color-neutral-50,#F7F7FA)] text-center flex flex-col items-center gap-2">
                    <p className="font-bold text-xs text-[var(--vt-color-indigo-900,#261A66)]">
                      No Active Projects Yet
                    </p>
                    <p className="text-[11px] text-[var(--vt-color-neutral-500,#7C7894)] max-w-xs leading-relaxed">
                      Stop-work notices can be issued once you have an active building project with a contractor.
                    </p>
                    <Link
                      href="/owner/find-companies"
                      onClick={handleClose}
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
                              ? "bg-[#FFF1F2] border-[#E11D48] shadow-2xs"
                              : "bg-white hover:bg-[var(--vt-color-neutral-50,#F7F7FA)] border-[var(--vt-color-border-default,#E2E0EC)]"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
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
                                  ? "bg-[#E11D48] border-[#E11D48] text-white"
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

              {/* 2. Reason */}
              <div>
                <label className="block text-xs font-bold text-[var(--vt-color-indigo-900,#261A66)] mb-1.5">
                  2. Reason for Stop-Work Directive
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {STOP_WORK_REASONS.map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setReason(r)}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer ${
                        reason === r
                          ? "bg-[#BE123C] text-white border-[#BE123C]"
                          : "bg-white text-[var(--vt-color-neutral-600,#5E5A7D)] border-[var(--vt-color-border-default,#E2E0EC)] hover:border-[#FDA4AF]"
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>

              {/* 3. Details */}
              <div>
                <label className="block text-xs font-bold text-[var(--vt-color-indigo-900,#261A66)] mb-1.5">
                  3. Inspection Notes / Directive Details (Optional)
                </label>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Describe the issue observed on site and what must be rectified before work resumes..."
                  className="w-full p-3 rounded-xl bg-white border border-[var(--vt-color-border-default,#E2E0EC)] focus:border-[#E11D48] text-xs text-[var(--vt-color-indigo-900,#261A66)] outline-none resize-none"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-[var(--vt-color-neutral-100,#EFEEF5)]">
                <button
                  type="button"
                  onClick={handleClose}
                  className="h-9 px-4 rounded-xl bg-white hover:bg-[var(--vt-color-neutral-50,#F7F7FA)] border border-[var(--vt-color-border-default,#E2E0EC)] text-[var(--vt-color-neutral-600,#5E5A7D)] text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!selectedProject}
                  className="h-9 px-5 rounded-xl bg-[#BE123C] hover:bg-[#9F1239] disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold transition-all cursor-pointer shadow-sm"
                >
                  Issue Stop-Work Notice
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
