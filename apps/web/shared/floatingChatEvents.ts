"use client";

export interface FloatingChatTarget {
  viewerRole: "owner" | "contractor";
  projectId: string;
  projectName: string;
  projectLocation?: string;
  counterpartyName: string;
  counterpartySubtitle?: string;
  contractorName?: string;
  contractorCompany?: string;
  companyId?: string;
  ownerId?: string;
}

export const FLOATING_CHAT_OPEN_EVENT = "vantaged_floating_chat_open";

function getLastChatStorageKey(role: "owner" | "contractor"): string {
  return `vantaged_last_chat_target_${role}`;
}

export function saveLastChatTarget(target: FloatingChatTarget): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(
      getLastChatStorageKey(target.viewerRole),
      JSON.stringify(target)
    );
  } catch {
    // ignore storage errors
  }
}

export function readLastChatTarget(
  role: "owner" | "contractor"
): FloatingChatTarget | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(getLastChatStorageKey(role));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.projectId && parsed.projectName) {
      return { ...parsed, viewerRole: role };
    }
  } catch {
    // ignore
  }
  return null;
}

export function openFloatingProjectChat(target: FloatingChatTarget): void {
  saveLastChatTarget(target);
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent(FLOATING_CHAT_OPEN_EVENT, { detail: target })
    );
  }
}
