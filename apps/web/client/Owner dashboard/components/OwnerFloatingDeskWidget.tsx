"use client";

import React, { useState, useEffect } from "react";
import dynamic from "next/dynamic";
import {
  FLOATING_CHAT_OPEN_EVENT,
  readLastChatTarget,
  saveLastChatTarget,
  type FloatingChatTarget,
} from "../../../shared/floatingChatEvents";

const DraggableChatWindow = dynamic(
  () => import("./DraggableChatWindow").then((m) => m.DraggableChatWindow),
  { ssr: false }
);
import { getActiveProjects } from "../pages/projects dashboard/projectStore";
import {
  getOwnerSession,
  getContractorSession,
  readScopedCompanyAcceptedProjects,
} from "../../../shared/vantagedAuth";
import { DEMO_DIRECTOR_PROJECTS } from "../../../company/Director dashboard/data/directorData";

interface FloatingChatLauncherProps {
  role?: "owner" | "contractor";
}

function getDefaultTargetForRole(role: "owner" | "contractor"): FloatingChatTarget | null {
  const saved = readLastChatTarget(role);
  if (saved) return saved;

  if (role === "owner") {
    const projects = getActiveProjects();
    const first = projects[0];
    if (!first) return null;
    return {
      viewerRole: "owner",
      projectId: first.id,
      projectName: first.title,
      projectLocation: first.location,
      counterpartyName: first.contractor.name,
      counterpartySubtitle: "Verified Construction Firm",
      contractorName: first.contractor.name,
      contractorCompany: first.contractor.name,
      ownerId: getOwnerSession()?.userId,
    };
  }

  // Company side
  const isDemo =
    typeof window !== "undefined" &&
    localStorage.getItem("vantaged_director_demo_mode") === "true";

  if (isDemo) {
    const first = DEMO_DIRECTOR_PROJECTS[0];
    if (!first) return null;
    return {
      viewerRole: "contractor",
      projectId: first.id,
      projectName: first.name,
      projectLocation: first.location,
      counterpartyName: first.clientName || "Project Client",
      counterpartySubtitle: "Project Client",
      companyId: getContractorSession()?.userId,
    };
  }

  const accepted = readScopedCompanyAcceptedProjects();
  const first = accepted[0];
  if (!first) return null;
  return {
    viewerRole: "contractor",
    projectId: first.id,
    projectName: first.title,
    projectLocation: first.location || "Nigeria",
    counterpartyName: first.ownerName || "Project Client",
    counterpartySubtitle: "Project Client",
    ownerId: (first as { ownerId?: string }).ownerId,
    companyId: getContractorSession()?.userId,
  };
}

export function OwnerFloatingDeskWidget({ role = "owner" }: FloatingChatLauncherProps) {
  const [activeTarget, setActiveTarget] = useState<FloatingChatTarget | null>(null);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);

  // Listen for project chat open requests dispatched from Quick Actions
  useEffect(() => {
    const handleOpenEvent = (e: Event) => {
      const detail = (e as CustomEvent<FloatingChatTarget>).detail;
      if (!detail || detail.viewerRole !== role) return;
      setActiveTarget(detail);
      setIsChatOpen(true);
      setIsMinimized(false);
    };

    window.addEventListener(FLOATING_CHAT_OPEN_EVENT, handleOpenEvent);
    return () => {
      window.removeEventListener(FLOATING_CHAT_OPEN_EVENT, handleOpenEvent);
    };
  }, [role]);

  const handleToggleFloatingButton = () => {
    // If open and visible, minimize it
    if (isChatOpen && !isMinimized) {
      setIsMinimized(true);
      return;
    }

    // If minimized, restore immediately with current project
    if (isChatOpen && isMinimized) {
      setIsMinimized(false);
      return;
    }

    // If closed, re-open directly with the current/last selected project (without prompting!)
    const target = activeTarget || getDefaultTargetForRole(role);
    if (target) {
      saveLastChatTarget(target);
      setActiveTarget(target);
      setIsChatOpen(true);
      setIsMinimized(false);
    }
  };

  const isWindowVisible = isChatOpen && !isMinimized;

  return (
    <>
      {/* Movable Live Chat Window (lazy-loaded only when opened) */}
      {isChatOpen && (
        <DraggableChatWindow
          isOpen={isChatOpen}
          onClose={() => {
            setIsChatOpen(false);
            setIsMinimized(false);
          }}
          isMinimized={isMinimized}
          onMinimizedChange={setIsMinimized}
          viewerRole={role}
          projectId={activeTarget?.projectId}
          projectName={activeTarget?.projectName}
          projectLocation={activeTarget?.projectLocation}
          counterpartyName={activeTarget?.counterpartyName}
          counterpartySubtitle={activeTarget?.counterpartySubtitle}
          contractorName={activeTarget?.contractorName}
          contractorCompany={activeTarget?.contractorCompany}
          ownerId={activeTarget?.ownerId}
          companyId={activeTarget?.companyId}
        />
      )}

      {/* Sleek Circular Floating Chat Icon Button (Bottom-Right) */}
      <div
        style={{ fontFamily: "'Outfit', var(--vt-font-sans), sans-serif" }}
        className="fixed bottom-16 sm:bottom-5 right-4 sm:right-5 z-[90] select-none"
      >
        <button
          type="button"
          onClick={handleToggleFloatingButton}
          aria-label={
            isWindowVisible
              ? "Minimize project chat"
              : activeTarget
              ? `Open chat for ${activeTarget.projectName}`
              : "Open project chat"
          }
          title={
            isWindowVisible
              ? "Minimize chat"
              : activeTarget
              ? `Chat · ${activeTarget.projectName}`
              : "Open project chat"
          }
          className="relative w-13 h-13 rounded-full bg-[var(--vt-color-orange-500,#EF5F18)] hover:bg-[var(--vt-color-orange-600,#D84C0B)] active:scale-95 text-white shadow-[0_10px_28px_rgba(239,95,24,0.42)] hover:shadow-[0_14px_34px_rgba(239,95,24,0.52)] flex items-center justify-center transition-all cursor-pointer"
        >
          {/* Live status dot */}
          <span className="absolute top-0.5 right-0.5 flex h-3 w-3">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75" />
            <span className="relative inline-flex rounded-full h-3 w-3 bg-[#2BB259] border-2 border-[#EF5F18]" />
          </span>

          <svg
            className="w-6 h-6"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          </svg>
        </button>
      </div>
    </>
  );
}
