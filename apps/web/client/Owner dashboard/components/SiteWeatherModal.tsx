"use client";

import React, { useState, useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ProjectItem } from "./ProjectFolderCard";
import { getActiveProjects } from "../pages/projects dashboard/projectStore";
import { useDemoMode } from "../hooks/useDemoMode";
import {
  CONTRACTOR_SYNC_EVENT,
  SHARED_SYNC_EVENT,
} from "../../../shared/vantagedSyncBridge";

interface WeatherProfile {
  temp: number;
  feelsLike: number;
  condition: string;
  high: number;
  low: number;
  humidity: number;
  windSpeed: string;
  rainChance: number;
  advisoryTitle: string;
  advisoryDetail: string;
  isDelay: boolean;
  forecast: { time: string; temp: number; icon: "sunny" | "partly-cloudy" | "cloudy" | "rain" }[];
}

function deriveWeatherForLocation(location: string, title: string): WeatherProfile {
  const key = `${location} ${title}`.toLowerCase();

  if (
    key.includes("epe") ||
    key.includes("waterfront") ||
    key.includes("port harcourt") ||
    key.includes("rivers")
  ) {
    return {
      temp: 28,
      feelsLike: 31,
      condition: "Light Rain",
      high: 29,
      low: 24,
      humidity: 88,
      windSpeed: "18 km/h",
      rainChance: 70,
      advisoryTitle: "Rain Advisory Active",
      advisoryDetail: "Outdoor concrete pours & exterior painting recommended on hold.",
      isDelay: true,
      forecast: [
        { time: "12 PM", temp: 28, icon: "rain" },
        { time: "2 PM", temp: 27, icon: "rain" },
        { time: "4 PM", temp: 28, icon: "cloudy" },
        { time: "6 PM", temp: 26, icon: "cloudy" },
      ],
    };
  }

  if (
    key.includes("abuja") ||
    key.includes("guzape") ||
    key.includes("maitama") ||
    key.includes("asokoro") ||
    key.includes("wuse")
  ) {
    return {
      temp: 34,
      feelsLike: 36,
      condition: "Sunny & Dry",
      high: 36,
      low: 22,
      humidity: 38,
      windSpeed: "11 km/h",
      rainChance: 5,
      advisoryTitle: "Optimal Dry Conditions",
      advisoryDetail: "Clear skies — ideal for concrete curing, roofing, and crane lifts.",
      isDelay: false,
      forecast: [
        { time: "12 PM", temp: 34, icon: "sunny" },
        { time: "2 PM", temp: 36, icon: "sunny" },
        { time: "4 PM", temp: 33, icon: "sunny" },
        { time: "6 PM", temp: 29, icon: "partly-cloudy" },
      ],
    };
  }

  if (key.includes("banana") || key.includes("ikoyi") || key.includes("victoria island")) {
    return {
      temp: 30,
      feelsLike: 33,
      condition: "Breezy & Clear",
      high: 32,
      low: 25,
      humidity: 71,
      windSpeed: "16 km/h",
      rainChance: 10,
      advisoryTitle: "Clear Coastal Conditions",
      advisoryDetail: "No weather delays recorded. Safe for structural and facade work.",
      isDelay: false,
      forecast: [
        { time: "12 PM", temp: 30, icon: "sunny" },
        { time: "2 PM", temp: 31, icon: "partly-cloudy" },
        { time: "4 PM", temp: 30, icon: "sunny" },
        { time: "6 PM", temp: 27, icon: "cloudy" },
      ],
    };
  }

  return {
    temp: 31,
    feelsLike: 34,
    condition: "Partly Cloudy",
    high: 33,
    low: 26,
    humidity: 74,
    windSpeed: "14 km/h",
    rainChance: 15,
    advisoryTitle: "Safe for Site Operations",
    advisoryDetail: "Work is ongoing on schedule with no rain delays recorded.",
    isDelay: false,
    forecast: [
      { time: "12 PM", temp: 31, icon: "partly-cloudy" },
      { time: "2 PM", temp: 32, icon: "sunny" },
      { time: "4 PM", temp: 30, icon: "partly-cloudy" },
      { time: "6 PM", temp: 28, icon: "cloudy" },
    ],
  };
}

