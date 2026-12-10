"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import {
  readSharedConversations,
  saveSharedConversations,
  ensureProjectConversation,
  appendSharedMessage,
  markConversationRead,
  normalizeCanonicalProjectId,
  SHARED_SYNC_EVENT,
  type SharedChatMessage,
  type SharedConversationThread,
} from "../../../shared/vantagedSyncBridge";
import { uploadFileToVantagedStorage } from "../../../shared/vantagedMedia";
import { getOwnerSession, getContractorSession } from "../../../shared/vantagedAuth";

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
    localStorage.setItem(getLastChatStorageKey(target.viewerRole), JSON.stringify(target));
  } catch {
    // ignore storage errors
  }
}

export function readLastChatTarget(role: "owner" | "contractor"): FloatingChatTarget | null {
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
    window.dispatchEvent(new CustomEvent(FLOATING_CHAT_OPEN_EVENT, { detail: target }));
  }
}

export interface ChatMessage {
  id: string;
  sender: "owner" | "contractor" | "system";
  senderName?: string;
  text: string;
  timestamp: string;
  attachment?: {
    type: "image" | "file";
    name: string;
    url?: string;
  };
}

export interface DraggableChatWindowProps {
  isOpen: boolean;
  onClose: () => void;
  isMinimized?: boolean;
  onMinimizedChange?: (minimized: boolean) => void;
  viewerRole?: "owner" | "contractor";
  projectId?: string;
  projectName?: string;
  projectLocation?: string;
  contractorName?: string;
  contractorCompany?: string;
  counterpartyName?: string;
  counterpartySubtitle?: string;
  companyId?: string;
  ownerId?: string;
}

