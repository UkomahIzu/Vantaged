"use client";

import React from "react";

interface VantagedCheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  className?: string;
}

/**
 * Custom Vantaged-branded checkbox pill (replaces raw browser checkboxes).
 */
export function VantagedCheckbox({
  checked,
  onChange,
  label,
  className = "",
}: VantagedCheckboxProps) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`inline-flex items-center gap-1.5 rounded-lg border transition-all cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#EF5F18]/40 ${
        label ? "px-2.5 py-1.5" : "p-1"
      } ${
        checked
          ? "bg-[#FFF4EE] border-[#FDCAA9] text-[#B33C08] shadow-2xs"
          : "bg-white border-[#E2E0EC] text-[#5E5A7D] hover:border-[#FBA674] hover:bg-[#F7F7FA]"
      } ${className}`}
    >
      <span
        className={`w-4 h-4 rounded-[5px] border flex items-center justify-center shrink-0 transition-all ${
          checked
            ? "bg-[#EF5F18] border-[#EF5F18] text-white shadow-[0_1px_4px_rgba(239,95,24,0.35)]"
            : "bg-white border-[#CBC8DA] text-transparent"
        }`}
      >
        <svg
          className={`w-2.5 h-2.5 transition-transform duration-150 ${
            checked ? "scale-100 opacity-100" : "scale-75 opacity-0"
          }`}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <polyline points="20 6 9 17 4 12" />
        </svg>
      </span>
      {label && <span className="text-[11px] font-bold leading-none">{label}</span>}
    </button>
  );
}

interface VantagedToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  ariaLabel: string;
}

/**
 * Custom Vantaged-branded toggle switch for boolean settings rows.
 */
export function VantagedToggle({
  checked,
  onChange,
  ariaLabel,
}: VantagedToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-200 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#EF5F18]/40 ${
        checked
          ? "bg-[#EF5F18] border-[#D84C0B]"
          : "bg-[#E2E0EC] border-[#CBC8DA]"
      }`}
    >
      <span
        className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200 ${
          checked ? "translate-x-5.5" : "translate-x-1"
        }`}
      />
    </button>
  );
}