function ForecastSvgIcon({ icon }: { icon: "sunny" | "partly-cloudy" | "cloudy" | "rain" }) {
  if (icon === "rain") {
    return (
      <svg className="w-5 h-5 text-[#3B82F6] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M20 16.58A5 5 0 0 0 18 7h-1.26A8 8 0 1 0 4 15.25" />
        <line x1="8" y1="16" x2="8" y2="20" />
        <line x1="12" y1="18" x2="12" y2="22" />
        <line x1="16" y1="16" x2="16" y2="20" />
      </svg>
    );
  }
  if (icon === "sunny") {
    return (
      <svg className="w-5 h-5 text-[#EF5F18] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
      </svg>
    );
  }
  if (icon === "cloudy") {
    return (
      <svg className="w-5 h-5 text-[#64748B] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z" />
      </svg>
    );
  }
  return (
    <svg className="w-5 h-5 text-[#F59E0B] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 2v2M4.93 4.93l1.41 1.41M20 12h2M19.07 4.93l-1.41 1.41M15.947 12.65a4 4 0 0 0-5.925-4.128" />
      <path d="M13 22H7a5 5 0 1 1 4.9-6H13a3 3 0 0 1 0 6z" />
    </svg>
  );
}

interface SiteWeatherModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultProjectId?: string;
}