function getInitials(name: string): string {
  const parts = name
    .replace(/^(Engr\.|Arc\.|Dr\.|Mr\.|Mrs\.|Ms\.)\s+/i, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "VT";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function mergeThreadMessages(
  localMsgs: SharedChatMessage[] = [],
  serverMsgs: SharedChatMessage[] = []
): SharedChatMessage[] {
  const byId = new Map<string, SharedChatMessage>();
  for (const m of serverMsgs) {
    if (m?.id) byId.set(m.id, m);
  }
  for (const m of localMsgs) {
    if (m?.id && !byId.has(m.id)) {
      byId.set(m.id, m);
    }
  }
  // Preserve chronological order: server messages first, then any unsynced local messages
  const serverIds = new Set(serverMsgs.map((m) => m?.id));
  const localOnly = localMsgs.filter((m) => m?.id && !serverIds.has(m.id));
  return [...serverMsgs, ...localOnly];
}

export function DraggableChatWindow({
  isOpen,
  onClose,
  isMinimized: controlledMinimized,
  onMinimizedChange,
  viewerRole = "owner",
  projectId,
  projectName = "Building Project",
  projectLocation,
  contractorName,
  contractorCompany,
  counterpartyName,
  counterpartySubtitle,
  companyId,
  ownerId,
}: DraggableChatWindowProps) {
  const isCompanyView = viewerRole === "contractor";

  const resolvedCounterpartyName =
    counterpartyName ||
    (isCompanyView ? "Project Client" : contractorCompany || contractorName || "Building Contractor");

  const resolvedCounterpartySubtitle =
    counterpartySubtitle ||
    (isCompanyView
      ? "Building Client"
      : contractorName && contractorCompany && contractorName !== contractorCompany
      ? `${contractorName} · ${contractorCompany}`
      : "Verified Construction Firm");

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState("");
  const [internalMinimized, setInternalMinimized] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);
  const [mounted, setMounted] = useState(false);

  const isMinimized = controlledMinimized !== undefined ? controlledMinimized : internalMinimized;
  const setIsMinimized = (val: boolean) => {
    if (onMinimizedChange) {
      onMinimizedChange(val);
    } else {
      setInternalMinimized(val);
    }
  };

  // Position & Size state
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [size, setSize] = useState({ width: 410, height: 575 });
  const [isInitialized, setIsInitialized] = useState(false);

  // Drag & Resize Refs
  const isDraggingRef = useRef(false);
  const dragStartRef = useRef({ mouseX: 0, mouseY: 0, startX: 0, startY: 0 });
  const isResizingRef = useRef(false);
  const resizeStartRef = useRef({ mouseX: 0, mouseY: 0, startW: 0, startH: 0 });

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const lastLoadedSignatureRef = useRef<string>("");

  useEffect(() => {
    setMounted(true);
  }, []);

  const loadThread = useCallback(() => {
    if (!projectId) {
      setMessages([]);
      return;
    }
    const canonicalId = normalizeCanonicalProjectId(projectId);
    const convs = readSharedConversations();
    const match = convs.find(
      (c) =>
        normalizeCanonicalProjectId(c.projectId) === canonicalId ||
        c.id === `conv-${canonicalId}`
    );

    if (match && Array.isArray(match.messages) && match.messages.length > 0) {
      const mapped: ChatMessage[] = match.messages.map((m: SharedChatMessage) => ({
        id: m.id,
        sender: m.sender,
        senderName: m.senderName,
        text: m.text,
        timestamp: m.timestamp,
      }));
      const sig = mapped.map((m) => m.id).join("|");
      if (sig !== lastLoadedSignatureRef.current) {
        lastLoadedSignatureRef.current = sig;
        setMessages(mapped);
      }

      // Only mark read when there are actually unread messages for this viewer!
      const unread =
        viewerRole === "owner" ? match.ownerUnreadCount : match.contractorUnreadCount;
      if (unread > 0) {
        markConversationRead(match.id, viewerRole);
      }
    } else if (lastLoadedSignatureRef.current !== "") {
      lastLoadedSignatureRef.current = "";
      setMessages([]);
    }
  }, [projectId, viewerRole]);

  // Live two-way sync with shared conversation bridge + non-destructive server polling
  useEffect(() => {
    if (!isOpen || isMinimized || !projectId) return;
    lastLoadedSignatureRef.current = "";
    loadThread();

    const syncFromServer = async () => {
      if (typeof document !== "undefined" && document.hidden) return;
      try {
        const res = await fetch("/api/conversations", { cache: "no-store" });
        if (!res.ok) return;
        const json = await res.json();
        if (!json?.success || !Array.isArray(json.data)) return;

        const serverThreads = json.data as SharedConversationThread[];
        const localThreads = readSharedConversations(false);

        // Merge server + local threads without ever dropping unsynced local messages
        const mergedMap = new Map<string, SharedConversationThread>();
        for (const st of serverThreads) {
          mergedMap.set(st.id, st);
        }
        for (const lt of localThreads) {
          const existing = mergedMap.get(lt.id);
          if (!existing) {
            mergedMap.set(lt.id, lt);
          } else {
            const combinedMsgs = mergeThreadMessages(lt.messages, existing.messages);
            const last = combinedMsgs[combinedMsgs.length - 1];
            mergedMap.set(lt.id, {
              ...existing,
              messages: combinedMsgs,
              lastMessage: last?.text || existing.lastMessage,
              lastMessageTime: last?.timestamp || existing.lastMessageTime,
            });
          }
        }

        const mergedList = Array.from(mergedMap.values());
        const prevSig = localThreads
          .map((t) => `${t.id}:${t.messages?.length || 0}:${t.ownerUnreadCount}:${t.contractorUnreadCount}`)
          .sort()
          .join(";");
        const nextSig = mergedList
          .map((t) => `${t.id}:${t.messages?.length || 0}:${t.ownerUnreadCount}:${t.contractorUnreadCount}`)
          .sort()
          .join(";");

        if (prevSig !== nextSig) {
          saveSharedConversations(mergedList);
          loadThread();
        }
      } catch {
        // ignore transient network error
      }
    };

    syncFromServer();
    const poll = setInterval(syncFromServer, 6000);

    const onSync = () => loadThread();
    window.addEventListener(SHARED_SYNC_EVENT, onSync);
    window.addEventListener("storage", onSync);
    return () => {
      clearInterval(poll);
      window.removeEventListener(SHARED_SYNC_EVENT, onSync);
      window.removeEventListener("storage", onSync);
    };
  }, [isOpen, isMinimized, projectId, loadThread]);

  // Initialize default bottom-right position on open
  useEffect(() => {
    if (isOpen && !isInitialized && typeof window !== "undefined") {
      const defaultW = Math.min(410, window.innerWidth - 32);
      const defaultH = Math.min(575, window.innerHeight - 96);
      setSize({ width: defaultW, height: defaultH });
      setPosition({
        x: Math.max(16, window.innerWidth - defaultW - 28),
        y: Math.max(24, window.innerHeight - defaultH - 86),
      });
      setIsInitialized(true);
    }
  }, [isOpen, isInitialized]);

  // Keep inside viewport on window resize
  useEffect(() => {
    if (!isOpen || typeof window === "undefined") return;
    const handleResize = () => {
      setPosition((prev) => ({
        x: Math.max(12, Math.min(prev.x, window.innerWidth - 320)),
        y: Math.max(12, Math.min(prev.y, window.innerHeight - 100)),
      }));
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [isOpen]);

  // Auto-scroll to bottom
  useEffect(() => {
    if (!isMinimized && isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isMinimized, isOpen]);

  // Dragging logic
  const handleDragStart = (e: React.MouseEvent) => {
    if (isMaximized) return;
    if ((e.target as HTMLElement).closest("button") || (e.target as HTMLElement).closest("a")) {
      return;
    }

    isDraggingRef.current = true;
    dragStartRef.current = {
      mouseX: e.clientX,
      mouseY: e.clientY,
      startX: position.x,
      startY: position.y,
    };

    const handleMouseMove = (moveEvent: MouseEvent) => {
      if (!isDraggingRef.current) return;
      const dx = moveEvent.clientX - dragStartRef.current.mouseX;
      const dy = moveEvent.clientY - dragStartRef.current.mouseY;

      const maxX = window.innerWidth - (isMinimized ? 290 : size.width) - 10;
      const maxY = window.innerHeight - 64;

      setPosition({
        x: Math.max(10, Math.min(dragStartRef.current.startX + dx, maxX)),
        y: Math.max(10, Math.min(dragStartRef.current.startY + dy, maxY)),
      });
    };

    const handleMouseUp = () => {
      isDraggingRef.current = false;
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
  };

  // Resizing logic
  const handleResizeStart = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isMaximized || isMinimized) return;

    isResizingRef.current = true;
    resizeStartRef.current = {
      mouseX: e.clientX,
      mouseY: e.clientY,
      startW: size.width,
      startH: size.height,
    };

    const handleMouseMove = (moveEvent: MouseEvent) => {
      if (!isResizingRef.current) return;
      const dw = moveEvent.clientX - resizeStartRef.current.mouseX;
      const dh = moveEvent.clientY - resizeStartRef.current.mouseY;

      setSize({
        width: Math.max(340, Math.min(resizeStartRef.current.startW + dw, window.innerWidth - position.x - 16)),
        height: Math.max(420, Math.min(resizeStartRef.current.startH + dh, window.innerHeight - position.y - 16)),
      });
    };

    const handleMouseUp = () => {
      isResizingRef.current = false;
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
  };

  const dispatchMessage = (text: string, attachment?: ChatMessage["attachment"]) => {
    const trimmed = text.trim();
    if (!trimmed && !attachment) return;

    const ownerSession = getOwnerSession();
    const contractorSession = getContractorSession();

    const senderName = isCompanyView
      ? contractorSession?.companyName || contractorSession?.fullName || "Project Contractor"
      : ownerSession?.fullName || "Client";

    setInputText("");

    if (projectId) {
      const thread = ensureProjectConversation({
        projectId,
        projectTitle: projectName,
        ownerId: isCompanyView ? ownerId : ownerSession?.userId || ownerId,
        ownerName: isCompanyView
          ? resolvedCounterpartyName
          : ownerSession?.fullName || "Client",
        companyId: isCompanyView ? contractorSession?.userId || companyId : companyId,
        contractorName: isCompanyView
          ? contractorSession?.fullName || contractorSession?.companyName || "Project Director"
          : contractorName || resolvedCounterpartyName,
        contractorCompany: isCompanyView
          ? contractorSession?.companyName || contractorSession?.fullName || "Construction Firm"
          : contractorCompany || resolvedCounterpartyName,
      });

      appendSharedMessage({
        conversationId: thread.id,
        sender: viewerRole,
        senderName,
        text: trimmed || (attachment ? `Shared attachment: ${attachment.name}` : ""),
      });

      // Immediately refresh UI from the updated shared store
      loadThread();
    }
  };

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    dispatchMessage(inputText);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const isImage = file.type.startsWith("image/");
    const uploaded = await uploadFileToVantagedStorage(file, {
      bucket: "chat",
      projectId: projectId || undefined,
    });
    const attachment: ChatMessage["attachment"] = {
      type: isImage ? "image" : "file",
      name: file.name,
      url: uploaded.ok ? uploaded.viewUrl : undefined,
    };
    dispatchMessage(
      isImage ? `Shared photo: ${file.name}` : `Attached document: ${file.name}`,
      attachment
    );
    e.target.value = "";
  };

  const quickReplies = isCompanyView
    ? ["Site photos uploaded", "Stage ready for review", "Let's schedule a walkthrough"]
    : ["Share today's site photos", "Any material updates?", "Confirm next inspection"];

  if (!isOpen || !mounted) return null;

  /* ── Minimized State: hidden when controlled by the bottom-right floating chat icon button ── */
  if (isMinimized) {
    if (onMinimizedChange) {
      return null;
    }
    return createPortal(
      <div
        onMouseDown={handleDragStart}
        style={{
          left: `${position.x}px`,
          top: `${Math.min(position.y, typeof window !== "undefined" ? window.innerHeight - 74 : position.y)}px`,
          fontFamily: "'Outfit', var(--vt-font-sans), sans-serif",
        }}
        className="fixed z-[99999] w-[290px] bg-[#1E1454] text-white rounded-2xl shadow-2xl border border-white/15 px-3.5 py-2.5 flex items-center justify-between gap-2.5 cursor-grab active:cursor-grabbing select-none"
      >
        <div
          className="flex items-center gap-2.5 min-w-0 cursor-pointer flex-1"
          onClick={() => setIsMinimized(false)}
        >
          <div className="relative w-9 h-9 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center text-xs font-extrabold text-white shrink-0">
            {getInitials(resolvedCounterpartyName)}
            <span className="w-2.5 h-2.5 rounded-full bg-[#2BB259] border-2 border-[#1E1454] absolute -bottom-0.5 -right-0.5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-extrabold text-white truncate leading-tight">
              {resolvedCounterpartyName}
            </p>
            <p className="text-[10.5px] text-white/70 truncate mt-0.5">{projectName}</p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setIsMinimized(false)}
            title="Expand chat"
            className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <polyline points="18 15 12 9 6 15" />
            </svg>
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Close chat"
            className="w-7 h-7 rounded-lg bg-white/10 hover:bg-[#E11D48]/80 text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
      </div>,
      document.body
    );
  }

  /* ── Full Draggable & Resizable Window ── */
  const containerStyle: React.CSSProperties = isMaximized
    ? {
        left: "50%",
        top: "50%",
        transform: "translate(-50%, -50%)",
        width: "min(760px, 92vw)",
        height: "min(720px, 88vh)",
        fontFamily: "'Outfit', var(--vt-font-sans), sans-serif",
      }
    : {
        left: `${position.x}px`,
        top: `${position.y}px`,
        width: `${size.width}px`,
        height: `${size.height}px`,
        fontFamily: "'Outfit', var(--vt-font-sans), sans-serif",
      };

  return createPortal(
    <div
      style={containerStyle}
      className="fixed z-[99999] bg-white rounded-3xl shadow-[0_24px_70px_-15px_rgba(23,15,66,0.38)] border border-[#E2E0EC] flex flex-col overflow-hidden select-none animate-in fade-in zoom-in-95 duration-150"
    >
      {/* ── Draggable Indigo Header ── */}
      <div
        onMouseDown={handleDragStart}
        className={`px-4 py-3.5 bg-gradient-to-r from-[#1A114A] via-[#261A66] to-[#342480] text-white flex items-center justify-between gap-3 shrink-0 ${
          !isMaximized ? "cursor-grab active:cursor-grabbing" : ""
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="relative w-10 h-10 rounded-2xl bg-white/12 border border-white/20 flex items-center justify-center text-sm font-extrabold text-white shrink-0 shadow-inner">
            {getInitials(resolvedCounterpartyName)}
            <span className="w-2.5 h-2.5 rounded-full bg-[#2BB259] border-2 border-[#261A66] absolute -bottom-0.5 -right-0.5" />
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h3 className="text-sm font-extrabold text-white truncate leading-tight">
                {resolvedCounterpartyName}
              </h3>
              <span className="px-1.5 py-0.5 rounded-md bg-[#EF5F18] text-white text-[9.5px] font-extrabold uppercase tracking-wider shrink-0">
                {isCompanyView ? "Client" : "Builder"}
              </span>
            </div>
            <p className="text-[11px] text-white/75 truncate mt-0.5">
              {resolvedCounterpartySubtitle}
            </p>
          </div>
        </div>

        {/* Window Controls (Minimize, Expand, Close — no external full-chat link) */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setIsMinimized(true)}
            title="Minimize"
            className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
          </button>

          <button
            type="button"
            onClick={() => setIsMaximized((prev) => !prev)}
            title={isMaximized ? "Restore size" : "Expand window"}
            className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            {isMaximized ? (
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3">
                <polyline points="4 14 10 14 10 20" />
                <polyline points="20 10 14 10 14 4" />
                <line x1="14" y1="10" x2="21" y2="3" />
                <line x1="3" y1="21" x2="10" y2="14" />
              </svg>
            ) : (
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3">
                <polyline points="15 3 21 3 21 9" />
                <polyline points="9 21 3 21 3 15" />
                <line x1="21" y1="3" x2="14" y2="10" />
                <line x1="3" y1="21" x2="10" y2="14" />
              </svg>
            )}
          </button>

          <button
            type="button"
            onClick={onClose}
            title="Close"
            className="w-7 h-7 rounded-lg bg-white/10 hover:bg-[#E11D48]/85 text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
      </div>

      {/* ── Project Context Sub-bar ── */}
      <div className="px-4 py-2 bg-[#F7F7FA] border-b border-[#E2E0EC] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-2 h-2 rounded-full bg-[#EF5F18] shrink-0" />
          <div className="min-w-0">
            <p className="text-[11.5px] font-bold text-[#261A66] truncate">{projectName}</p>
            {projectLocation && (
              <p className="text-[10px] text-[#7C7894] truncate">{projectLocation}</p>
            )}
          </div>
        </div>

        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#E9F6EC] border border-[#BCE5C8] text-[10px] font-bold text-[#1F6B3E] shrink-0">
          <svg className="w-2.5 h-2.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
          </svg>
          <span>Live Sync</span>
        </span>
      </div>

      {/* ── Message Feed ── */}
      <div className="flex-1 overflow-y-auto px-4 py-4 flex flex-col gap-3 bg-[#FAFAFD] select-text">
        {messages.length === 0 ? (
          <div className="my-auto py-8 px-4 text-center flex flex-col items-center gap-2.5">
            <div className="w-12 h-12 rounded-2xl bg-[#FFF4EE] border border-[#FDCAA9] text-[#EF5F18] flex items-center justify-center">
              <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              </svg>
            </div>
            <p className="text-xs font-extrabold text-[#261A66]">
              Start chatting with {resolvedCounterpartyName}
            </p>
            <p className="text-[11px] text-[#7C7894] max-w-[260px] leading-relaxed">
              Messages sent here sync immediately across Vantaged Web and Mobile for{" "}
              <strong className="text-[#261A66]">{projectName}</strong>.
            </p>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-center my-0.5">
              <span className="px-2.5 py-0.5 rounded-full bg-white border border-[#E2E0EC] text-[10px] font-bold text-[#7C7894]">
                Project Thread · {projectName}
              </span>
            </div>

            {messages.map((msg) => {
              const isMine = msg.sender === viewerRole;
              const isSystem = msg.sender === "system";

              if (isSystem) {
                return (
                  <div key={msg.id} className="flex justify-center">
                    <span className="px-3 py-1 rounded-full bg-[#F4F3FC] border border-[#D7D3F3] text-[10.5px] font-semibold text-[#43379A] text-center">
                      {msg.text}
                    </span>
                  </div>
                );
              }

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col max-w-[84%] ${isMine ? "self-end items-end" : "self-start items-start"}`}
                >
                  {!isMine && msg.senderName && (
                    <span className="text-[10px] font-bold text-[#7C7894] ml-1 mb-0.5">
                      {msg.senderName}
                    </span>
                  )}

                  <div
                    className={`px-3.5 py-2.5 text-xs leading-relaxed shadow-2xs ${
                      isMine
                        ? "bg-gradient-to-br from-[#EF5F18] to-[#D84C0B] text-white rounded-2xl rounded-br-md"
                        : "bg-white text-[#261A66] border border-[#E2E0EC] rounded-2xl rounded-bl-md"
                    }`}
                  >
                    {msg.attachment && (
                      <div className="mb-2">
                        {msg.attachment.type === "image" && msg.attachment.url ? (
                          <img
                            src={msg.attachment.url}
                            alt={msg.attachment.name}
                            className="rounded-xl max-h-40 w-full object-cover border border-black/10"
                          />
                        ) : (
                          <div
                            className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold ${
                              isMine ? "bg-white/15 text-white" : "bg-[#F7F7FA] text-[#261A66]"
                            }`}
                          >
                            <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                              <polyline points="14 2 14 8 20 8" />
                            </svg>
                            <span className="truncate">{msg.attachment.name}</span>
                          </div>
                        )}
                      </div>
                    )}
                    <p className="whitespace-pre-wrap break-words">{msg.text}</p>
                  </div>

                  <span className="text-[9.5px] font-medium text-[#9A96B0] mt-1 px-1">
                    {msg.timestamp}
                  </span>
                </div>
              );
            })}
          </>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* ── Quick Reply Chips ── */}
      <div className="px-3.5 pt-2 pb-1.5 bg-white border-t border-[#EFEEF5] flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
        {quickReplies.map((chip) => (
          <button
            key={chip}
            type="button"
            onClick={() => dispatchMessage(chip)}
            className="px-2.5 py-1 rounded-full bg-[#F7F7FA] hover:bg-[#FFF4EE] border border-[#E2E0EC] hover:border-[#FDCAA9] text-[10.5px] font-semibold text-[#5E5A7D] hover:text-[#B33C08] whitespace-nowrap transition-colors cursor-pointer shrink-0"
          >
            {chip}
          </button>
        ))}
      </div>

      {/* ── Message Composer ── */}
      <form
        onSubmit={handleSendMessage}
        className="px-3.5 py-3 bg-white border-t border-[#EFEEF5] flex items-center gap-2 shrink-0 relative"
      >
        <input
          ref={fileInputRef}
          type="file"
          onChange={handleFileUpload}
          className="hidden"
          accept="image/*,.pdf,.doc,.docx,.xls,.xlsx"
        />

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          title="Attach photo or document"
          className="w-9 h-9 rounded-xl bg-[#F7F7FA] hover:bg-[#FFF4EE] border border-[#E2E0EC] hover:border-[#FDCAA9] text-[#5E5A7D] hover:text-[#EF5F18] flex items-center justify-center transition-colors cursor-pointer shrink-0"
        >
          <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
          </svg>
        </button>

        <input
          type="text"
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          placeholder={`Message ${resolvedCounterpartyName}...`}
          className="flex-1 h-9 px-3.5 rounded-xl bg-[#F7F7FA] border border-[#E2E0EC] focus:border-[#EF5F18] focus:bg-white text-xs text-[#261A66] placeholder:text-[#9A96B0] outline-none transition-all"
        />

        <button
          type="submit"
          disabled={!inputText.trim()}
          title="Send message"
          className="w-9 h-9 rounded-xl bg-[#EF5F18] hover:bg-[#D84C0B] disabled:opacity-40 disabled:cursor-not-allowed text-white flex items-center justify-center transition-all cursor-pointer shadow-xs active:scale-95 shrink-0"
        >
          <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
            <line x1="22" y1="2" x2="11" y2="13" />
            <polygon points="22 2 15 22 11 13 2 9 22 2" />
          </svg>
        </button>

        {/* Bottom-right resize grip */}
        {!isMaximized && (
          <div
            onMouseDown={handleResizeStart}
            title="Drag to resize"
            className="absolute right-1 bottom-1 w-3.5 h-3.5 cursor-nwse-resize flex items-end justify-end opacity-40 hover:opacity-80"
          >
            <svg className="w-2.5 h-2.5 text-[#7C7894]" viewBox="0 0 10 10" fill="currentColor">
              <circle cx="8" cy="8" r="1.2" />
              <circle cx="4" cy="8" r="1.2" />
              <circle cx="8" cy="4" r="1.2" />
            </svg>
          </div>
        )}
      </form>
    </div>,
    document.body
  );
}
