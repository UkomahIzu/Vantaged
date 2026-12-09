"use client";

import React, { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";

interface VantagedTooltipProps {
  content: React.ReactNode;
  children: React.ReactNode;
  /** Optional max width class (default max-w-[260px]) */
  maxWidthClass?: string;
  /** Wrapper class for inline/block layout */
  wrapperClassName?: string;
}

/**
 * Portaled Vantaged-styled tooltip that renders into document.body at z-[99999],
 * guaranteeing it always floats cleanly ABOVE every card, sticky header, and navigation bar.
 */
export function VantagedTooltip({
  content,
  children,
  maxWidthClass = "max-w-[260px]",
  wrapperClassName = "inline-flex items-center",
}: VantagedTooltipProps) {
  const triggerRef = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; placement: "top" | "bottom" } | null>(
    null
  );

  const updatePosition = () => {
    if (!triggerRef.current || typeof window === "undefined") return;
    const rect = triggerRef.current.getBoundingClientRect();
    const spaceAbove = rect.top;
    const placement: "top" | "bottom" = spaceAbove < 90 ? "bottom" : "top";
    const centerX = rect.left + rect.width / 2;
    const clampedLeft = Math.max(140, Math.min(centerX, window.innerWidth - 140));
    setCoords({
      top: placement === "top" ? rect.top - 10 : rect.bottom + 10,
      left: clampedLeft,
      placement,
    });
  };

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const onScrollOrResize = () => updatePosition();
    window.addEventListener("scroll", onScrollOrResize, true);
    window.addEventListener("resize", onScrollOrResize);
    return () => {
      window.removeEventListener("scroll", onScrollOrResize, true);
      window.removeEventListener("resize", onScrollOrResize);
    };
  }, [open]);

  return (
    <span
      ref={triggerRef}
      onMouseEnter={() => {
        updatePosition();
        setOpen(true);
      }}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => {
        updatePosition();
        setOpen(true);
      }}
      onBlur={() => setOpen(false)}
      className={wrapperClassName}
    >
      {children}
      {open &&
        coords &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role="tooltip"
            style={{
              position: "fixed",
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              transform:
                coords.placement === "top"
                  ? "translate(-50%, -100%)"
                  : "translate(-50%, 0)",
              fontFamily: "'Outfit', var(--vt-font-sans), sans-serif",
            }}
            className={`z-[99999] ${maxWidthClass} px-3 py-2 rounded-xl bg-[#1E1454] text-white text-[11px] font-medium leading-relaxed shadow-[0_14px_36px_rgba(20,11,59,0.35)] border border-white/15 pointer-events-none animate-in fade-in duration-100`}
          >
            {content}
          </div>,
          document.body
        )}
    </span>
  );
}