export function SiteWeatherModal({
  isOpen,
  onClose,
  defaultProjectId,
}: SiteWeatherModalProps) {
  const { isDemoMode } = useDemoMode();
  const [activeProjects, setActiveProjects] = useState<ProjectItem[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>(defaultProjectId || "");
  const [step, setStep] = useState<"pick" | "view">("pick");

  useEffect(() => {
    if (!isOpen) return;
    const syncProjects = () => {
      if (typeof window === "undefined") return;
      const projects = getActiveProjects();
      setActiveProjects(projects);

      if (defaultProjectId && projects.some((p) => p.id === defaultProjectId)) {
        setSelectedProjectId(defaultProjectId);
        setStep("view");
      } else if (projects.length === 1) {
        setSelectedProjectId(projects[0].id);
        setStep("view");
      } else {
        setSelectedProjectId((prev) =>
          prev && projects.some((p) => p.id === prev) ? prev : projects[0]?.id || ""
        );
        setStep("pick");
      }
    };

    syncProjects();
    window.addEventListener(SHARED_SYNC_EVENT, syncProjects);
    window.addEventListener(CONTRACTOR_SYNC_EVENT, syncProjects);
    window.addEventListener("vantaged_demo_toggle", syncProjects);
    return () => {
      window.removeEventListener(SHARED_SYNC_EVENT, syncProjects);
      window.removeEventListener(CONTRACTOR_SYNC_EVENT, syncProjects);
      window.removeEventListener("vantaged_demo_toggle", syncProjects);
    };
  }, [isOpen, isDemoMode, defaultProjectId]);

  const selectedProject = useMemo(
    () => activeProjects.find((p) => p.id === selectedProjectId) || activeProjects[0] || null,
    [activeProjects, selectedProjectId]
  );

  const weather = useMemo(
    () =>
      selectedProject
        ? deriveWeatherForLocation(selectedProject.location, selectedProject.title)
        : null,
    [selectedProject]
  );

  if (!isOpen || typeof document === "undefined") return null;

  /* ── STEP 1: Clean Project Site Picker (or Empty State) ── */
  if (step === "pick" || !selectedProject || !weather) {
    return createPortal(
      <div
        role="dialog"
        aria-modal="true"
        style={{ fontFamily: "'Outfit', var(--vt-font-sans), sans-serif" }}
        className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs select-none animate-in fade-in duration-150"
        onClick={onClose}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-xl max-h-[86vh] bg-white border border-[#E2E0EC] rounded-2xl shadow-2xl flex flex-col overflow-hidden animate-in zoom-in-95 duration-150"
        >
          {/* Header */}
          <div className="px-6 py-4 border-b border-[#E2E0EC] flex items-center justify-between gap-3 bg-[#F7F7FA]/80">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#FFF4EE] text-[#D84C0B] border border-[#FDCAA9] flex items-center justify-center shrink-0">
                <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
                </svg>
              </div>
              <div>
                <h2 className="text-base font-extrabold text-[#261A66] tracking-tight">
                  Check Site Weather
                </h2>
                <p className="text-xs text-[#7C7894]">
                  Choose which project site you want to view live weather for
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              title="Close"
              className="w-8 h-8 rounded-lg bg-white hover:bg-[#EFEEF5] border border-[#E2E0EC] text-[#5E5A7D] flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-6">
            {activeProjects.length === 0 ? (
              <div className="p-7 rounded-2xl border border-dashed border-[#E2E0EC] bg-[#F7F7FA] text-center flex flex-col items-center gap-2.5">
                <p className="font-bold text-sm text-[#261A66]">No Active Project Sites Yet</p>
                <p className="text-xs text-[#7C7894] max-w-xs leading-relaxed">
                  Once you start a building project on Vantaged, live weather telemetry for your construction site will appear here.
                </p>
                <Link
                  href="/owner/find-companies"
                  onClick={onClose}
                  className="mt-1 h-9 px-4 rounded-xl bg-[#EF5F18] hover:bg-[#D84C0B] text-white text-xs font-bold inline-flex items-center"
                >
                  Start a Project
                </Link>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                <p className="text-xs font-bold text-[#261A66]">
                  Which project site would you like to inspect?
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {activeProjects.map((proj) => {
                    const isSelected = proj.id === selectedProject?.id;
                    const w = deriveWeatherForLocation(proj.location, proj.title);
                    return (
                      <button
                        key={proj.id}
                        type="button"
                        onClick={() => {
                          setSelectedProjectId(proj.id);
                          setStep("view");
                        }}
                        className={`w-full text-left p-3.5 rounded-xl border transition-all cursor-pointer flex flex-col justify-between gap-2.5 ${
                          isSelected
                            ? "bg-[#FFF4EE] border-[#EF5F18] shadow-2xs"
                            : "bg-white hover:bg-[#F7F7FA] border-[#E2E0EC] hover:border-[#FBA674]"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2 w-full">
                          <div className="min-w-0 flex-1">
                            <p className="font-bold text-xs text-[#261A66] truncate">
                              {proj.title}
                            </p>
                            <p className="text-[11px] text-[#7C7894] mt-0.5 truncate">
                              {proj.location}
                            </p>
                          </div>
                          <span className="px-2 py-0.5 rounded-full bg-white border border-[#E2E0EC] text-[11px] font-extrabold text-[#261A66] tabular-nums shrink-0">
                            {w.temp}°C
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2 w-full pt-2 border-t border-[#E2E0EC]/70 text-[11px]">
                          <span
                            className={`font-bold ${
                              w.isDelay ? "text-[#B33C08]" : "text-[#1F6B3E]"
                            }`}
                          >
                            {w.condition}
                          </span>
                          <span className="text-[#EF5F18] font-bold">View radar →</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>,
      document.body
    );
  }

  /* ── STEP 2: Clean, Uncluttered Live Site Weather Card ── */
  const heroGradient = weather.isDelay
    ? "from-[#1E293B] via-[#273659] to-[#334155]"
    : "from-[#170F42] via-[#261A66] to-[#3B2B92]";

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      style={{ fontFamily: "'Outfit', var(--vt-font-sans), sans-serif" }}
      className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs select-none animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[430px] max-h-[85vh] bg-white rounded-3xl shadow-2xl border border-[#E2E0EC] flex flex-col overflow-hidden animate-in zoom-in-95 duration-150"
      >
        {/* ── Atmospheric Top Hero ── */}
        <div className={`relative px-5 py-4 bg-gradient-to-br ${heroGradient} text-white overflow-hidden shrink-0`}>
          <div className="pointer-events-none absolute -top-12 -right-12 w-40 h-40 rounded-full bg-[#EF5F18]/25 blur-3xl" />

          {/* Top Navigation Strip */}
          <div className="relative z-10 flex items-center justify-between gap-2 mb-3">
            {activeProjects.length > 1 ? (
              <button
                type="button"
                onClick={() => setStep("pick")}
                className="h-7 px-2.5 rounded-full bg-white/12 hover:bg-white/20 border border-white/15 text-white text-[11px] font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <polyline points="15 18 9 12 15 6" />
                </svg>
                <span>Switch site</span>
              </button>
            ) : (
              <span className="h-7 px-2.5 rounded-full bg-white/12 border border-white/15 text-white/90 text-[11px] font-bold inline-flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#34D399]" />
                <span>Live Site Radar</span>
              </span>
            )}

            <button
              type="button"
              onClick={onClose}
              title="Close"
              className="w-7 h-7 rounded-full bg-white/12 hover:bg-white/22 text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>

          {/* Site Name & Address */}
          <div className="relative z-10 mb-3">
            <h2 className="text-base font-extrabold text-white leading-tight truncate">
              {selectedProject.title}
            </h2>
            <p className="text-[11.5px] text-white/75 mt-0.5 flex items-center gap-1.5 truncate">
              <svg className="w-3.5 h-3.5 text-[#FBA674] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3">
                <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                <circle cx="12" cy="10" r="3" />
              </svg>
              <span className="truncate">{selectedProject.location}</span>
            </p>
          </div>

          {/* Big Temperature + Weather Illustration */}
          <div className="relative z-10 flex items-center justify-between gap-4">
            <div>
              <div className="flex items-baseline gap-1">
                <span className="text-5xl font-extrabold tracking-tight leading-none tabular-nums">
                  {weather.temp}°
                </span>
                <span className="text-lg font-semibold text-white/75">C</span>
              </div>
              <p className="text-sm font-bold text-white mt-1.5">{weather.condition}</p>
              <p className="text-[11px] text-white/70 mt-0.5 tabular-nums">
                High {weather.high}° · Low {weather.low}° · Feels like {weather.feelsLike}°
              </p>
            </div>

            <div className="w-16 h-16 flex items-center justify-center shrink-0">
              {weather.isDelay ? (
                <svg className="w-16 h-16 drop-shadow-md" viewBox="0 0 64 64" fill="none">
                  <path
                    d="M20 38C15.58 38 12 34.42 12 30C12 25.82 15.18 22.38 19.26 22.04C20.66 16.27 25.83 12 32 12C39.18 12 45.1 17.41 45.92 24.41C49.38 25.26 52 28.38 52 32C52 36.42 48.42 40 44 40H20"
                    fill="#93C5FD"
                    fillOpacity="0.35"
                    stroke="#DBEAFE"
                    strokeWidth="2.5"
                    strokeLinejoin="round"
                  />
                  <line x1="22" y1="46" x2="18" y2="54" stroke="#60A5FA" strokeWidth="2.8" strokeLinecap="round" />
                  <line x1="32" y1="46" x2="28" y2="54" stroke="#60A5FA" strokeWidth="2.8" strokeLinecap="round" />
                  <line x1="42" y1="46" x2="38" y2="54" stroke="#60A5FA" strokeWidth="2.8" strokeLinecap="round" />
                </svg>
              ) : (
                <svg className="w-16 h-16 drop-shadow-md" viewBox="0 0 64 64" fill="none">
                  <circle cx="32" cy="32" r="14" fill="#FBA674" stroke="#EF5F18" strokeWidth="2.5" />
                  <path d="M32 7V12M32 52V57M7 32H12M52 32H57M14.5 14.5L18 18M46 46L49.5 49.5M14.5 49.5L18 46M46 18L49.5 14.5" stroke="#FBA674" strokeWidth="3" strokeLinecap="round" />
                </svg>
              )}
            </div>
          </div>
        </div>

        {/* ── Crisp White Details Body ── */}
        <div className="p-4 flex flex-col gap-3 bg-white overflow-y-auto flex-1">
          {/* Site Construction Advisory */}
          <div
            className={`p-3 rounded-xl border flex items-start gap-2.5 ${
              weather.isDelay
                ? "bg-[#FFF4EE] border-[#FDCAA9]"
                : "bg-[#E9F6EC] border-[#BCE5C8]"
            }`}
          >
            <div
              className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                weather.isDelay ? "bg-[#EF5F18] text-white" : "bg-[#248246] text-white"
              }`}
            >
              {weather.isDelay ? (
                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                  <line x1="12" y1="9" x2="12" y2="13" />
                  <line x1="12" y1="17" x2="12.01" y2="17" />
                </svg>
              ) : (
                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              )}
            </div>
            <div className="min-w-0">
              <p
                className={`text-xs font-extrabold leading-tight ${
                  weather.isDelay ? "text-[#9A3412]" : "text-[#144D2A]"
                }`}
              >
                {weather.advisoryTitle}
              </p>
              <p
                className={`text-[11px] mt-0.5 leading-snug ${
                  weather.isDelay ? "text-[#9A3412]/80" : "text-[#144D2A]/80"
                }`}
              >
                {weather.advisoryDetail}
              </p>
            </div>
          </div>

          {/* 3-Column Metrics */}
          <div className="grid grid-cols-3 gap-2">
            <div className="py-2.5 px-2 rounded-xl bg-[#F7F7FA] border border-[#E2E0EC] flex flex-col items-center text-center gap-0.5">
              <svg className="w-3.5 h-3.5 text-[#3B82F6]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z" />
              </svg>
              <span className="text-[9.5px] font-bold uppercase tracking-wider text-[#7C7894]">
                Rain
              </span>
              <span className="text-sm font-extrabold text-[#261A66] tabular-nums">
                {weather.rainChance}%
              </span>
            </div>

            <div className="py-2.5 px-2 rounded-xl bg-[#F7F7FA] border border-[#E2E0EC] flex flex-col items-center text-center gap-0.5">
              <svg className="w-3.5 h-3.5 text-[#5E5A7D]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <path d="M9.59 4.59A2 2 0 1 1 11 8H2m10.59 11.41A2 2 0 1 0 14 16H2m15.73-8.27A2.5 2.5 0 1 1 19.5 12H2" />
              </svg>
              <span className="text-[9.5px] font-bold uppercase tracking-wider text-[#7C7894]">
                Wind
              </span>
              <span className="text-sm font-extrabold text-[#261A66] tabular-nums">
                {weather.windSpeed}
              </span>
            </div>

            <div className="py-2.5 px-2 rounded-xl bg-[#F7F7FA] border border-[#E2E0EC] flex flex-col items-center text-center gap-0.5">
              <svg className="w-3.5 h-3.5 text-[#EF5F18]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <path d="M14 14.76V3.5a2.5 2.5 0 0 0-5 0v11.26a4.5 4.5 0 1 0 5 0z" />
              </svg>
              <span className="text-[9.5px] font-bold uppercase tracking-wider text-[#7C7894]">
                Humidity
              </span>
              <span className="text-sm font-extrabold text-[#261A66] tabular-nums">
                {weather.humidity}%
              </span>
            </div>
          </div>

          {/* 4-Hour Forecast */}
          <div>
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#7C7894] mb-1.5">
              Next 6 Hours
            </p>
            <div className="grid grid-cols-4 gap-2">
              {weather.forecast.map((f, i) => (
                <div
                  key={i}
                  className="py-2.5 px-1.5 rounded-xl bg-[#F7F7FA] border border-[#E2E0EC] flex flex-col items-center justify-center gap-1"
                >
                  <span className="text-[10px] font-semibold text-[#7C7894]">
                    {f.time}
                  </span>
                  <ForecastSvgIcon icon={f.icon} />
                  <span className="text-xs font-extrabold text-[#261A66] tabular-nums">
                    {f.temp}°C
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-[#F7F7FA] border-t border-[#EFEEF5] flex items-center justify-between gap-3 shrink-0">
          <span className="text-[11px] font-medium text-[#7C7894] truncate">
            Builder: <strong className="text-[#261A66]">{selectedProject.contractor.name}</strong>
          </span>
          <button
            type="button"
            onClick={onClose}
            className="h-8 px-4 rounded-xl bg-[#261A66] hover:bg-[#1A114A] text-white text-xs font-bold transition-colors cursor-pointer shrink-0"
          >
            Done
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
