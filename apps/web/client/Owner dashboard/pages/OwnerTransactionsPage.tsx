"use client";

import React, { useState, useMemo, useEffect, useCallback } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { SidebarNav } from "../components/SidebarNav";
import { HeaderBar } from "../components/HeaderBar";
import { useScrollRestoration } from "../hooks/useScrollRestoration";
import { VantagedSelect } from "../components/VantagedSelect";
import dynamic from "next/dynamic";
import { VantagedTooltip } from "../../../shared/VantagedTooltip";
import { openPrintStatementWindow } from "../components/paymentSummaryGenerator";

const DownloadPaymentSummaryModal = dynamic(
  () =>
    import("../components/DownloadPaymentSummaryModal").then(
      (m) => m.DownloadPaymentSummaryModal
    ),
  { ssr: false }
);
import { useDemoMode } from "../hooks/useDemoMode";
import { useOwnerSubscription } from "../hooks/useOwnerSubscription";
import { getActiveProjects } from "./projects dashboard/projectStore";
import { getOwnerScopedKey, getOwnerSession } from "../../../shared/vantagedAuth";
import {
  CONTRACTOR_SYNC_EVENT,
  SHARED_SYNC_EVENT,
  normalizeCanonicalProjectId,
} from "../../../shared/vantagedSyncBridge";
import {
  fetchPaystackBanks,
  startPaystackCheckout,
  verifyBankAccountNuban,
  verifyPaystackCallback,
} from "../../../shared/paystackClient";

export interface TransactionItem {
  id: string;
  reference: string;
  bankSessionId: string;
  projectId: string;
  projectTitle: string;
  contractorName: string;
  contractorLogo?: string;
  stageNumber?: number;
  stageTitle: string;
  type: "Work Payment" | "Deposited on Vantaged" | "Extra Work Added" | "Final Holdback Released";
  amount: number;
  currency: string;
  date: string;
  rawDate: string;
  paymentMethod: "Zenith Bank (Vantaged Escrow)" | "Access Bank (Vantaged Escrow)" | "Direct Bank Transfer" | "Debit Card";
  status: "Received by Builder" | "Sent – Builder to Confirm" | "Deposited on Vantaged" | "Issue Reported";
  contractorConfirmationDeadline?: string;
  daysRemaining?: number;
  verifiedBy?: string;
  verifiedRole?: string;
  receiptUrl?: string;
  disputeReason?: string;
  notes?: string;
}

export interface ProjectFinancialSummary {
  id: string;
  title: string;
  contractor: string;
  originalBudget: number;
  approvedVariations: number;
  currentContractValue: number;
  disbursedAmount: number;
  inEscrowAmount: number;
  retainageAmount: number;
  percentDisbursed: number;
  health: "Going Well" | "Needs Check" | "Payment Coming Up";
}

const INITIAL_PROJECT_SUMMARIES: ProjectFinancialSummary[] = [
  {
    id: "proj-lekki",
    title: "Lekki Phase 1 Luxury Villa",
    contractor: "Julius B. Consortium",
    originalBudget: 245000000,
    approvedVariations: 0,
    currentContractValue: 245000000,
    disbursedAmount: 200900000,
    inEscrowAmount: 24500000,
    retainageAmount: 12250000,
    percentDisbursed: 82,
    health: "Going Well",
  },
  {
    id: "proj-enclave",
    title: "The Enclave Waterfront Resort",
    contractor: "Crane & Stone Builders",
    originalBudget: 180000000,
    approvedVariations: 8500000,
    currentContractValue: 188500000,
    disbursedAmount: 82500000,
    inEscrowAmount: 24000000,
    retainageAmount: 4125000,
    percentDisbursed: 44,
    health: "Going Well",
  },
  {
    id: "proj-guzape",
    title: "Guzape Hills Residence",
    contractor: "SolidGround Engineering",
    originalBudget: 210000000,
    approvedVariations: 0,
    currentContractValue: 210000000,
    disbursedAmount: 134400000,
    inEscrowAmount: 32000000,
    retainageAmount: 6720000,
    percentDisbursed: 64,
    health: "Payment Coming Up",
  },
  {
    id: "proj-eko",
    title: "Eko Atlantic Sky Tower",
    contractor: "Cappa & D'Alberto",
    originalBudget: 450000000,
    approvedVariations: 16500000,
    currentContractValue: 466500000,
    disbursedAmount: 139950000,
    inEscrowAmount: 45000000,
    retainageAmount: 6997500,
    percentDisbursed: 30,
    health: "Needs Check",
  },
  {
    id: "proj-banana",
    title: "Banana Island Horizon Penthouse",
    contractor: "Horizon Pro Developers",
    originalBudget: 140000000,
    approvedVariations: 4200000,
    currentContractValue: 144200000,
    disbursedAmount: 126896000,
    inEscrowAmount: 0,
    retainageAmount: 6344800,
    percentDisbursed: 88,
    health: "Going Well",
  },
  {
    id: "proj-vi",
    title: "Victoria Island Commercial Plaza",
    contractor: "Costain West Africa",
    originalBudget: 95000000,
    approvedVariations: 0,
    currentContractValue: 95000000,
    disbursedAmount: 17100000,
    inEscrowAmount: 15000000,
    retainageAmount: 4750000,
    percentDisbursed: 18,
    health: "Going Well",
  },
];

const INITIAL_TRANSACTIONS: TransactionItem[] = [
  {
    id: "tx-lekki-1",
    reference: "PAY-2026-97810",
    bankSessionId: "NIBSS/000014261016140209",
    projectId: "proj-lekki",
    projectTitle: "Lekki Phase 1 Luxury Villa",
    contractorName: "Julius B. Consortium",
    stageNumber: 3,
    stageTitle: "Stage 3: First Floor Suspended Slab Casting",
    type: "Work Payment",
    amount: 29400000,
    currency: "NGN",
    date: "Yesterday, 02:15 PM",
    rawDate: "2026-10-18T13:15:00Z",
    paymentMethod: "Zenith Bank (Vantaged Escrow)",
    status: "Received by Builder",
    verifiedBy: "Arc. Folake Davies",
    verifiedRole: "Quality Inspector",
    notes: "Batch plant test cylinders logged 38.5 MPa strength. Slab pour certified and tranche released.",
  },
  {
    id: "tx-vi-1",
    reference: "PAY-2026-92108",
    bankSessionId: "NIBSS/000014261015093012",
    projectId: "proj-vi",
    projectTitle: "Victoria Island Commercial Plaza",
    contractorName: "Costain West Africa",
    stageNumber: 1,
    stageTitle: "Stage 1: Perimeter Sheet Piling & Site Setup",
    type: "Work Payment",
    amount: 17100000,
    currency: "NGN",
    date: "Oct 15, 2026",
    rawDate: "2026-10-15T08:30:00Z",
    paymentMethod: "Access Bank (Vantaged Escrow)",
    status: "Received by Builder",
    verifiedBy: "Engr. Emeka Obi",
    verifiedRole: "Structural Representative",
    notes: "Site boundary beacons set, perimeter sheet piles driven, and dewatering pumps commissioned.",
  },
  {
    id: "tx-1",
    reference: "PAY-2026-94812",
    bankSessionId: "NIBSS/000014261014112001",
    projectId: "proj-enclave",
    projectTitle: "The Enclave Waterfront Resort",
    contractorName: "Crane & Stone Builders",
    stageNumber: 2,
    stageTitle: "Stage 2: Digging Ground & Laying Foundation",
    type: "Work Payment",
    amount: 24000000,
    currency: "NGN",
    date: "Today, 11:20 AM",
    rawDate: "2026-10-17T10:20:00Z",
    paymentMethod: "Zenith Bank (Vantaged Escrow)",
    status: "Sent – Builder to Confirm",
    contractorConfirmationDeadline: "2026-10-20T11:20:00Z",
    daysRemaining: 3,
    verifiedBy: "Engr. Folake Ade",
    verifiedRole: "Building Inspector & Site Engineer",
    notes: "Money paid out after concrete foundation test was passed and certified on the building site.",
  },
  {
    id: "tx-2",
    reference: "PAY-2026-89410",
    bankSessionId: "NIBSS/000014261012094102",
    projectId: "proj-guzape",
    projectTitle: "Guzape Hills Residence",
    contractorName: "SolidGround Engineering",
    stageNumber: 4,
    stageTitle: "Stage 4: Putting Up Roof & Roof Beams",
    type: "Work Payment",
    amount: 32000000,
    currency: "NGN",
    date: "Oct 15, 2026",
    rawDate: "2026-10-15T08:41:00Z",
    paymentMethod: "Access Bank (Vantaged Escrow)",
    status: "Received by Builder",
    verifiedBy: "Arc. Bello K.",
    verifiedRole: "Project Architect",
    notes: "Builder confirmed the money landed safely in their Stanbic IBTC bank account.",
  },
  {
    id: "tx-3",
    reference: "PAY-2026-81024",
    bankSessionId: "NIBSS/000014261008143210",
    projectId: "proj-eko",
    projectTitle: "Eko Atlantic Sky Tower",
    contractorName: "Cappa & D'Alberto",
    stageNumber: 3,
    stageTitle: "Extra Work: Stronger Steel Cables for Floor Decking",
    type: "Extra Work Added",
    amount: 16500000,
    currency: "NGN",
    date: "Oct 12, 2026",
    rawDate: "2026-10-12T13:32:00Z",
    paymentMethod: "Zenith Bank (Vantaged Escrow)",
    status: "Deposited on Vantaged",
    verifiedBy: "Engr. Tunde Coker",
    verifiedRole: "Lead Structural Engineer",
    notes: "Money deposited safely on Vantaged for approved extra steel work. The builder will only get it after Level 4 walls are checked.",
  },
  {
    id: "tx-4",
    reference: "PAY-2026-78402",
    bankSessionId: "NIBSS/000014261004101904",
    projectId: "proj-banana",
    projectTitle: "Banana Island Horizon Penthouse",
    contractorName: "Horizon Pro Developers",
    stageNumber: 6,
    stageTitle: "Stage 6: Installing Glass Windows & Balcony",
    type: "Work Payment",
    amount: 28500000,
    currency: "NGN",
    date: "Oct 04, 2026",
    rawDate: "2026-10-04T09:19:00Z",
    paymentMethod: "Direct Bank Transfer",
    status: "Received by Builder",
    verifiedBy: "Arc. Amina Yusuf",
    verifiedRole: "Design Architect",
    notes: "Bank transfer receipt verified with GTBank. Builder confirmed receipt within 18 hours.",
  },
  {
    id: "tx-5",
    reference: "PAY-2026-71930",
    bankSessionId: "NIBSS/000014260928160211",
    projectId: "proj-enclave",
    projectTitle: "The Enclave Waterfront Resort",
    contractorName: "Crane & Stone Builders",
    stageTitle: "Money Saved Ahead for Stage 3",
    type: "Deposited on Vantaged",
    amount: 35000000,
    currency: "NGN",
    date: "Sep 28, 2026",
    rawDate: "2026-09-28T15:02:00Z",
    paymentMethod: "Zenith Bank (Vantaged Escrow)",
    status: "Deposited on Vantaged",
    notes: "Money deposited on Vantaged ahead of time so the builder has confidence to bring heavy machines to the site.",
  },
  {
    id: "tx-6",
    reference: "PAY-2026-68190",
    bankSessionId: "NIBSS/000014260920114002",
    projectId: "proj-eko",
    projectTitle: "Eko Atlantic Sky Tower",
    contractorName: "Cappa & D'Alberto",
    stageNumber: 2,
    stageTitle: "Stage 2: Ground Floor Concrete Decking",
    type: "Work Payment",
    amount: 65000000,
    currency: "NGN",
    date: "Sep 20, 2026",
    rawDate: "2026-09-20T10:40:00Z",
    paymentMethod: "Access Bank (Vantaged Escrow)",
    status: "Received by Builder",
    verifiedBy: "Engr. Babatunde Adeleke",
    verifiedRole: "Site Engineer",
    notes: "Ground floor concrete pouring passed all strength tests and was approved by the engineer.",
  },
  {
    id: "tx-7",
    reference: "PAY-2026-62104",
    bankSessionId: "NIBSS/000014260910081249",
    projectId: "proj-guzape",
    projectTitle: "Guzape Hills Residence",
    contractorName: "SolidGround Engineering",
    stageNumber: 3,
    stageTitle: "Stage 3: First Floor Concrete Decking",
    type: "Work Payment",
    amount: 38400000,
    currency: "NGN",
    date: "Sep 10, 2026",
    rawDate: "2026-09-10T07:12:00Z",
    paymentMethod: "Direct Bank Transfer",
    status: "Received by Builder",
    verifiedBy: "QS Femi Oladipo",
    verifiedRole: "Cost & Quantity Surveyor",
    notes: "Payment sent after the steel rods and cement inspection was passed.",
  },
  {
    id: "tx-8",
    reference: "PAY-2026-59182",
    bankSessionId: "NIBSS/000014260901170940",
    projectId: "proj-banana",
    projectTitle: "Banana Island Horizon Penthouse",
    contractorName: "Horizon Pro Developers",
    stageNumber: 5,
    stageTitle: "Stage 5: Room Walls & Plastering",
    type: "Work Payment",
    amount: 22000000,
    currency: "NGN",
    date: "Sep 01, 2026",
    rawDate: "2026-09-01T16:09:00Z",
    paymentMethod: "Zenith Bank (Vantaged Escrow)",
    status: "Received by Builder",
    verifiedBy: "Arc. Amina Yusuf",
    verifiedRole: "Project Architect",
    notes: "Wall plastering and sound-proofing checked and approved by the architect.",
  },
];

// Helper to format currency in Nigerian Naira
function formatNaira(num: number): string {
  if (num >= 1000000000) {
    return `₦${(num / 1000000000).toFixed(2)}B`;
  }
  if (num >= 1000000) {
    return `₦${(num / 1000000).toFixed(1)}M`;
  }
  return `₦${num.toLocaleString("en-NG")}`;
}

function parseNairaNumber(val?: string | number | null): number {
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  if (!val) return 0;
  const str = String(val).replace(/,/g, "").trim();
  const match = str.match(/([\d.]+)\s*([MBK])?/i);
  if (!match) return 0;
  const num = parseFloat(match[1]);
  if (!Number.isFinite(num)) return 0;
  const suffix = (match[2] || "").toUpperCase();
  if (suffix === "B") return Math.round(num * 1_000_000_000);
  if (suffix === "M") return Math.round(num * 1_000_000);
  if (suffix === "K") return Math.round(num * 1_000);
  return Math.round(num);
}

interface ForecastMonthBreakdown {
  milestones: number;
  pendingVariations: number;
  inspections: number;
  subscription: number;
}

function formatPlanIdLabel(planId?: string | null): string | null {
  if (!planId) return null;
  const id = String(planId).toLowerCase();
  if (id.includes("portfolio")) return "Portfolio Investor";
  if (id.includes("estate")) return "Estate Developer";
  if (id.includes("private")) return "Private Owner";
  return null;
}

function formatPaymentTitle(sp: any, activeTierName?: string): {
  title: string;
  projectLabel: string;
  recipientLabel: string;
} {
  const purpose = String(sp?.purpose || "").toLowerCase();
  const meta = sp?.metadata || {};

  if (purpose === "owner_plan" || purpose.includes("plan") || purpose.includes("subscription")) {
    const planName =
      meta.planName ||
      formatPlanIdLabel(meta.planId || meta.tierId) ||
      (Number(sp.amountNaira) >= 150_000
        ? "Estate Developer"
        : Number(sp.amountNaira) >= 40_000
        ? "Portfolio Investor"
        : activeTierName || "Owner");
    const cycle = meta.billingCycle ? ` (${String(meta.billingCycle)})` : "";
    return {
      title: `${planName} Plan Upgrade${cycle}`,
      projectLabel: `${planName} Subscription`,
      recipientLabel: "Vantaged Platform",
    };
  }

  if (purpose.includes("slot")) {
    const count = Number(meta.slotsCount || meta.slotCount || meta.quantity || 1);
    return {
      title: `Extra Project Slot Add-on (${count} slot${count === 1 ? "" : "s"})`,
      projectLabel: "Account Capacity Add-on",
      recipientLabel: "Vantaged Platform",
    };
  }

  if (purpose === "stage_payout") {
    return {
      title: meta.stageTitle ? `Stage Payment: ${meta.stageTitle}` : "Milestone Stage Payment",
      projectLabel: meta.projectTitle || "Building Project",
      recipientLabel: meta.contractorName || "Verified Builder",
    };
  }

  if (purpose.includes("deposit") || purpose.includes("escrow")) {
    return {
      title: meta.stageTitle || "Escrow Reserve Deposit",
      projectLabel: meta.projectTitle || "Project Escrow",
      recipientLabel: meta.contractorName || "Vantaged Escrow Vault",
    };
  }

  if (purpose.includes("inspect")) {
    return {
      title: meta.stageTitle || "Independent Site Inspection",
      projectLabel: meta.projectTitle || "Site Inspection",
      recipientLabel: meta.inspectorName || "Verified Inspector",
    };
  }

  const cleanFallback = purpose
    ? purpose.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
    : "Verified Payment";

  return {
    title: meta.stageTitle || cleanFallback,
    projectLabel: meta.projectTitle || "Vantaged Account",
    recipientLabel: meta.contractorName || "Vantaged Platform",
  };
}

function readLiveOwnerFinancials(serverPayments: any[] = [], activeTierName?: string): {
  summaries: ProjectFinancialSummary[];
  txs: TransactionItem[];
  upcomingForecastBuckets: [ForecastMonthBreakdown, ForecastMonthBreakdown, ForecastMonthBreakdown];
} {
  const emptyBuckets: [ForecastMonthBreakdown, ForecastMonthBreakdown, ForecastMonthBreakdown] = [
    { milestones: 0, pendingVariations: 0, inspections: 0, subscription: 0 },
    { milestones: 0, pendingVariations: 0, inspections: 0, subscription: 0 },
    { milestones: 0, pendingVariations: 0, inspections: 0, subscription: 0 },
  ];

  if (typeof window === "undefined") {
    return { summaries: [], txs: [], upcomingForecastBuckets: emptyBuckets };
  }

  const projects = getActiveProjects();
  const summaries: ProjectFinancialSummary[] = [];
  const txs: TransactionItem[] = [];
  const seenRefs = new Set<string>();
  const now = new Date();

  const resolveMonthBucketIndex = (dateStr?: string | null, fallbackIndex = 0): number => {
    if (dateStr) {
      const parsed = new Date(dateStr);
      if (!isNaN(parsed.getTime())) {
        const diffMonths =
          (parsed.getFullYear() - now.getFullYear()) * 12 +
          (parsed.getMonth() - now.getMonth());
        if (diffMonths >= 1 && diffMonths <= 3) return diffMonths - 1;
        if (diffMonths <= 0) return 0;
      }
    }
    return Math.min(2, Math.max(0, fallbackIndex));
  };

  // Load any owner-logged escrow deposits persisted locally
  let persistedDeposits: TransactionItem[] = [];
  try {
    const rawDeps = localStorage.getItem(getOwnerScopedKey("vantaged_owner_live_deposits"));
    if (rawDeps) {
      const parsed = JSON.parse(rawDeps);
      if (Array.isArray(parsed)) persistedDeposits = parsed;
    }
  } catch {}

  for (const proj of projects) {
    const cid = normalizeCanonicalProjectId(proj.id);

    // Check both raw project id and canonical id keys so no tranche is ever missed
    let tranches: any[] = [];
    try {
      const rawA = localStorage.getItem(`vantaged_tranches_${proj.id}`);
      const rawB = cid !== proj.id ? localStorage.getItem(`vantaged_tranches_${cid}`) : null;
      const chosen = rawA || rawB;
      if (chosen) {
        const parsed = JSON.parse(chosen);
        if (Array.isArray(parsed)) tranches = parsed;
      }
    } catch {}

    let approvedVariations = 0;
    try {
      const rawCr =
        localStorage.getItem(`vantaged_cr_${proj.id}`) ||
        (cid !== proj.id ? localStorage.getItem(`vantaged_cr_${cid}`) : null);
      if (rawCr) {
        const crs = JSON.parse(rawCr);
        if (Array.isArray(crs)) {
          approvedVariations = crs
            .filter((c) => c.status === "Approved & Signed" || c.status === "Approved")
            .reduce((sum, c) => sum + (Number(c.costImpact) || 0), 0);

          // Pending extra work / change requests count toward upcoming predicted spend (Month +1)
          const pendingVarCost = crs
            .filter(
              (c) =>
                (c.status === "Waiting for Your Approval" ||
                  c.status === "Awaiting Contractor Assessment" ||
                  c.status === "Waiting for Builder Price") &&
                Number(c.costImpact) > 0
            )
            .reduce((sum, c) => sum + (Number(c.costImpact) || 0), 0);
          if (pendingVarCost > 0) {
            emptyBuckets[0].pendingVariations += pendingVarCost;
          }
        }
      }
    } catch {}

    const tranchesTotal = tranches.reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
    const originalBudget = tranchesTotal || parseNairaNumber(proj.escrowAmount) || 0;
    const currentContractValue = Math.max(0, originalBudget + approvedVariations);

    let disbursedAmount = 0;
    let inEscrowAmount = 0;
    let retainageAmount = 0;
    const upcomingProjectTranches: any[] = [];

    for (const tr of tranches) {
      const amt = Number(tr.amount) || 0;
      const st = String(tr.status || "").toLowerCase();

      if (st.includes("scheduled") || st.includes("upcoming")) {
        upcomingProjectTranches.push(tr);
        continue;
      }

      const isPaidToBuilder =
        st.includes("paid") ||
        st.includes("released") ||
        st.includes("confirmed") ||
        st.includes("completed");
      const isEscrowHeld =
        st.includes("held") ||
        st.includes("escrow") ||
        st.includes("ready for your approval") ||
        st.includes("funded") ||
        st.includes("deposited");
      const isRetainage = st.includes("retainage") || st.includes("holdback");

      if (isRetainage) {
        retainageAmount += amt;
      } else if (isPaidToBuilder) {
        disbursedAmount += amt;
        retainageAmount += Math.round(amt * 0.05);
      } else if (isEscrowHeld) {
        inEscrowAmount += amt;
      }

      const deadlineRaw = tr.confirmDeadlineAt || tr.contractorConfirmationDeadline;
      const disbursedRaw = tr.disbursedAt || tr.paidAt;
      const deadlineMs = deadlineRaw
        ? new Date(deadlineRaw).getTime()
        : disbursedRaw
        ? new Date(disbursedRaw).getTime() + 72 * 60 * 60 * 1000
        : NaN;
      const isSlaAutoVerified =
        !Number.isNaN(deadlineMs) && Date.now() >= deadlineMs;
      const computedDaysRemaining = !Number.isNaN(deadlineMs)
        ? Math.max(0, Math.ceil((deadlineMs - Date.now()) / (24 * 60 * 60 * 1000)))
        : 3;

      const mappedStatus: TransactionItem["status"] =
        st.includes("dispute") || st.includes("issue")
          ? "Issue Reported"
          : isPaidToBuilder
          ? tr.contractorConfirmed || isSlaAutoVerified
            ? "Received by Builder"
            : "Sent – Builder to Confirm"
          : "Deposited on Vantaged";

      const mappedType: TransactionItem["type"] = isRetainage
        ? "Final Holdback Released"
        : isEscrowHeld
        ? "Deposited on Vantaged"
        : "Work Payment";

      const refCode =
        tr.bankSessionId ||
        tr.reference ||
        `PAY-${cid.slice(-4).toUpperCase()}-${tr.trancheNumber || 1}`;
      seenRefs.add(refCode);

      txs.push({
        id: `live-tx-${cid}-${tr.id || tr.trancheNumber || refCode}`,
        reference: tr.reference || refCode,
        bankSessionId: tr.bankSessionId || refCode,
        projectId: proj.id,
        projectTitle: proj.title,
        contractorName: proj.contractor?.name || "Verified Builder",
        stageNumber: tr.trancheNumber,
        stageTitle: tr.stageLinked || tr.title || "Milestone Payment",
        type: mappedType,
        amount: amt,
        currency: "NGN",
        date: tr.paidDate || tr.contractorConfirmedDate || tr.dueDate || "Today",
        rawDate: tr.paidAt || tr.createdAt || new Date().toISOString(),
        paymentMethod: "Zenith Bank (Vantaged Escrow)",
        status: mappedStatus,
        contractorConfirmationDeadline: deadlineRaw,
        daysRemaining:
          mappedStatus === "Sent – Builder to Confirm" ? computedDaysRemaining : undefined,
        notes: isSlaAutoVerified
          ? `${tr.notes || "Milestone payout released."} Auto-verified by Vantaged after the 3-day builder confirmation window elapsed with no dispute.`
          : tr.notes || "Synced live from Vantaged milestone escrow ledger.",
      });
    }

    // Place upcoming unpaid tranches into Month +1, +2, +3 sequentially (or by due date if present)
    upcomingProjectTranches
      .sort((a, b) => (Number(a.trancheNumber) || 0) - (Number(b.trancheNumber) || 0))
      .forEach((tr, idx) => {
        const amt = Number(tr.amount) || 0;
        if (amt <= 0) return;
        const bucketIdx = resolveMonthBucketIndex(tr.targetEndDate || tr.dueDate, Math.min(2, idx));
        emptyBuckets[bucketIdx].milestones += amt;
      });

    // If a project has a contract value but no tranche rows yet, spread unpaid balance over next 3 months
    if (tranches.length === 0 && currentContractValue > disbursedAmount + inEscrowAmount) {
      const remaining = currentContractValue - disbursedAmount - inEscrowAmount;
      emptyBuckets[0].milestones += Math.round(remaining * 0.4);
      emptyBuckets[1].milestones += Math.round(remaining * 0.35);
      emptyBuckets[2].milestones += Math.round(remaining * 0.25);
    }

    // Add persisted manual deposits for this project
    const projDeposits = persistedDeposits.filter(
      (d) => d.projectId === proj.id || d.projectTitle === proj.title
    );
    for (const dep of projDeposits) {
      if (seenRefs.has(dep.reference) || seenRefs.has(dep.bankSessionId)) continue;
      seenRefs.add(dep.reference);
      inEscrowAmount += dep.amount;
      txs.push(dep);
    }

    // Add backend /api/payments records matching this project that aren't already in tranches
    const projServerPayments = serverPayments.filter(
      (sp) =>
        (sp.status === "SUCCESS" || sp.status === "TRANSFERRED") &&
        (sp.metadata?.projectId === proj.id ||
          normalizeCanonicalProjectId(sp.metadata?.projectId || "") === cid ||
          sp.metadata?.projectTitle === proj.title)
    );
    for (const sp of projServerPayments) {
      const ref = String(sp.reference || sp.id);
      if (seenRefs.has(ref)) continue;
      seenRefs.add(ref);
      const amt = Number(sp.amountNaira || 0);
      if (amt <= 0) continue;
      const isDeposit = String(sp.purpose || "").includes("deposit");
      if (isDeposit) {
        inEscrowAmount += amt;
      } else {
        disbursedAmount += amt;
      }
      const dt = sp.verifiedAt || sp.createdAt || new Date().toISOString();
      const formatted = formatPaymentTitle(sp, activeTierName);
      txs.push({
        id: `srv-pay-${sp.id || ref}`,
        reference: ref,
        bankSessionId: ref,
        projectId: proj.id,
        projectTitle: proj.title,
        contractorName: proj.contractor?.name || formatted.recipientLabel,
        stageTitle: formatted.title,
        type: isDeposit ? "Deposited on Vantaged" : "Work Payment",
        amount: amt,
        currency: "NGN",
        date: new Date(dt).toLocaleDateString("en-NG", {
          month: "short",
          day: "numeric",
          year: "numeric",
        }),
        rawDate: dt,
        paymentMethod: "Zenith Bank (Vantaged Escrow)",
        status: isDeposit ? "Deposited on Vantaged" : "Received by Builder",
        notes:
          sp.metadata?.platformFeeNaira !== undefined && sp.metadata?.netPayoutNaira !== undefined
            ? `Gross: ₦${Number(sp.metadata.grossAmountNaira || amt).toLocaleString("en-NG")} · Vantaged Escrow Fee (${sp.metadata.platformFeePercent}%): ₦${Number(sp.metadata.platformFeeNaira).toLocaleString("en-NG")} · Net Sent to Builder: ₦${Number(sp.metadata.netPayoutNaira).toLocaleString("en-NG")} (${ref}).`
            : `Verified payment (${ref}) via ${sp.channel || "Vantaged Escrow"}.`,
      });
    }

    const percentDisbursed =
      currentContractValue > 0
        ? Math.min(100, Math.round((disbursedAmount / currentContractValue) * 100))
        : 0;

    summaries.push({
      id: proj.id,
      title: proj.title,
      contractor: proj.contractor?.name || "Verified Builder",
      originalBudget,
      approvedVariations,
      currentContractValue,
      disbursedAmount,
      inEscrowAmount,
      retainageAmount,
      percentDisbursed,
      health: inEscrowAmount > 0 || disbursedAmount > 0 ? "Going Well" : "Payment Coming Up",
    });
  }

  // Include scheduled / pending Site Inspection ticket fees in upcoming forecast
  try {
    const rawTickets = localStorage.getItem(getOwnerScopedKey("vantaged_inspection_tickets"));
    if (rawTickets) {
      const tickets = JSON.parse(rawTickets);
      if (Array.isArray(tickets)) {
        for (const t of tickets) {
          const fee = Number(t.fee) || 0;
          if (fee <= 0) continue;
          const st = String(t.status || "").toLowerCase();
          if (st.includes("cancel") || st.includes("completed") || st.includes("closed")) continue;
          const bucketIdx = resolveMonthBucketIndex(t.scheduledDate || t.date, 0);
          emptyBuckets[bucketIdx].inspections += fee;
        }
      }
    }
  } catch {}

  // Also include any server payments not tied to an active project (e.g. subscription/slot upgrades)
  for (const sp of serverPayments) {
    if (sp.status !== "SUCCESS" && sp.status !== "TRANSFERRED") continue;
    const ref = String(sp.reference || sp.id);
    if (seenRefs.has(ref)) continue;
    const amt = Number(sp.amountNaira || 0);
    if (amt <= 0) continue;
    seenRefs.add(ref);
    const dt = sp.verifiedAt || sp.createdAt || new Date().toISOString();
    const formatted = formatPaymentTitle(sp, activeTierName);
    const isDeposit = String(sp.purpose || "").includes("deposit");
    txs.push({
      id: `srv-pay-other-${sp.id || ref}`,
      reference: ref,
      bankSessionId: ref,
      projectId: sp.metadata?.projectId || "general",
      projectTitle: formatted.projectLabel,
      contractorName: formatted.recipientLabel,
      stageTitle: formatted.title,
      type: isDeposit ? "Deposited on Vantaged" : "Work Payment",
      amount: amt,
      currency: "NGN",
      date: new Date(dt).toLocaleDateString("en-NG", {
        month: "short",
        day: "numeric",
        year: "numeric",
      }),
      rawDate: dt,
      paymentMethod: "Zenith Bank (Vantaged Escrow)",
      status: isDeposit ? "Deposited on Vantaged" : "Received by Builder",
      notes: `${formatted.title} (${ref}).`,
    });
  }

  // Sort transactions newest first
  txs.sort((a, b) => new Date(b.rawDate).getTime() - new Date(a.rawDate).getTime());

  return { summaries, txs, upcomingForecastBuckets: emptyBuckets };
}

export function OwnerTransactionsPage() {
  const searchParams = useSearchParams();
  const searchParam = searchParams?.get("search");
  const scrollRef = useScrollRestoration<HTMLElement>("owner_transactions");
  const { isDemoMode } = useDemoMode();
  const subscription = useOwnerSubscription();
  const [serverPayments, setServerPayments] = useState<any[]>([]);
  const [upcomingForecastBuckets, setUpcomingForecastBuckets] = useState<
    [ForecastMonthBreakdown, ForecastMonthBreakdown, ForecastMonthBreakdown]
  >([
    { milestones: 0, pendingVariations: 0, inspections: 0, subscription: 0 },
    { milestones: 0, pendingVariations: 0, inspections: 0, subscription: 0 },
    { milestones: 0, pendingVariations: 0, inspections: 0, subscription: 0 },
  ]);

  // Pull verified payments from /api/payments in live mode
  useEffect(() => {
    if (isDemoMode || typeof window === "undefined") {
      setServerPayments([]);
      return;
    }
    const session = getOwnerSession();
    if (!session) return;
    const qs = new URLSearchParams();
    if (session.userId) qs.set("ownerId", session.userId);
    if (session.email) qs.set("email", session.email);
    fetch(`/api/payments?${qs.toString()}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (json?.success && Array.isArray(json.data)) {
          setServerPayments(json.data);
        }
      })
      .catch(() => {});
  }, [isDemoMode]);

  const getSourceData = useCallback(() => {
    if (!isDemoMode) {
      return readLiveOwnerFinancials(serverPayments, subscription.tierName);
    }
    // If on starter tier ("owner-private"), strictly limit to 1 project!
    if (subscription.tierId === "owner-private") {
      const singleProj = INITIAL_PROJECT_SUMMARIES.slice(0, 1);
      const singleProjTxs = INITIAL_TRANSACTIONS.filter(
        (t) => t.projectId === "proj-lekki" || t.projectTitle === "Lekki Phase 1 Luxury Villa"
      );
      return {
        summaries: singleProj,
        txs: singleProjTxs,
        upcomingForecastBuckets: [
          { milestones: 0, pendingVariations: 0, inspections: 0, subscription: 0 },
          { milestones: 0, pendingVariations: 0, inspections: 0, subscription: 0 },
          { milestones: 0, pendingVariations: 0, inspections: 0, subscription: 0 },
        ] as [ForecastMonthBreakdown, ForecastMonthBreakdown, ForecastMonthBreakdown],
      };
    }
    const cappedSummaries = INITIAL_PROJECT_SUMMARIES.slice(0, subscription.totalSlots);
    const cappedProjIds = new Set(cappedSummaries.map((s) => s.id));
    const cappedTxs = INITIAL_TRANSACTIONS.filter((t) => cappedProjIds.has(t.projectId));
    return {
      summaries: cappedSummaries,
      txs: cappedTxs,
      upcomingForecastBuckets: [
        { milestones: 0, pendingVariations: 0, inspections: 0, subscription: 0 },
        { milestones: 0, pendingVariations: 0, inspections: 0, subscription: 0 },
        { milestones: 0, pendingVariations: 0, inspections: 0, subscription: 0 },
      ] as [ForecastMonthBreakdown, ForecastMonthBreakdown, ForecastMonthBreakdown],
    };
  }, [isDemoMode, subscription.tierId, subscription.tierName, subscription.totalSlots, serverPayments]);

  const [baseTransactions, setBaseTransactions] = useState<TransactionItem[]>(() => getSourceData().txs);
  const [walletLedgerTxs, setWalletLedgerTxs] = useState<TransactionItem[]>([]);
  const [projectSummaries, setProjectSummaries] = useState<ProjectFinancialSummary[]>(() => getSourceData().summaries);

  // Merge base transactions + Postgres wallet ledger stably so sync events can never wipe wallet deposits
  const transactions = useMemo(() => {
    if (isDemoMode || walletLedgerTxs.length === 0) return baseTransactions;
    const seenRefs = new Set<string>();
    const merged: TransactionItem[] = [];
    for (const tx of [...walletLedgerTxs, ...baseTransactions]) {
      const refKey = String(tx.reference || tx.id);
      if (seenRefs.has(refKey)) continue;
      seenRefs.add(refKey);
      merged.push(tx);
    }
    merged.sort((a, b) => new Date(b.rawDate).getTime() - new Date(a.rawDate).getTime());
    return merged;
  }, [isDemoMode, baseTransactions, walletLedgerTxs]);

  useEffect(() => {
    const sync = () => {
      const data = getSourceData();
      setBaseTransactions(data.txs);
      setProjectSummaries(data.summaries);
      setUpcomingForecastBuckets(data.upcomingForecastBuckets);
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
  }, [getSourceData]);
  
  // Filter & Search states
  const [searchQuery, setSearchQuery] = useState(searchParam || "");
  const [selectedProjectFilter, setSelectedProjectFilter] = useState<string>("All Buildings");
  const [selectedTypeFilter, setSelectedTypeFilter] = useState<string>("All Payment Types");
  const [selectedStatusFilter, setSelectedStatusFilter] = useState<string>("All Statuses");

  useEffect(() => {
    if (searchParam) {
      setSearchQuery(searchParam);
    }
  }, [searchParam]);

  // Selected Transaction Modal
  const [inspectedTx, setInspectedTx] = useState<TransactionItem | null>(null);
  const [isExportNoticeOpen, setIsExportNoticeOpen] = useState(false);
  const [copiedBankCode, setCopiedBankCode] = useState(false);
  const [isReceiptDownloading, setIsReceiptDownloading] = useState(false);
  const [isDownloadModalOpen, setIsDownloadModalOpen] = useState(false);

  // Deposit Funds Modal State
  const [isDepositModalOpen, setIsDepositModalOpen] = useState(false);
  const [depositStep, setDepositStep] = useState<"form" | "confirming" | "success">("form");
  const [selectedBuildingForDeposit, setSelectedBuildingForDeposit] = useState<string>(
    projectSummaries[0]?.title || ""
  );

  useEffect(() => {
    if (
      projectSummaries.length > 0 &&
      !projectSummaries.some((p) => p.title === selectedBuildingForDeposit)
    ) {
      setSelectedBuildingForDeposit(projectSummaries[0].title);
    }
  }, [projectSummaries, selectedBuildingForDeposit]);
  const [depositAmountInput, setDepositAmountInput] = useState<string>("25000000");
  const [depositMethod, setDepositMethod] = useState<"bank_transfer" | "card">("bank_transfer");
  const [copiedDepositAccount, setCopiedDepositAccount] = useState(false);
  const [lastDepositReceipt, setLastDepositReceipt] = useState<{
    reference: string;
    amount: number;
    projectName: string;
    date: string;
  } | null>(null);

  const handleCopyAccount = (accNum: string) => {
    navigator.clipboard?.writeText(accNum);
    setCopiedDepositAccount(true);
    setTimeout(() => {
      setCopiedDepositAccount(false);
    }, 2200);
  };

  // Live Postgres Vantaged Wallet state (hydrated from cache immediately to prevent ₦0 flicker)
  const [mainWalletBalance, setMainWalletBalance] = useState<number>(0);
  const [projectWalletBalances, setProjectWalletBalances] = useState<Record<string, number>>({});
  const [depositError, setDepositError] = useState<string | null>(null);

  // Withdraw to Bank Modal State
  const [isWithdrawModalOpen, setIsWithdrawModalOpen] = useState(false);
  const [withdrawStep, setWithdrawStep] = useState<"form" | "confirming" | "success">("form");
  const [withdrawAmountInput, setWithdrawAmountInput] = useState("");
  const [paystackBanks, setPaystackBanks] = useState<Array<{ name: string; code: string }>>([]);
  const [withdrawBankCode, setWithdrawBankCode] = useState("");
  const [withdrawAccountNumber, setWithdrawAccountNumber] = useState("");
  const [withdrawAccountName, setWithdrawAccountName] = useState("");
  const [isResolvingAccount, setIsResolvingAccount] = useState(false);
  const [withdrawError, setWithdrawError] = useState<string | null>(null);
  const [lastWithdrawReceipt, setLastWithdrawReceipt] = useState<{
    reference: string;
    amountNaira: number;
    bankName: string;
    accountName: string;
    accountNumberMasked: string;
  } | null>(null);

  useEffect(() => {
    if (!isWithdrawModalOpen || paystackBanks.length > 0) return;
    fetchPaystackBanks().then((list) => {
      if (list.length > 0) {
        setPaystackBanks(list);
        if (!withdrawBankCode) setWithdrawBankCode(list[0].code);
      }
    });
  }, [isWithdrawModalOpen, paystackBanks.length, withdrawBankCode]);

  useEffect(() => {
    const cleanNum = withdrawAccountNumber.replace(/\D/g, "");
    if (!withdrawBankCode || cleanNum.length !== 10) {
      setWithdrawAccountName("");
      return;
    }
    let cancelled = false;
    setIsResolvingAccount(true);
    setWithdrawError(null);
    verifyBankAccountNuban(cleanNum, withdrawBankCode).then((res) => {
      if (cancelled) return;
      setIsResolvingAccount(false);
      if (res.ok) {
        setWithdrawAccountName(res.accountName);
      } else {
        setWithdrawAccountName("");
        setWithdrawError(res.error);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [withdrawBankCode, withdrawAccountNumber]);

  const mapWalletLedgerToTxs = useCallback((ledger: any[]): TransactionItem[] => {
    return (Array.isArray(ledger) ? ledger : []).map((entry: any) => ({
      id: entry.id || `wtx-${entry.reference}`,
      reference: entry.reference,
      bankSessionId: entry.reference,
      projectId: entry.projectId || "general",
      projectTitle:
        entry.type === "WALLET_DEPOSIT" || entry.type === "WALLET_WITHDRAWAL"
          ? "Main Vantaged Account"
          : entry.projectTitle || "Building Project",
      contractorName:
        entry.type === "WALLET_DEPOSIT"
          ? "Paystack Bank / Card Deposit"
          : entry.type === "WALLET_WITHDRAWAL"
          ? "Owner Bank Account"
          : entry.type === "PROJECT_TRANSFER"
          ? "Project Escrow Vault"
          : "Vantaged Escrow",
      stageTitle:
        entry.type === "WALLET_DEPOSIT"
          ? "Deposit to Main Vantaged Account"
          : entry.type === "WALLET_WITHDRAWAL"
          ? entry.stageTitle || "Bank Withdrawal from Main Account"
          : entry.type === "PROJECT_TRANSFER"
          ? `Transfer to ${entry.projectTitle || "Project"} Escrow`
          : entry.type === "PROJECT_REFUND"
          ? `Unused Escrow Returned from ${entry.projectTitle || "Completed Project"}`
          : entry.stageTitle || "Project Escrow Movement",
      type:
        entry.type === "STAGE_DISBURSEMENT"
          ? "Work Payment"
          : "Deposited on Vantaged",
      amount: Number(entry.amountNaira || 0),
      currency: "NGN",
      date: entry.createdAt
        ? new Date(entry.createdAt).toLocaleDateString("en-NG", {
            month: "short",
            day: "numeric",
            year: "numeric",
          })
        : "Recent",
      rawDate: entry.createdAt || new Date().toISOString(),
      paymentMethod:
        entry.channel === "card"
          ? "Debit Card"
          : entry.channel === "vantaged_wallet"
          ? "Zenith Bank (Vantaged Escrow)"
          : "Direct Bank Transfer",
      status:
        entry.type === "STAGE_DISBURSEMENT"
          ? "Received by Builder"
          : "Deposited on Vantaged",
      notes: entry.notes || "Verified Paystack / Vantaged Account transaction.",
    }));
  }, []);

  // Hydrate cached wallet snapshot synchronously on mount so balance never flickers to ₦0
  useEffect(() => {
    if (isDemoMode || typeof window === "undefined") return;
    try {
      const raw = localStorage.getItem(getOwnerScopedKey("vantaged_owner_wallet_cache"));
      if (raw) {
        const cached = JSON.parse(raw);
        if (cached && typeof cached === "object") {
          setMainWalletBalance(Number(cached.mainBalanceNaira || 0));
          setProjectWalletBalances(cached.projectBalances || {});
          if (Array.isArray(cached.ledger)) {
            setWalletLedgerTxs(mapWalletLedgerToTxs(cached.ledger));
          }
        }
      }
    } catch {}
  }, [isDemoMode, mapWalletLedgerToTxs]);

  const loadOwnerWallet = useCallback(async () => {
    try {
      const res = await fetch("/api/wallet", { cache: "no-store", credentials: "same-origin" });
      if (!res.ok) return;
      const json = await res.json();
      if (json?.success && json?.data) {
        const nextMain = Number(json.data.mainBalanceNaira || 0);
        const nextProjects = json.data.projectBalances || {};
        const nextLedger = Array.isArray(json.data.ledger) ? json.data.ledger : [];
        setMainWalletBalance(nextMain);
        setProjectWalletBalances(nextProjects);
        setWalletLedgerTxs(mapWalletLedgerToTxs(nextLedger));

        if (!isDemoMode && typeof window !== "undefined") {
          try {
            localStorage.setItem(
              getOwnerScopedKey("vantaged_owner_wallet_cache"),
              JSON.stringify({
                mainBalanceNaira: nextMain,
                projectBalances: nextProjects,
                ledger: nextLedger,
              })
            );
          } catch {}
        }
      }

      // Also pull freshest Owner tranches from Postgres so Contractor "Confirm Receipt" reflects live across devices
      if (!isDemoMode) {
        const trRes = await fetch("/api/project-state?prefix=vantaged_tranches_", {
          cache: "no-store",
        });
        if (trRes.ok) {
          const trJson = await trRes.json();
          const map = trJson?.data;
          if (map && typeof map === "object") {
            let updatedAny = false;
            for (const [k, val] of Object.entries(map)) {
              if (Array.isArray(val)) {
                try {
                  const prevRaw = localStorage.getItem(k);
                  const nextRaw = JSON.stringify(val);
                  if (prevRaw !== nextRaw) {
                    localStorage.setItem(k, nextRaw);
                    updatedAny = true;
                  }
                } catch {}
              }
            }
            if (updatedAny) {
              window.dispatchEvent(new Event("vantaged_storage_update"));
            }
          }
        }
      }
    } catch {}
  }, [isDemoMode, mapWalletLedgerToTxs]);

  const handleExecuteWithdraw = async () => {
    const cleanAmt = Math.round(Number(withdrawAmountInput.replace(/[^0-9]/g, "")) || 0);
    if (cleanAmt < 1000) {
      setWithdrawError("Minimum withdrawal amount is ₦1,000.");
      return;
    }
    if (cleanAmt > mainWalletBalance) {
      setWithdrawError(
        `Insufficient funds in your Main Vantaged Account (Available: ₦${mainWalletBalance.toLocaleString("en-NG")}).`
      );
      return;
    }
    const cleanNum = withdrawAccountNumber.replace(/\D/g, "");
    if (!withdrawBankCode || cleanNum.length !== 10 || !withdrawAccountName) {
      setWithdrawError("Please select your bank and wait for your 10-digit account name to verify.");
      return;
    }

    const selectedBank = paystackBanks.find((b) => b.code === withdrawBankCode);
    setWithdrawError(null);
    setWithdrawStep("confirming");

    try {
      const res = await fetch("/api/wallet/withdraw", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          amountNaira: cleanAmt,
          bankCode: withdrawBankCode,
          bankName: selectedBank?.name || "Nigerian Bank",
          accountNumber: cleanNum,
          accountName: withdrawAccountName,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setWithdrawStep("form");
        setWithdrawError(json?.error || "Could not process bank withdrawal.");
        return;
      }

      await loadOwnerWallet();
      setLastWithdrawReceipt({
        reference: json.data.reference,
        amountNaira: json.data.amountNaira,
        bankName: json.data.bankName,
        accountName: json.data.accountName,
        accountNumberMasked: json.data.accountNumberMasked,
      });
      setWithdrawStep("success");
    } catch {
      setWithdrawStep("form");
      setWithdrawError("Network error while processing bank withdrawal.");
    }
  };

  useEffect(() => {
    void loadOwnerWallet();
    const onFocus = () => void loadOwnerWallet();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [loadOwnerWallet]);

  // Verify Paystack return callback for Main Vantaged Account Deposit
  useEffect(() => {
    verifyPaystackCallback().then(async (result) => {
      if (!result.checked) return;
      if (result.success && result.data) {
        const paidAmount = Number(result.data.amountNaira || 0);
        const ref = String(result.data.reference || `PSTK-${Date.now()}`);
        await loadOwnerWallet();
        setLastDepositReceipt({
          reference: ref,
          amount: paidAmount,
          projectName: "Main Vantaged Account",
          date: "Today, Just now",
        });
        setDepositError(null);
        setDepositStep("success");
        setIsDepositModalOpen(true);
      } else if (result.error) {
        setDepositError(result.error);
        setDepositStep("form");
        setIsDepositModalOpen(true);
      }
    });
  }, [loadOwnerWallet]);

  const handleExecuteDeposit = async () => {
    const rawVal = depositAmountInput.replace(/[^0-9]/g, "");
    const parsedAmount = Math.max(100, parseInt(rawVal, 10) || 0);
    if (parsedAmount < 100) {
      setDepositError("Please enter an amount of at least ₦100.");
      return;
    }

    setDepositError(null);
    setDepositStep("confirming");

    const session = getOwnerSession();
    const res = await startPaystackCheckout({
      email: session?.email || "owner@vantaged.io",
      amountNaira: parsedAmount,
      purpose: "wallet_deposit",
      callbackPath: "/owner/transactions",
      channels:
        depositMethod === "bank_transfer"
          ? ["bank_transfer", "bank", "ussd", "card"]
          : ["card", "bank_transfer", "bank"],
      metadata: {
        ownerId: session?.userId,
        depositMethod,
        destination: "main_vantaged_account",
      },
    });

    if (!res.ok) {
      setDepositStep("form");
      setDepositError(res.error);
    }
  };

  // Aggregated Totals
  const totalCommittedBudget = useMemo(() => {
    return projectSummaries.reduce((acc, p) => acc + p.currentContractValue, 0);
  }, [projectSummaries]);

  const totalDisbursed = useMemo(() => {
    if (isDemoMode) {
      return projectSummaries.reduce((acc, p) => acc + p.disbursedAmount, 0);
    }
    const projectDisbursed = projectSummaries.reduce((acc, p) => acc + p.disbursedAmount, 0);
    const nonProjectPaid = transactions
      .filter((t) => t.projectId === "general" && t.type !== "Deposited on Vantaged")
      .reduce((acc, t) => acc + (Number(t.amount) || 0), 0);
    return projectDisbursed + nonProjectPaid;
  }, [isDemoMode, projectSummaries, transactions]);

  const totalInEscrow = useMemo(() => {
    if (isDemoMode) {
      return projectSummaries.reduce((acc, p) => acc + p.inEscrowAmount, 0);
    }
    const fundedProjectsTotal = Object.values(projectWalletBalances).reduce(
      (sum, v) => sum + (Number(v) || 0),
      0
    );
    const liveWalletTotal = mainWalletBalance + fundedProjectsTotal;
    if (liveWalletTotal > 0) {
      return liveWalletTotal;
    }
    return projectSummaries.reduce((acc, p) => acc + p.inEscrowAmount, 0);
  }, [isDemoMode, projectSummaries, mainWalletBalance, projectWalletBalances]);

  const totalRetainage = useMemo(() => {
    return projectSummaries.reduce((acc, p) => acc + p.retainageAmount, 0);
  }, [projectSummaries]);

  const totalPendingAction = useMemo(() => {
    return transactions
      .filter((t) => t.status === "Sent – Builder to Confirm" || t.status === "Issue Reported")
      .reduce((acc, t) => acc + t.amount, 0);
  }, [transactions]);

  const disbursedPercentage =
    totalCommittedBudget > 0
      ? Math.round((totalDisbursed / totalCommittedBudget) * 100)
      : 0;

  // Real Month-by-Month Spending & Multi-Source 3-Month Forecast Series
  const monthlySeries = useMemo(() => {
    if (isDemoMode) {
      return {
        bars: [
          { label: "May", amount: 35_000_000, isCurrent: false, isEstimate: false, breakdown: null as ForecastMonthBreakdown | null },
          { label: "Jun", amount: 48_000_000, isCurrent: false, isEstimate: false, breakdown: null as ForecastMonthBreakdown | null },
          { label: "Jul", amount: 58_000_000, isCurrent: false, isEstimate: false, breakdown: null as ForecastMonthBreakdown | null },
          { label: "Aug", amount: 72_000_000, isCurrent: false, isEstimate: false, breakdown: null as ForecastMonthBreakdown | null },
          { label: "Sep", amount: 92_000_000, isCurrent: false, isEstimate: false, breakdown: null as ForecastMonthBreakdown | null },
          { label: "Oct", amount: 80_000_000, isCurrent: true, isEstimate: false, breakdown: null as ForecastMonthBreakdown | null },
          { label: "Nov (est)", amount: 65_000_000, isCurrent: false, isEstimate: true, breakdown: { milestones: 64_935_000, pendingVariations: 0, inspections: 0, subscription: 65_000 } },
          { label: "Dec (est)", amount: 52_000_000, isCurrent: false, isEstimate: true, breakdown: { milestones: 51_935_000, pendingVariations: 0, inspections: 0, subscription: 65_000 } },
          { label: "Jan (est)", amount: 40_000_000, isCurrent: false, isEstimate: true, breakdown: { milestones: 39_935_000, pendingVariations: 0, inspections: 0, subscription: 65_000 } },
        ],
        avgMonthlySpend: 64_200_000,
        next3MonthsTotal: 157_000_000,
        next3MonthsBreakdown: {
          milestones: 156_805_000,
          pendingVariations: 0,
          inspections: 0,
          subscription: 195_000,
        },
      };
    }

    const now = new Date();
    const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const buckets: Array<{
      key: string;
      label: string;
      amount: number;
      isCurrent: boolean;
      isEstimate: boolean;
      breakdown: ForecastMonthBreakdown | null;
    }> = [];

    // 6-month history window ending with current month
    for (let offset = -5; offset <= 0; offset++) {
      const d = new Date(now.getFullYear(), now.getMonth() + offset, 1);
      const key = `${d.getFullYear()}-${d.getMonth()}`;
      buckets.push({
        key,
        label: monthNames[d.getMonth()],
        amount: 0,
        isCurrent: offset === 0,
        isEstimate: false,
        breakdown: null,
      });
    }

    // Sum actual spent/paid-out transactions into their real calendar month
    // (Exclude deposits held on Vantaged — money in your Vantaged wallet/escrow is not spent yet!)
    for (const tx of transactions) {
      if (tx.type === "Deposited on Vantaged" || tx.status === "Deposited on Vantaged") {
        continue;
      }
      const dt = new Date(tx.rawDate);
      const validDate = !isNaN(dt.getTime()) ? dt : now;
      const key = `${validDate.getFullYear()}-${validDate.getMonth()}`;
      const bucket = buckets.find((b) => b.key === key);
      if (bucket) {
        bucket.amount += Number(tx.amount) || 0;
      }
    }

    const activePaidMonths = buckets.filter((b) => b.amount > 0);
    const totalPaidAcrossMonths = activePaidMonths.reduce((s, b) => s + b.amount, 0);
    const avgMonthlySpend =
      activePaidMonths.length > 0
        ? Math.round(totalPaidAcrossMonths / activePaidMonths.length)
        : 0;

    // Monthly recurring subscription cost from active Owner plan
    const monthlySubscriptionCost = parseNairaNumber(subscription.priceMonthlyNGN);

    const totals3m: ForecastMonthBreakdown = {
      milestones: 0,
      pendingVariations: 0,
      inspections: 0,
      subscription: 0,
    };

    for (let offset = 1; offset <= 3; offset++) {
      const d = new Date(now.getFullYear(), now.getMonth() + offset, 1);
      const src = upcomingForecastBuckets[offset - 1];
      const bd: ForecastMonthBreakdown = {
        milestones: src.milestones,
        pendingVariations: src.pendingVariations,
        inspections: src.inspections,
        subscription: monthlySubscriptionCost,
      };
      const total = bd.milestones + bd.pendingVariations + bd.inspections + bd.subscription;

      totals3m.milestones += bd.milestones;
      totals3m.pendingVariations += bd.pendingVariations;
      totals3m.inspections += bd.inspections;
      totals3m.subscription += bd.subscription;

      buckets.push({
        key: `${d.getFullYear()}-${d.getMonth()}-est`,
        label: `${monthNames[d.getMonth()]} (est)`,
        amount: total,
        isCurrent: false,
        isEstimate: true,
        breakdown: bd,
      });
    }

    const next3MonthsTotal =
      totals3m.milestones +
      totals3m.pendingVariations +
      totals3m.inspections +
      totals3m.subscription;

    return {
      bars: buckets,
      avgMonthlySpend,
      next3MonthsTotal,
      next3MonthsBreakdown: totals3m,
    };
  }, [isDemoMode, transactions, upcomingForecastBuckets, subscription.priceMonthlyNGN]);

  const maxMonthlyBarAmount = useMemo(() => {
    const max = Math.max(...monthlySeries.bars.map((b) => b.amount), 0);
    return max > 0 ? max : 1;
  }, [monthlySeries]);

  // Real "Where Your Money Is Going" Breakdown (Actual Spent + Upcoming Projected)
  const [breakdownMode, setBreakdownMode] = useState<"spent" | "upcoming">("spent");

  const spendingBreakdown = useMemo(() => {
    if (isDemoMode) {
      return {
        mode: "spent" as const,
        totalTracked: totalDisbursed,
        items: [
          { label: "Walls & Concrete Decking", subtitle: "Construction Stages", amount: 268_800_000, percent: 42, color: "bg-[var(--vt-color-orange-500,#EF5F18)]" },
          { label: "Foundation & Ground Digging", subtitle: "Construction Stages", amount: 166_400_000, percent: 26, color: "bg-[var(--vt-color-indigo-900,#261A66)]" },
          { label: "Pipes, Wiring & Plumbing", subtitle: "MEP Milestones", amount: 115_200_000, percent: 18, color: "bg-[var(--vt-color-indigo-500,#5E4DB2)]" },
          { label: "Finishing: Painting, Tiles & Windows", subtitle: "Finishing Stages", amount: 64_000_000, percent: 10, color: "bg-[var(--vt-color-green-600,#248246)]" },
          { label: "Extra Work Added Later", subtitle: "Approved Variations", amount: 25_600_000, percent: 4, color: "bg-[var(--vt-color-orange-400,#FA8747)]" },
        ],
      };
    }

    const palette = [
      "bg-[var(--vt-color-orange-500,#EF5F18)]",
      "bg-[var(--vt-color-indigo-900,#261A66)]",
      "bg-[var(--vt-color-indigo-500,#5E4DB2)]",
      "bg-[var(--vt-color-green-600,#248246)]",
      "bg-[var(--vt-color-orange-400,#FA8747)]",
    ];

    // Build Actual Spent buckets (tracking payment count so multiple payments of the same item are crystal clear)
    const spentMap = new Map<string, { amount: number; count: number; lastAmount: number; subtitle: string }>();
    for (const tx of transactions) {
      const amt = Number(tx.amount) || 0;
      if (amt <= 0) continue;
      const label =
        tx.type === "Deposited on Vantaged"
          ? `Escrow Deposit · ${tx.projectTitle}`
          : tx.stageTitle || tx.projectTitle || tx.type;
      const baseSubtitle =
        tx.stageTitle.toLowerCase().includes("plan") || tx.stageTitle.toLowerCase().includes("slot")
          ? "Account & Subscription"
          : tx.projectTitle;
      const existing = spentMap.get(label);
      spentMap.set(label, {
        amount: (existing?.amount || 0) + amt,
        count: (existing?.count || 0) + 1,
        lastAmount: amt,
        subtitle: baseSubtitle,
      });
    }

    const spentTotal = Array.from(spentMap.values()).reduce((s, v) => s + v.amount, 0);

    // Build Upcoming Projected buckets (where money may go over next 3 months)
    const upcomingRaw: Array<{ label: string; subtitle: string; amount: number }> = [];
    if (monthlySeries.next3MonthsBreakdown.milestones > 0) {
      upcomingRaw.push({
        label: "Upcoming Project Stages",
        subtitle: "Scheduled builder milestones",
        amount: monthlySeries.next3MonthsBreakdown.milestones,
      });
    }
    if (monthlySeries.next3MonthsBreakdown.pendingVariations > 0) {
      upcomingRaw.push({
        label: "Pending Extra Work Requests",
        subtitle: "Awaiting your approval",
        amount: monthlySeries.next3MonthsBreakdown.pendingVariations,
      });
    }
    if (monthlySeries.next3MonthsBreakdown.subscription > 0) {
      upcomingRaw.push({
        label: `${subscription.tierName} Plan (3 Months)`,
        subtitle: `${subscription.priceMonthlyNGN}/month × 3 months`,
        amount: monthlySeries.next3MonthsBreakdown.subscription,
      });
    }
    if (monthlySeries.next3MonthsBreakdown.inspections > 0) {
      upcomingRaw.push({
        label: "Scheduled Site Inspections",
        subtitle: "Independent engineer visits",
        amount: monthlySeries.next3MonthsBreakdown.inspections,
      });
    }

    const upcomingTotal = upcomingRaw.reduce((s, v) => s + v.amount, 0);

    // Auto-show Upcoming if user hasn't spent anything yet but has upcoming costs
    const activeMode: "spent" | "upcoming" =
      breakdownMode === "upcoming" || (spentTotal === 0 && upcomingTotal > 0)
        ? "upcoming"
        : "spent";

    if (activeMode === "upcoming") {
      if (upcomingTotal <= 0) {
        return { mode: "upcoming" as const, totalTracked: 0, items: [] };
      }
      const items = upcomingRaw
        .sort((a, b) => b.amount - a.amount)
        .slice(0, 5)
        .map((entry, idx) => ({
          label: entry.label,
          subtitle: entry.subtitle,
          amount: entry.amount,
          percent: Math.max(1, Math.round((entry.amount / upcomingTotal) * 100)),
          color: palette[idx % palette.length],
        }));
      return { mode: "upcoming" as const, totalTracked: upcomingTotal, items };
    }

    if (spentTotal <= 0) {
      return { mode: "spent" as const, totalTracked: 0, items: [] };
    }

    const items = Array.from(spentMap.entries())
      .sort((a, b) => b[1].amount - a[1].amount)
      .slice(0, 5)
      .map(([label, info], idx) => ({
        label,
        subtitle:
          info.count > 1
            ? `${info.subtitle} · ${info.count} payments (${formatNaira(info.lastAmount)} each)`
            : info.subtitle,
        amount: info.amount,
        percent: Math.max(1, Math.round((info.amount / spentTotal) * 100)),
        color: palette[idx % palette.length],
      }));

    return { mode: "spent" as const, totalTracked: spentTotal, items };
  }, [
    isDemoMode,
    transactions,
    totalDisbursed,
    monthlySeries,
    breakdownMode,
    subscription.tierName,
    subscription.priceMonthlyNGN,
  ]);

  // Filtered transactions list
  const filteredTransactions = useMemo(() => {
    return transactions.filter((t) => {
      if (selectedProjectFilter !== "All Buildings" && t.projectTitle !== selectedProjectFilter) {
        return false;
      }
      if (selectedTypeFilter !== "All Payment Types" && t.type !== selectedTypeFilter) {
        return false;
      }
      if (selectedStatusFilter !== "All Statuses" && t.status !== selectedStatusFilter) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesRef = t.reference.toLowerCase().includes(q);
        const matchesSession = t.bankSessionId.toLowerCase().includes(q);
        const matchesProject = t.projectTitle.toLowerCase().includes(q);
        const matchesContractor = t.contractorName.toLowerCase().includes(q);
        const matchesStage = t.stageTitle.toLowerCase().includes(q);
        if (!matchesRef && !matchesSession && !matchesProject && !matchesContractor && !matchesStage) {
          return false;
        }
      }
      return true;
    });
  }, [transactions, selectedProjectFilter, selectedTypeFilter, selectedStatusFilter, searchQuery]);

  const handleExportStatement = () => {
    setIsExportNoticeOpen(true);
    setTimeout(() => {
      setIsExportNoticeOpen(false);
    }, 4000);
  };

  return (
    <div
      style={{ fontFamily: "'Outfit', var(--vt-font-sans), sans-serif" }}
      className="flex h-screen w-screen max-w-full max-h-full overflow-hidden bg-[var(--vt-color-background-subtle,#F7F7FA)] text-[var(--vt-color-text-default,#261A66)] select-none relative"
    >
      {/* Decorative subtle background lines */}
      <div className="absolute inset-0 pointer-events-none opacity-30 z-0 overflow-hidden">
        <svg className="w-full h-full" viewBox="0 0 1440 900" fill="none" preserveAspectRatio="none">
          <path
            d="M-100 300 C 400 150, 800 500, 1500 200"
            stroke="var(--vt-color-neutral-300,#CBC8DA)"
            strokeWidth="1.2"
            fill="none"
          />
          <path
            d="M-50 700 C 500 600, 900 800, 1600 550"
            stroke="var(--vt-color-neutral-300,#CBC8DA)"
            strokeWidth="1.2"
            fill="none"
          />
          <circle cx="1200" cy="400" r="4" fill="var(--vt-color-orange-500,#EF5F18)" fillOpacity="0.5" />
        </svg>
      </div>

      {/* ── Left Sidebar Navigation ── */}
      <SidebarNav currentActiveItem="transactions" />

      {/* ── Main Workspace ── */}
      <main
        ref={scrollRef}
        style={{ fontFamily: "'Outfit', var(--vt-font-sans), sans-serif" }}
        className="relative z-10 flex-1 h-full max-h-screen overflow-y-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-5 flex flex-col gap-5 sm:gap-6 pb-24 md:pb-6"
      >
        {/* Top Header Navigation Bar */}
        <HeaderBar
          leftSlot={
            <Link
              href="/owner/dashboard"
              title="Back to Dashboard"
              className="w-8 h-8 rounded-lg bg-white hover:bg-[var(--vt-color-orange-50,#FFF4EE)] border border-[var(--vt-color-border-default,#E2E0EC)] hover:border-[var(--vt-color-orange-300,#FBA674)] text-[var(--vt-color-indigo-900,#261A66)] hover:text-[var(--vt-color-orange-700,#B33C08)] flex items-center justify-center transition-all shadow-2xs cursor-pointer"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <line x1="19" y1="12" x2="5" y2="12" />
                <polyline points="12 19 5 12 12 5" />
              </svg>
            </Link>
          }
        />

        {/* ── Page Header ── */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-black text-[var(--vt-color-indigo-900,#261A66)] tracking-tight">
              Payments & Building Costs
            </h1>
            <p className="text-xs sm:text-sm text-[var(--vt-color-neutral-600,#5E5A7D)] max-w-2xl mt-1 leading-relaxed">
              A simple, clear record of all money spent on your building projects. See what you have paid, what is safely kept in the bank, and what payments are coming up next.
            </p>
          </div>

          {/* Quick Actions (Download Summary & Deposit Funds) */}
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setIsDownloadModalOpen(true)}
              className="h-9 px-3.5 rounded-md bg-white hover:bg-[var(--vt-color-neutral-50,#F7F7FA)] border border-[var(--vt-color-border-default,#E2E0EC)] text-xs font-bold text-[var(--vt-color-indigo-900,#261A66)] flex items-center gap-2 transition-all shadow-2xs cursor-pointer active:scale-98"
            >
              <svg className="w-3.5 h-3.5 text-[var(--vt-color-neutral-500,#7C7894)]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              <span>Download Payment Summary</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setWithdrawError(null);
                setWithdrawStep("form");
                setWithdrawAmountInput(mainWalletBalance > 0 ? String(mainWalletBalance) : "");
                setIsWithdrawModalOpen(true);
              }}
              className="h-9 px-3.5 rounded-md bg-white hover:bg-[var(--vt-color-neutral-50,#F7F7FA)] border border-[var(--vt-color-border-default,#E2E0EC)] text-xs font-bold text-[var(--vt-color-indigo-900,#261A66)] flex items-center gap-1.5 transition-all shadow-2xs cursor-pointer active:scale-98"
            >
              <svg className="w-3.5 h-3.5 text-[var(--vt-color-indigo-700,#43379A)]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <path d="M12 19V5M5 12l7-7 7 7" />
              </svg>
              <span>Withdraw to Bank</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setDepositStep("form");
                setIsDepositModalOpen(true);
              }}
              className="h-9 px-4 rounded-md bg-[var(--vt-color-orange-500,#EF5F18)] hover:bg-[var(--vt-color-orange-600,#D84C0B)] text-white text-xs font-extrabold flex items-center gap-1.5 transition-all shadow-2xs cursor-pointer active:scale-98"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
              <span>Deposit Funds</span>
            </button>
          </div>
        </div>

        {/* Live Export Notice */}
        {isExportNoticeOpen && (
          <div className="animate-in fade-in slide-in-from-top-2 duration-200 px-4 py-2.5 rounded-xl bg-[var(--vt-color-green-50,#E9F6EC)] text-[var(--vt-color-green-800,#17512F)] border border-[var(--vt-color-green-200,#A3D9B1)] text-xs font-bold shadow-2xs flex items-center justify-between">
            <div className="flex items-center gap-2">
              <svg className="w-4 h-4 text-[var(--vt-color-green-600,#248246)]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <polyline points="20 6 9 17 4 12" />
              </svg>
              <span>Payment summary ready! You can save or print this to share with family or your bank.</span>
            </div>
            <button
              type="button"
              onClick={() => setIsExportNoticeOpen(false)}
              className="text-[11px] underline hover:text-[var(--vt-color-green-900,#0F3620)] cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* ── 5 Simplified Summary Cards (Portaled Tooltips Above Navbar) ── */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
          {/* Card 1: Total Agreed Budget */}
          <div className="bg-white p-4.5 rounded-2xl border border-[var(--vt-color-border-default,#E2E0EC)] shadow-2xs group hover:border-[var(--vt-color-orange-300,#FBA674)] transition-all flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--vt-color-neutral-400,#A3A0B8)]">
                Total Agreed Budget
              </span>
              <VantagedTooltip content="The full cost agreed with builders across your active projects, plus any extra work you approved.">
                <button
                  type="button"
                  aria-label="More information"
                  className="w-4 h-4 rounded-full bg-[var(--vt-color-neutral-100,#EFEEF5)] hover:bg-[var(--vt-color-neutral-200,#E2E0EC)] text-[var(--vt-color-neutral-500,#7C7894)] hover:text-[var(--vt-color-indigo-900,#261A66)] text-[10px] font-bold flex items-center justify-center cursor-help transition-colors leading-none select-none shrink-0"
                >
                  ?
                </button>
              </VantagedTooltip>
            </div>
            <div className="text-xl sm:text-2xl font-black text-[var(--vt-color-indigo-900,#261A66)] mt-2 tracking-tight">
              {formatNaira(totalCommittedBudget)}
            </div>
          </div>

          {/* Card 2: Money Paid Out */}
          <div className="bg-white p-4.5 rounded-2xl border border-[var(--vt-color-border-default,#E2E0EC)] shadow-2xs group hover:border-[var(--vt-color-green-300,#A3D9B1)] transition-all flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--vt-color-neutral-400,#A3A0B8)]">
                Money Paid Out
              </span>
              <VantagedTooltip content="Total money already paid to builders for verified stages, plus subscription and account add-on payments.">
                <button
                  type="button"
                  aria-label="More information"
                  className="w-4 h-4 rounded-full bg-[var(--vt-color-neutral-100,#EFEEF5)] hover:bg-[var(--vt-color-neutral-200,#E2E0EC)] text-[var(--vt-color-neutral-500,#7C7894)] hover:text-[var(--vt-color-indigo-900,#261A66)] text-[10px] font-bold flex items-center justify-center cursor-help transition-colors leading-none select-none shrink-0"
                >
                  ?
                </button>
              </VantagedTooltip>
            </div>
            <div className="text-xl sm:text-2xl font-black text-[var(--vt-color-indigo-900,#261A66)] mt-2 tracking-tight">
              {formatNaira(totalDisbursed)}
            </div>
          </div>

          {/* Card 3: Money Deposited on Vantaged */}
          <div className="bg-white p-4.5 rounded-2xl border border-[var(--vt-color-border-default,#E2E0EC)] shadow-2xs group hover:border-[var(--vt-color-orange-300,#FBA674)] transition-all flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--vt-color-neutral-400,#A3A0B8)]">
                Money Deposited on Vantaged
              </span>
              <VantagedTooltip content="Money you have deposited into your secure project escrow on Vantaged. Builders cannot touch this until your engineer inspects the site and you approve release.">
                <button
                  type="button"
                  aria-label="More information"
                  className="w-4 h-4 rounded-full bg-[var(--vt-color-neutral-100,#EFEEF5)] hover:bg-[var(--vt-color-neutral-200,#E2E0EC)] text-[var(--vt-color-neutral-500,#7C7894)] hover:text-[var(--vt-color-indigo-900,#261A66)] text-[10px] font-bold flex items-center justify-center cursor-help transition-colors leading-none select-none shrink-0"
                >
                  ?
                </button>
              </VantagedTooltip>
            </div>
            <div className="text-xl sm:text-2xl font-black text-[var(--vt-color-orange-600,#D84C0B)] mt-2 tracking-tight">
              {formatNaira(totalInEscrow)}
            </div>
            {!isDemoMode && (
              <div className="text-[10.5px] font-semibold text-[var(--vt-color-neutral-500,#7C7894)] mt-1">
                Main: {formatNaira(mainWalletBalance)} · Projects:{" "}
                {formatNaira(
                  Object.values(projectWalletBalances).reduce(
                    (sum, v) => sum + (Number(v) || 0),
                    0
                  )
                )}
              </div>
            )}
          </div>

          {/* Card 4: Final Security Hold (5%) */}
          <div className="bg-white p-4.5 rounded-2xl border border-[var(--vt-color-border-default,#E2E0EC)] shadow-2xs group hover:border-[var(--vt-color-indigo-300,#ADA5DE)] transition-all flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--vt-color-neutral-400,#A3A0B8)]">
                Final Security Hold (5%)
              </span>
              <VantagedTooltip content="5% of every stage payment is held back until the building is 100% finished so any defects or snags are fixed before final release.">
                <button
                  type="button"
                  aria-label="More information"
                  className="w-4 h-4 rounded-full bg-[var(--vt-color-neutral-100,#EFEEF5)] hover:bg-[var(--vt-color-neutral-200,#E2E0EC)] text-[var(--vt-color-neutral-500,#7C7894)] hover:text-[var(--vt-color-indigo-900,#261A66)] text-[10px] font-bold flex items-center justify-center cursor-help transition-colors leading-none select-none shrink-0"
                >
                  ?
                </button>
              </VantagedTooltip>
            </div>
            <div className="text-xl sm:text-2xl font-black text-[var(--vt-color-indigo-900,#261A66)] mt-2 tracking-tight">
              {formatNaira(totalRetainage)}
            </div>
          </div>

          {/* Card 5: Waiting on Builder (3-Day Clock) */}
          <div className="bg-[var(--vt-color-orange-50,#FFF4EE)] p-4.5 rounded-2xl border border-[var(--vt-color-orange-200,#FDCAA9)] shadow-2xs flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--vt-color-orange-700,#B33C08)]">
                Waiting on Builder
              </span>
              <VantagedTooltip content="Money you approved and sent to a builder. Builders have 3 days to confirm receipt — if they don't confirm within 3 days, Vantaged automatically marks it as verified and received.">
                <button
                  type="button"
                  aria-label="More information"
                  className="w-4 h-4 rounded-full bg-[var(--vt-color-orange-200,#FDCAA9)]/70 hover:bg-[var(--vt-color-orange-300,#FBA674)] text-[var(--vt-color-orange-800,#8F320D)] text-[10px] font-bold flex items-center justify-center cursor-help transition-colors leading-none select-none shrink-0"
                >
                  ?
                </button>
              </VantagedTooltip>
            </div>
            <div className="text-xl sm:text-2xl font-black text-[var(--vt-color-orange-900,#722306)] mt-2 tracking-tight">
              {formatNaira(totalPendingAction)}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Left 2 Cols: Monthly Spending & Future Costs Graph */}
          <div className="lg:col-span-2 bg-white rounded-2xl border border-[var(--vt-color-border-default,#E2E0EC)] p-5 sm:p-6 shadow-2xs flex flex-col gap-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-base sm:text-lg font-bold text-[var(--vt-color-indigo-900,#261A66)]">
                  Money Spent Month-by-Month &amp; What&apos;s Coming Next
                </h3>
                <p className="text-xs text-[var(--vt-color-neutral-500,#7C7894)] mt-0.5">
                  How much you spent each month and what you will need to pay over the next 3 months
                </p>
              </div>
              <div className="flex items-center gap-3 text-xs">
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[var(--vt-color-orange-500,#EF5F18)]" />
                  <span className="text-[var(--vt-color-neutral-600,#5E5A7D)] font-semibold">Money Paid</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[var(--vt-color-indigo-400,#7768B4)]" />
                  <span className="text-[var(--vt-color-neutral-600,#5E5A7D)] font-semibold">Coming Up (Estimated)</span>
                </div>
              </div>
            </div>

            {/* Visual Graph (100% Real Monthly Data + Multi-Source 3-Month Prediction) */}
            <div className="h-56 w-full pt-4 flex flex-col justify-end">
              <div className="grid grid-cols-9 h-full items-end gap-2 sm:gap-4 px-2 border-b border-[var(--vt-color-border-default,#E2E0EC)] pb-2">
                {monthlySeries.bars.map((bar) => {
                  const pct =
                    bar.amount > 0
                      ? Math.max(10, Math.round((bar.amount / maxMonthlyBarAmount) * 84))
                      : 0;
                  return (
                    <div
                      key={bar.label}
                      className="flex flex-col items-center gap-1.5 h-full justify-end group relative"
                    >
                      {bar.isCurrent && (
                        <div className="absolute -top-3 px-1.5 py-0.5 rounded bg-[var(--vt-color-orange-500,#EF5F18)] text-white text-[9px] font-extrabold whitespace-nowrap">
                          This Month
                        </div>
                      )}

                      {/* Rich portaled hover breakdown popover for estimated upcoming months */}
                      {bar.isEstimate && bar.breakdown && bar.amount > 0 ? (
                        <VantagedTooltip
                          wrapperClassName="w-full h-full flex flex-col items-center justify-end gap-1.5"
                          maxWidthClass="w-48"
                          content={
                            <div className="flex flex-col gap-1">
                              <span className="font-extrabold text-[#FBA674] border-b border-white/10 pb-1">
                                {bar.label} · {formatNaira(bar.amount)}
                              </span>
                              {bar.breakdown.milestones > 0 && (
                                <div className="flex justify-between gap-2">
                                  <span className="text-white/75">Project Stages</span>
                                  <span className="font-bold tabular-nums">{formatNaira(bar.breakdown.milestones)}</span>
                                </div>
                              )}
                              {bar.breakdown.pendingVariations > 0 && (
                                <div className="flex justify-between gap-2">
                                  <span className="text-white/75">Extra Work</span>
                                  <span className="font-bold tabular-nums">{formatNaira(bar.breakdown.pendingVariations)}</span>
                                </div>
                              )}
                              {bar.breakdown.inspections > 0 && (
                                <div className="flex justify-between gap-2">
                                  <span className="text-white/75">Site Inspections</span>
                                  <span className="font-bold tabular-nums">{formatNaira(bar.breakdown.inspections)}</span>
                                </div>
                              )}
                              {bar.breakdown.subscription > 0 && (
                                <div className="flex justify-between gap-2">
                                  <span className="text-white/75">Subscription</span>
                                  <span className="font-bold tabular-nums">{formatNaira(bar.breakdown.subscription)}</span>
                                </div>
                              )}
                            </div>
                          }
                        >
                          <span className="text-[10px] font-bold text-[var(--vt-color-indigo-600,#483699)] opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap">
                            {formatNaira(bar.amount)}
                          </span>
                          <div
                            style={{ height: pct > 0 ? `${pct}%` : "3px" }}
                            className="w-full max-w-[28px] rounded-t-md transition-all bg-[var(--vt-color-indigo-300,#ADA5DE)]/60 border-t-2 border-dashed border-[var(--vt-color-indigo-600,#483699)]"
                          />
                          <span className="text-[11px] font-semibold text-[var(--vt-color-neutral-500,#7C7894)] whitespace-nowrap">
                            {bar.label}
                          </span>
                        </VantagedTooltip>
                      ) : (
                        <>
                          <span
                            className={`text-[10px] font-bold transition-opacity whitespace-nowrap ${
                              bar.isCurrent
                                ? "text-[var(--vt-color-orange-600,#D84C0B)]"
                                : bar.isEstimate
                                ? "text-[var(--vt-color-indigo-600,#483699)] opacity-0 group-hover:opacity-100"
                                : "text-[var(--vt-color-neutral-500,#7C7894)] opacity-0 group-hover:opacity-100"
                            }`}
                          >
                            {bar.amount > 0 ? formatNaira(bar.amount) : "₦0"}
                          </span>
                          <div
                            style={{ height: pct > 0 ? `${pct}%` : "3px" }}
                            className={`w-full max-w-[28px] rounded-t-md transition-all ${
                              bar.isEstimate
                                ? "bg-[var(--vt-color-indigo-300,#ADA5DE)]/60 border-t-2 border-dashed border-[var(--vt-color-indigo-600,#483699)]"
                                : bar.isCurrent
                                ? "bg-[var(--vt-color-orange-500,#EF5F18)] shadow-xs ring-2 ring-[var(--vt-color-orange-200,#FDCAA9)]"
                                : bar.amount > 0
                                ? "bg-[var(--vt-color-orange-500,#EF5F18)]/80 group-hover:bg-[var(--vt-color-orange-500,#EF5F18)]"
                                : "bg-[var(--vt-color-neutral-200,#E2E0EC)]"
                            }`}
                          />
                          <span
                            className={`text-[11px] whitespace-nowrap ${
                              bar.isCurrent
                                ? "font-bold text-[var(--vt-color-indigo-900,#261A66)]"
                                : "font-semibold text-[var(--vt-color-neutral-500,#7C7894)]"
                            }`}
                          >
                            {bar.label}
                          </span>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* 3-Month Forecast Breakdown Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 text-[11px] text-[var(--vt-color-neutral-500,#7C7894)] font-medium">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-bold text-[var(--vt-color-indigo-900,#261A66)]">
                    Next 3-mo forecast: {formatNaira(monthlySeries.next3MonthsTotal)}
                  </span>
                  {monthlySeries.next3MonthsBreakdown.milestones > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-[#F4F3FC] text-[#43379A] text-[10px] font-bold">
                      Stages {formatNaira(monthlySeries.next3MonthsBreakdown.milestones)}
                    </span>
                  )}
                  {monthlySeries.next3MonthsBreakdown.pendingVariations > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-[#FFF4EE] text-[#B33C08] text-[10px] font-bold">
                      Extra Work {formatNaira(monthlySeries.next3MonthsBreakdown.pendingVariations)}
                    </span>
                  )}
                  {monthlySeries.next3MonthsBreakdown.subscription > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-[#E9F6EC] text-[#1F6B3E] text-[10px] font-bold">
                      Plan {formatNaira(monthlySeries.next3MonthsBreakdown.subscription)}
                    </span>
                  )}
                  {monthlySeries.next3MonthsBreakdown.inspections > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#92400E] text-[10px] font-bold">
                      Inspections {formatNaira(monthlySeries.next3MonthsBreakdown.inspections)}
                    </span>
                  )}
                </div>
                <span className="text-[var(--vt-color-neutral-400,#A3A0B8)]">
                  Avg monthly spend: <strong className="text-[var(--vt-color-indigo-900,#261A66)]">{formatNaira(monthlySeries.avgMonthlySpend)}</strong>
                </span>
              </div>
            </div>
          </div>

          {/* Right Col: Where Your Money Is Going (100% Real Data + Upcoming Toggle) */}
          <div className="bg-white rounded-2xl border border-[var(--vt-color-border-default,#E2E0EC)] p-5 sm:p-6 shadow-2xs flex flex-col justify-between">
            <div>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-base sm:text-lg font-bold text-[var(--vt-color-indigo-900,#261A66)]">
                    Where Your Money Is Going
                  </h3>
                  <p className="text-xs text-[var(--vt-color-neutral-500,#7C7894)] mt-0.5">
                    {spendingBreakdown.mode === "upcoming"
                      ? "Projected costs across stages, plans & inspections"
                      : "Actual breakdown of what you have paid & deposited"}
                  </p>
                </div>

                {!isDemoMode && (
                  <div className="inline-flex p-0.5 rounded-lg bg-[var(--vt-color-neutral-100,#EFEEF5)] border border-[var(--vt-color-border-default,#E2E0EC)] shrink-0">
                    <button
                      type="button"
                      onClick={() => setBreakdownMode("spent")}
                      className={`px-2 py-1 rounded-md text-[10.5px] font-bold transition-all cursor-pointer ${
                        spendingBreakdown.mode === "spent"
                          ? "bg-white text-[var(--vt-color-indigo-900,#261A66)] shadow-2xs"
                          : "text-[var(--vt-color-neutral-500,#7C7894)]"
                      }`}
                    >
                      Spent
                    </button>
                    <button
                      type="button"
                      onClick={() => setBreakdownMode("upcoming")}
                      className={`px-2 py-1 rounded-md text-[10.5px] font-bold transition-all cursor-pointer ${
                        spendingBreakdown.mode === "upcoming"
                          ? "bg-white text-[var(--vt-color-indigo-900,#261A66)] shadow-2xs"
                          : "text-[var(--vt-color-neutral-500,#7C7894)]"
                      }`}
                    >
                      Upcoming
                    </button>
                  </div>
                )}
              </div>

              {spendingBreakdown.items.length === 0 ? (
                <div className="mt-6 p-5 rounded-xl bg-[var(--vt-color-neutral-50,#F7F7FA)] border border-dashed border-[var(--vt-color-border-default,#E2E0EC)] text-center">
                  <p className="text-xs font-bold text-[var(--vt-color-indigo-900,#261A66)]">
                    {spendingBreakdown.mode === "upcoming"
                      ? "No Upcoming Costs Scheduled"
                      : "No Payments Recorded Yet"}
                  </p>
                  <p className="text-[11px] text-[var(--vt-color-neutral-500,#7C7894)] mt-1 leading-relaxed">
                    {spendingBreakdown.mode === "upcoming"
                      ? "Scheduled project milestones, subscription renewals, and booked inspections will appear here."
                      : "Once you deposit funds, upgrade your plan, or release a stage payment, your breakdown will appear here."}
                  </p>
                </div>
              ) : (
                <div className="flex flex-col divide-y divide-[var(--vt-color-neutral-100,#EFEEF5)] mt-4">
                  {spendingBreakdown.items.map((item) => (
                    <div
                      key={item.label}
                      className="py-2.5 first:pt-1 last:pb-1 flex items-center justify-between gap-3"
                    >
                      <VantagedTooltip
                        wrapperClassName="flex items-start gap-2.5 min-w-0 flex-1"
                        maxWidthClass="max-w-[280px]"
                        content={
                          <div className="flex flex-col gap-0.5">
                            <span className="font-extrabold text-white">{item.label}</span>
                            {item.subtitle && (
                              <span className="text-[10.5px] text-white/75">{item.subtitle}</span>
                            )}
                            <span className="text-[10.5px] font-bold text-[#FBA674] pt-0.5">
                              {formatNaira(item.amount)} ({item.percent}% of total)
                            </span>
                          </div>
                        }
                      >
                        <span className={`w-2.5 h-2.5 rounded-full ${item.color} shrink-0 mt-1`} />
                        <div className="min-w-0 flex-1 cursor-default">
                          <span className="text-xs font-bold text-[var(--vt-color-indigo-900,#261A66)] block truncate">
                            {item.label}
                          </span>
                          {item.subtitle && (
                            <span className="text-[10.5px] font-medium text-[var(--vt-color-neutral-500,#7C7894)] block truncate mt-0.5">
                              {item.subtitle}
                            </span>
                          )}
                        </div>
                      </VantagedTooltip>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="px-1.5 py-0.5 rounded-md bg-[var(--vt-color-neutral-100,#EFEEF5)] text-[10px] font-bold text-[var(--vt-color-neutral-600,#5E5A7D)] tabular-nums">
                          {item.percent}%
                        </span>
                        <span className="text-xs font-extrabold text-[var(--vt-color-indigo-900,#261A66)] tabular-nums">
                          {formatNaira(item.amount)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="pt-4 mt-3 border-t border-[var(--vt-color-border-default,#E2E0EC)] flex items-center justify-between text-xs text-[var(--vt-color-neutral-500,#7C7894)]">
              <span>
                {spendingBreakdown.mode === "upcoming"
                  ? "Total Projected (Next 3 Months)"
                  : "Total Paid & Deposited"}
              </span>
              <span className="font-extrabold text-[var(--vt-color-indigo-900,#261A66)]">
                {formatNaira(spendingBreakdown.totalTracked)}
              </span>
            </div>
          </div>

            {/* ── Full Payment History & Receipts Section (Directly under Month-by-Month Spending) ── */}
            <div
              id="payment-history-section"
              className="lg:col-span-3 bg-white rounded-2xl border border-[var(--vt-color-border-default,#E2E0EC)] shadow-2xs overflow-hidden flex flex-col scroll-mt-6"
            >
              {/* Header Banner */}
              <div className="p-5 sm:p-6 border-b border-[var(--vt-color-border-default,#E2E0EC)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white">
                <div>
                  <h3 className="text-base sm:text-lg font-black text-[var(--vt-color-indigo-900,#261A66)]">
                    Payment History & Receipts
                  </h3>
                  <p className="text-xs text-[var(--vt-color-neutral-500,#7C7894)] mt-0.5">
                    Complete verified record of all bank escrow deposits, contractor releases, and inspection receipts.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold px-3 py-1.5 rounded-md bg-[var(--vt-color-neutral-100,#EFEEF5)] text-[var(--vt-color-indigo-900,#261A66)]">
                    {filteredTransactions.length} of {transactions.length} Payments
                  </span>
                </div>
              </div>

              {/* Controls Bar: Search & Filters */}
              <div className="p-4 sm:p-5 border-b border-[var(--vt-color-border-default,#E2E0EC)] flex flex-col md:flex-row md:items-center justify-between gap-3 bg-[var(--vt-color-neutral-50,#F7F7FA)]/60">
                {/* Search Input */}
                <div className="relative flex-1 max-w-md">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search receipt code, building, or builder..."
                    className="w-full h-9 pl-9 pr-3 text-xs bg-white border border-[var(--vt-color-border-default,#E2E0EC)] rounded-md text-[var(--vt-color-indigo-900,#261A66)] placeholder-[var(--vt-color-neutral-400,#A3A0B8)] focus:outline-hidden focus:border-[var(--vt-color-orange-500,#EF5F18)] focus:ring-1 focus:ring-[var(--vt-color-orange-500,#EF5F18)] transition-all font-sans"
                  />
                  <svg
                    className="w-4 h-4 absolute left-3 top-2.5 text-[var(--vt-color-neutral-400,#A3A0B8)]"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <circle cx="11" cy="11" r="8" />
                    <line x1="21" y1="21" x2="16.65" y2="16.65" />
                  </svg>
                </div>

                {/* Filter Dropdowns */}
                <div className="flex flex-wrap items-center gap-2 text-xs font-sans">
                  {/* Project Filter */}
                  <VantagedSelect
                    value={selectedProjectFilter}
                    onChange={(val) => setSelectedProjectFilter(val)}
                    containerClassName="w-auto min-w-[170px]"
                    className="h-9 px-3 rounded-lg bg-white border border-[var(--vt-color-border-default,#E2E0EC)] text-[var(--vt-color-indigo-900,#261A66)] font-bold text-xs"
                    options={[
                      { value: "All Buildings", label: "All Buildings (6)" },
                      { value: "Lekki Phase 1 Luxury Villa", label: "Lekki Phase 1 Luxury Villa" },
                      { value: "The Enclave Waterfront Resort", label: "The Enclave Waterfront" },
                      { value: "Guzape Hills Residence", label: "Guzape Hills Residence" },
                      { value: "Eko Atlantic Sky Tower", label: "Eko Atlantic Sky Tower" },
                      { value: "Banana Island Horizon Penthouse", label: "Banana Island Penthouse" },
                      { value: "Victoria Island Commercial Plaza", label: "Victoria Island Plaza" },
                    ]}
                  />

                  {/* Type Filter */}
                  <VantagedSelect
                    value={selectedTypeFilter}
                    onChange={(val) => setSelectedTypeFilter(val)}
                    containerClassName="w-auto min-w-[160px]"
                    className="h-9 px-3 rounded-lg bg-white border border-[var(--vt-color-border-default,#E2E0EC)] text-[var(--vt-color-indigo-900,#261A66)] font-bold text-xs"
                    options={[
                      { value: "All Payment Types", label: "All Payment Types" },
                      { value: "Work Payment", label: "Payment for Work Done" },
                      { value: "Deposited on Vantaged", label: "Deposited on Vantaged" },
                      { value: "Extra Work Added", label: "Extra Work Added" },
                      { value: "Final Holdback Released", label: "Final 5% Holdback" },
                    ]}
                  />

                  {/* Status Filter */}
                  <VantagedSelect
                    value={selectedStatusFilter}
                    onChange={(val) => setSelectedStatusFilter(val)}
                    containerClassName="w-auto min-w-[155px]"
                    className="h-9 px-3 rounded-lg bg-white border border-[var(--vt-color-border-default,#E2E0EC)] text-[var(--vt-color-indigo-900,#261A66)] font-bold text-xs"
                    options={[
                      { value: "All Statuses", label: "All Statuses" },
                      { value: "Received by Builder", label: "Received by Builder" },
                      { value: "Sent – Builder to Confirm", label: "Sent (Builder to Confirm)" },
                      { value: "Deposited on Vantaged", label: "Deposited on Vantaged" },
                      { value: "Issue Reported", label: "Issue Reported" },
                    ]}
                  />

                  {(selectedProjectFilter !== "All Buildings" ||
                    selectedTypeFilter !== "All Payment Types" ||
                    selectedStatusFilter !== "All Statuses" ||
                    searchQuery) && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedProjectFilter("All Buildings");
                        setSelectedTypeFilter("All Payment Types");
                        setSelectedStatusFilter("All Statuses");
                        setSearchQuery("");
                      }}
                      className="h-9 px-2.5 rounded-md text-xs font-bold text-[var(--vt-color-orange-600,#D84C0B)] hover:bg-[var(--vt-color-orange-50,#FFF4EE)] cursor-pointer"
                    >
                      Clear Filters
                    </button>
                  )}
                </div>
              </div>

              {/* Clean Responsive Ledger Table (No Horizontal Scroll) */}
              <div className="w-full overflow-hidden rounded-xl border border-[var(--vt-color-border-default,#E2E0EC)]/70">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[var(--vt-color-border-default,#E2E0EC)] bg-[var(--vt-color-neutral-50,#F7F7FA)]/80 text-[11px] font-extrabold uppercase tracking-wider text-[var(--vt-color-neutral-500,#7C7894)]">
                      <th className="py-3 px-4">Building & Milestone</th>
                      <th className="py-3 px-3">Date</th>
                      <th className="py-3 px-3 text-right">Amount</th>
                      <th className="py-3 px-3 text-center">Status</th>
                      <th className="py-3 px-4 text-right">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--vt-color-border-default,#E2E0EC)]/70">
                    {transactions.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-14 text-center">
                          <div className="w-12 h-12 mx-auto mb-3 rounded-xl bg-[var(--vt-color-neutral-100,#EFEEF5)] flex items-center justify-center text-[var(--vt-color-neutral-400,#A3A0B8)]">
                            <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
                              <rect x="2" y="5" width="20" height="14" rx="2" />
                              <line x1="2" y1="10" x2="22" y2="10" />
                            </svg>
                          </div>
                          <p className="font-bold text-sm text-[var(--vt-color-indigo-900,#261A66)]">No payment history yet</p>
                          <p className="text-xs text-[var(--vt-color-neutral-500,#7C7894)] mt-1 max-w-sm mx-auto mb-4">
                            Once you deposit funds to escrow or release milestone payouts to verified builders, receipts and transaction records will appear here.
                          </p>
                          <div className="flex items-center justify-center gap-2.5">
                            <button
                              type="button"
                              onClick={() => {
                                setDepositStep("form");
                                setIsDepositModalOpen(true);
                              }}
                              className="h-9 px-4 rounded-md bg-[var(--vt-color-orange-500,#EF5F18)] hover:bg-[var(--vt-color-orange-600,#D84C0B)] text-white text-xs font-bold transition-all shadow-[0_2px_8px_rgba(239,95,24,0.3)] hover:shadow-[0_4px_14px_rgba(239,95,24,0.4)] flex items-center gap-1.5 font-sans cursor-pointer"
                            >
                              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                <line x1="12" y1="5" x2="12" y2="19" />
                                <line x1="5" y1="12" x2="19" y2="12" />
                              </svg>
                              <span>Deposit Funds</span>
                            </button>
                            <Link
                              href="/owner/projects"
                              className="h-9 px-3.5 rounded-md bg-white hover:bg-[var(--vt-color-neutral-50,#F7F7FA)] border border-[var(--vt-color-border-default,#E2E0EC)] text-xs font-bold text-[var(--vt-color-indigo-900,#261A66)] flex items-center gap-2 shadow-2xs transition-all cursor-pointer active:scale-98 font-sans"
                            >
                              <span>View Projects</span>
                            </Link>
                          </div>
                        </td>
                      </tr>
                    ) : filteredTransactions.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-14 text-center text-[var(--vt-color-neutral-400,#A3A0B8)]">
                          <svg className="w-10 h-10 mx-auto mb-2 text-[var(--vt-color-neutral-300,#CBC8DA)]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                            <circle cx="11" cy="11" r="8" />
                            <line x1="21" y1="21" x2="16.65" y2="16.65" />
                          </svg>
                          <p className="font-bold text-sm text-[var(--vt-color-indigo-900,#261A66)]">No matching payments found</p>
                          <p className="text-xs text-[var(--vt-color-neutral-500,#7C7894)] mt-1 mb-3">Try adjusting or clearing your search and filters.</p>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedProjectFilter("All Buildings");
                              setSelectedTypeFilter("All Payment Types");
                              setSelectedStatusFilter("All Statuses");
                              setSearchQuery("");
                            }}
                            className="h-9 px-4 rounded-md bg-white hover:bg-[var(--vt-color-neutral-50,#F7F7FA)] border border-[var(--vt-color-border-default,#E2E0EC)] text-xs font-bold text-[var(--vt-color-indigo-900,#261A66)] shadow-2xs transition-all cursor-pointer font-sans inline-flex items-center gap-1.5"
                          >
                            <span>Clear All Filters</span>
                          </button>
                        </td>
                      </tr>
                    ) : (
                      filteredTransactions.map((tx) => (
                        <tr
                          key={tx.id}
                          onClick={() => setInspectedTx(tx)}
                          className={`hover:bg-[var(--vt-color-neutral-50,#F7F7FA)]/70 transition-colors cursor-pointer group ${
                            tx.id.startsWith("tx-dep-") ? "bg-[var(--vt-color-orange-50,#FFF4EE)]/40" : ""
                          }`}
                        >
                          {/* Col 1: Building & Milestone */}
                          <td className="py-3.5 px-4 min-w-[180px]">
                            <div className="font-bold text-xs text-[var(--vt-color-indigo-900,#261A66)] group-hover:text-[var(--vt-color-orange-600,#D84C0B)] transition-colors">
                              {tx.projectTitle}
                            </div>
                            <div className="text-[11px] text-[var(--vt-color-neutral-600,#5E5A7D)] mt-0.5 line-clamp-1">
                              {tx.stageTitle}
                            </div>
                            <span className="inline-block px-1.5 py-0.2 rounded-md text-[10px] font-bold bg-[var(--vt-color-neutral-100,#EFEEF5)] text-[var(--vt-color-neutral-600,#5E5A7D)] mt-1">
                              {tx.type}
                            </span>
                          </td>

                          {/* Col 2: Date & Ref */}
                          <td className="py-3.5 px-3 whitespace-nowrap">
                            <div className="text-xs font-semibold text-[var(--vt-color-indigo-900,#261A66)]">
                              {tx.date}
                            </div>
                            <div className="text-[10px] font-mono text-[var(--vt-color-neutral-400,#A3A0B8)] mt-0.5">
                              {tx.reference}
                            </div>
                          </td>

                          {/* Col 3: Amount */}
                          <td className="py-3.5 px-3 text-right whitespace-nowrap">
                            <div className="font-black text-sm text-[var(--vt-color-indigo-900,#261A66)]">
                              {formatNaira(tx.amount)}
                            </div>
                          </td>

                          {/* Col 4: Status Badge */}
                          <td className="py-3.5 px-3 text-center whitespace-nowrap">
                            {tx.status === "Received by Builder" && (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-bold bg-[var(--vt-color-green-50,#E9F6EC)] text-[var(--vt-color-green-700,#1F6B3E)] border border-[var(--vt-color-green-200,#A3D9B1)]">
                                <span className="w-1.5 h-1.5 rounded-full bg-[var(--vt-color-green-600,#248246)] shrink-0" />
                                <span>Received</span>
                              </span>
                            )}

                            {tx.status === "Sent – Builder to Confirm" && (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-bold bg-[var(--vt-color-orange-50,#FFF4EE)] text-[var(--vt-color-orange-700,#B33C08)] border border-[var(--vt-color-orange-200,#FDCAA9)]">
                                <span className="w-1.5 h-1.5 rounded-full bg-[var(--vt-color-orange-500,#EF5F18)] animate-pulse shrink-0" />
                                <span>Sent ({tx.daysRemaining}d to confirm)</span>
                              </span>
                            )}

                            {tx.status === "Deposited on Vantaged" && (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-bold bg-[var(--vt-color-indigo-50,#F0EFFB)] text-[var(--vt-color-indigo-700,#362680)] border border-[var(--vt-color-indigo-200,#D5D2EF)]">
                                <span>In Escrow</span>
                              </span>
                            )}

                            {tx.status === "Issue Reported" && (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-bold bg-red-50 text-red-700 border border-red-200">
                                <span>Issue Reported</span>
                              </span>
                            )}
                          </td>

                          {/* Col 5: View Details */}
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setInspectedTx(tx);
                              }}
                              className="h-8 px-3 rounded-md bg-white hover:bg-[var(--vt-color-orange-500,#EF5F18)] border border-[var(--vt-color-border-default,#E2E0EC)] hover:border-[var(--vt-color-orange-500,#EF5F18)] text-[var(--vt-color-indigo-900,#261A66)] hover:text-white text-xs font-bold transition-all shadow-2xs cursor-pointer whitespace-nowrap"
                            >
                              Details & Receipt →
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Ledger Footer */}
              <div className="p-4 border-t border-[var(--vt-color-border-default,#E2E0EC)] bg-[var(--vt-color-neutral-50,#F7F7FA)]/40 flex items-center justify-between text-xs text-[var(--vt-color-neutral-500,#7C7894)]">
                <span>Showing {filteredTransactions.length} of {transactions.length} payments</span>
                <span className="font-semibold text-[var(--vt-color-neutral-600,#5E5A7D)]">Click any payment to see full bank code, builder & inspection sign-off</span>
              </div>
            </div>

            {/* ── Breakdown by Project Section ── */}
            <div className="lg:col-span-3 bg-white rounded-2xl border border-[var(--vt-color-border-default,#E2E0EC)] p-5 sm:p-6 shadow-2xs flex flex-col gap-4">
              <div>
                <h3 className="text-base sm:text-lg font-bold text-[var(--vt-color-indigo-900,#261A66)]">
                  Breakdown by Project
                </h3>
                <p className="text-xs text-[var(--vt-color-neutral-500,#7C7894)] mt-0.5">
                  See the original price, extra work added, money paid, and what is remaining for each building site
                </p>
              </div>

              <div className="w-full overflow-hidden rounded-xl border border-[var(--vt-color-border-default,#E2E0EC)]/70">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[var(--vt-color-border-default,#E2E0EC)] bg-[var(--vt-color-neutral-50,#F7F7FA)] text-[11px] font-extrabold uppercase tracking-wider text-[var(--vt-color-neutral-500,#7C7894)]">
                      <th className="py-3 px-3.5">Building Site</th>
                      <th className="py-3 px-3.5">Builder</th>
                      <th className="py-3 px-3.5 text-right">Starting Price</th>
                      <th className="py-3 px-3.5 text-right">Added Work</th>
                      <th className="py-3 px-3.5 text-right">Total Price</th>
                      <th className="py-3 px-3.5 text-right">Money Paid</th>
                      <th className="py-3 px-3.5 text-right">In Escrow</th>
                      <th className="py-3 px-3.5 text-right">Final Hold (5%)</th>
                      <th className="py-3 px-3.5 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--vt-color-border-default,#E2E0EC)]/70">
                    {projectSummaries.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="py-12 text-center text-[var(--vt-color-neutral-400,#A3A0B8)]">
                          <p className="font-bold text-sm text-[var(--vt-color-indigo-900,#261A66)]">No building projects yet</p>
                          <p className="text-xs text-[var(--vt-color-neutral-500,#7C7894)] mt-1 mb-4">Start your first building project to see stage-by-stage contract values, paid milestones, and retention holds.</p>
                          <div className="flex justify-center">
                            <Link
                              href="/owner/projects"
                              className="h-9 px-4 rounded-md bg-[var(--vt-color-orange-500,#EF5F18)] hover:bg-[var(--vt-color-orange-600,#D84C0B)] text-white text-xs font-bold transition-all shadow-[0_2px_8px_rgba(239,95,24,0.3)] hover:shadow-[0_4px_14px_rgba(239,95,24,0.4)] flex items-center gap-1.5 font-sans cursor-pointer"
                            >
                              <span>Start a Building Project</span>
                              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                <line x1="5" y1="12" x2="19" y2="12" />
                                <polyline points="12 5 19 12 12 19" />
                              </svg>
                            </Link>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      projectSummaries.map((p) => (
                        <tr key={p.id} className="hover:bg-[var(--vt-color-neutral-50,#F7F7FA)]/50">
                          <td className="py-3.5 px-3.5 font-bold text-[var(--vt-color-indigo-900,#261A66)]">{p.title}</td>
                          <td className="py-3.5 px-3.5 font-medium text-[var(--vt-color-neutral-600,#5E5A7D)]">{p.contractor}</td>
                          <td className="py-3.5 px-3.5 text-right font-semibold">{formatNaira(p.originalBudget)}</td>
                          <td className="py-3.5 px-3.5 text-right font-semibold text-[var(--vt-color-orange-600,#D84C0B)]">
                            {p.approvedVariations > 0 ? `+${formatNaira(p.approvedVariations)}` : "—"}
                          </td>
                          <td className="py-3.5 px-3.5 text-right font-black text-[var(--vt-color-indigo-900,#261A66)]">
                            {formatNaira(p.currentContractValue)}
                          </td>
                          <td className="py-3.5 px-3.5 text-right">
                            <div className="font-bold text-[var(--vt-color-green-700,#1F6B3E)]">{formatNaira(p.disbursedAmount)}</div>
                            <div className="text-[10px] text-[var(--vt-color-neutral-400,#A3A0B8)]">{p.percentDisbursed}% paid</div>
                          </td>
                          <td className="py-3.5 px-3.5 text-right font-bold text-[var(--vt-color-orange-600,#D84C0B)]">
                            {p.inEscrowAmount > 0 ? formatNaira(p.inEscrowAmount) : "—"}
                          </td>
                          <td className="py-3.5 px-3.5 text-right font-medium text-[var(--vt-color-neutral-600,#5E5A7D)]">
                            {formatNaira(p.retainageAmount)}
                          </td>
                          <td className="py-3.5 px-3.5 text-center">
                            <span
                              className={`inline-block px-2.5 py-0.5 rounded-full text-[10.5px] font-bold ${
                                p.health === "Going Well"
                                  ? "bg-[var(--vt-color-green-50,#E9F6EC)] text-[var(--vt-color-green-700,#1F6B3E)]"
                                  : p.health === "Payment Coming Up"
                                  ? "bg-[var(--vt-color-orange-50,#FFF4EE)] text-[var(--vt-color-orange-700,#B33C08)]"
                                  : "bg-blue-50 text-blue-700"
                              }`}
                            >
                              {p.health}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
      </main>

      {/* ── SIMPLE PAYMENT DETAILS & RECEIPT MODAL ── */}
      {inspectedTx && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-in fade-in duration-150">
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl bg-white border border-[var(--vt-color-border-default,#E2E0EC)] rounded-2xl shadow-2xl flex flex-col overflow-hidden animate-in zoom-in-95 duration-150 font-sans"
          >
            {/* Modal Header */}
            <div className="p-5 sm:p-6 bg-[var(--vt-color-indigo-900,#261A66)] text-white flex items-center justify-between shrink-0">
              <div>
                <h2 className="text-lg sm:text-xl font-black text-white">{inspectedTx.reference}</h2>
                <p className="text-xs text-[var(--vt-color-indigo-200,#D5D2EF)] font-mono mt-0.5">
                  Bank Reference Code: {inspectedTx.bankSessionId}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setInspectedTx(null)}
                className="w-8 h-8 rounded-md bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 sm:p-7 flex flex-col gap-4.5 text-xs max-h-[85vh] overflow-y-auto">
              {/* Amount Box */}
              <div className="p-4 rounded-xl bg-[var(--vt-color-neutral-50,#F7F7FA)] border border-[var(--vt-color-border-default,#E2E0EC)] flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-bold text-[var(--vt-color-neutral-400,#A3A0B8)] uppercase">Amount Paid</span>
                  <div className="text-2xl font-black text-[var(--vt-color-indigo-900,#261A66)]">
                    {formatNaira(inspectedTx.amount)}
                  </div>
                  <span className="text-[11px] text-[var(--vt-color-neutral-500,#7C7894)]">
                    ₦{inspectedTx.amount.toLocaleString("en-NG")} Naira
                  </span>
                </div>

                <div className="text-right">
                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-bold ${
                      inspectedTx.status === "Received by Builder"
                        ? "bg-[var(--vt-color-green-50,#E9F6EC)] text-[var(--vt-color-green-800,#17512F)] border border-[var(--vt-color-green-200,#A3D9B1)]"
                        : inspectedTx.status === "Deposited on Vantaged"
                        ? "bg-[var(--vt-color-indigo-50,#F0EFFB)] text-[var(--vt-color-indigo-700,#362680)] border border-[var(--vt-color-indigo-200,#D5D2EF)]"
                        : "bg-[var(--vt-color-orange-50,#FFF4EE)] text-[var(--vt-color-orange-800,#8F320D)] border border-[var(--vt-color-orange-200,#FDCAA9)]"
                    }`}
                  >
                    <span>●</span>
                    <span>{inspectedTx.status}</span>
                  </span>
                  <p className="text-[10px] text-[var(--vt-color-neutral-400,#A3A0B8)] mt-1">{inspectedTx.date}</p>
                </div>
              </div>

              {/* 3-Day Builder Confirmation Timer */}
              {inspectedTx.status === "Sent – Builder to Confirm" && (
                <div className="p-3.5 rounded-xl bg-[var(--vt-color-orange-50,#FFF4EE)] border border-[var(--vt-color-orange-200,#FDCAA9)] flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-xs font-extrabold text-[var(--vt-color-orange-800,#8F320D)]">
                    <span>⏳ 3-Day Builder Confirmation Clock</span>
                    <span>
                      {typeof inspectedTx.daysRemaining === "number"
                        ? `${inspectedTx.daysRemaining} Day${inspectedTx.daysRemaining === 1 ? "" : "s"} Left`
                        : "Within 3 Days"}
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--vt-color-orange-700,#B33C08)] leading-relaxed">
                    You have sent this money to the builder. The builder has 3 days to confirm receipt in their bank account. If they do not confirm within 3 days and no issue is reported, Vantaged will automatically mark this payment as verified and received.
                  </p>
                  <div className="w-full h-1.5 rounded-full bg-[var(--vt-color-orange-200,#FDCAA9)] overflow-hidden mt-1">
                    <div
                      style={{
                        width: `${Math.min(
                          100,
                          Math.max(
                            15,
                            Math.round(
                              ((3 - (typeof inspectedTx.daysRemaining === "number" ? inspectedTx.daysRemaining : 2)) / 3) *
                                100
                            )
                          )
                        )}%`,
                      }}
                      className="h-full bg-[var(--vt-color-orange-500,#EF5F18)] rounded-full"
                    />
                  </div>
                </div>
              )}

              {/* Plain-English Payment Details */}
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-[var(--vt-color-neutral-50,#F7F7FA)] border border-[var(--vt-color-border-default,#E2E0EC)]">
                  <span className="text-[10px] font-bold text-[var(--vt-color-neutral-400,#A3A0B8)] uppercase">Building Project</span>
                  <p className="font-bold text-[var(--vt-color-indigo-900,#261A66)] mt-0.5">{inspectedTx.projectTitle}</p>
                </div>

                <div className="p-3 rounded-xl bg-[var(--vt-color-neutral-50,#F7F7FA)] border border-[var(--vt-color-border-default,#E2E0EC)]">
                  <span className="text-[10px] font-bold text-[var(--vt-color-neutral-400,#A3A0B8)] uppercase">Builder / Contractor</span>
                  <p className="font-bold text-[var(--vt-color-indigo-900,#261A66)] mt-0.5">{inspectedTx.contractorName}</p>
                </div>

                <div className="p-3 rounded-xl bg-[var(--vt-color-neutral-50,#F7F7FA)] border border-[var(--vt-color-border-default,#E2E0EC)]">
                  <span className="text-[10px] font-bold text-[var(--vt-color-neutral-400,#A3A0B8)] uppercase">Work Completed</span>
                  <p className="font-bold text-[var(--vt-color-indigo-900,#261A66)] mt-0.5">{inspectedTx.stageTitle}</p>
                </div>

                <div className="p-3 rounded-xl bg-[var(--vt-color-neutral-50,#F7F7FA)] border border-[var(--vt-color-border-default,#E2E0EC)]">
                  <span className="text-[10px] font-bold text-[var(--vt-color-neutral-400,#A3A0B8)] uppercase">Payment Method</span>
                  <p className="font-bold text-[var(--vt-color-indigo-900,#261A66)] mt-0.5">{inspectedTx.paymentMethod}</p>
                </div>
              </div>

              {/* Engineer Inspection Sign-off */}
              {inspectedTx.verifiedBy && (
                <div className="p-3.5 rounded-xl bg-[var(--vt-color-green-50,#E9F6EC)]/60 border border-[var(--vt-color-green-200,#A3D9B1)]/80 flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-md bg-[var(--vt-color-green-500,#2E9E57)] text-white flex items-center justify-center font-bold text-xs shrink-0">
                      ✓
                    </div>
                    <div>
                      <span className="text-[10px] font-extrabold uppercase text-[var(--vt-color-green-800,#17512F)] block">
                        Inspected & Approved on the Building Site
                      </span>
                      <p className="font-bold text-xs text-[var(--vt-color-indigo-900,#261A66)]">{inspectedTx.verifiedBy}</p>
                      <p className="text-[10.5px] text-[var(--vt-color-neutral-500,#7C7894)]">{inspectedTx.verifiedRole}</p>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-md bg-white text-[10px] font-extrabold text-[var(--vt-color-green-700,#1F6B3E)] border border-[var(--vt-color-green-200,#A3D9B1)] shrink-0">
                    Quality Passed
                  </span>
                </div>
              )}

              {/* Notes */}
              {inspectedTx.notes && (
                <div>
                  <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-[var(--vt-color-neutral-400,#A3A0B8)] block mb-1">
                    Why this money was paid
                  </span>
                  <p className="text-xs text-[var(--vt-color-neutral-600,#5E5A7D)] leading-relaxed bg-[var(--vt-color-neutral-50,#F7F7FA)] p-3 rounded-xl border border-[var(--vt-color-border-default,#E2E0EC)]">
                    {inspectedTx.notes}
                  </p>
                </div>
              )}
            </div>

            {/* Modal Actions */}
            <div className="p-4 bg-[var(--vt-color-neutral-50,#F7F7FA)] border-t border-[var(--vt-color-border-default,#E2E0EC)] flex items-center justify-between gap-3 font-sans shrink-0">
              <button
                type="button"
                onClick={() => setInspectedTx(null)}
                className="h-9 px-4 rounded-md bg-white border border-[var(--vt-color-border-default,#E2E0EC)] text-xs font-bold text-[var(--vt-color-neutral-600,#5E5A7D)] hover:bg-[var(--vt-color-neutral-50,#F7F7FA)] cursor-pointer shadow-2xs font-sans"
              >
                Close
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(inspectedTx.bankSessionId);
                    setCopiedBankCode(true);
                    setTimeout(() => setCopiedBankCode(false), 2000);
                  }}
                  className="h-9 px-3.5 rounded-md bg-white hover:bg-[var(--vt-color-neutral-50,#F7F7FA)] border border-[var(--vt-color-border-default,#E2E0EC)] text-xs font-bold text-[var(--vt-color-indigo-900,#261A66)] flex items-center gap-1.5 transition-all cursor-pointer shadow-2xs font-sans"
                >
                  {copiedBankCode ? (
                    <span className="text-green-600 font-bold">✓ Copied Code!</span>
                  ) : (
                    <span>Copy Bank Code</span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsReceiptDownloading(true);
                    openPrintStatementWindow([inspectedTx], {
                      projectFilter: inspectedTx.projectTitle,
                      timePeriod: "all",
                      typeFilter: "all",
                      statusFilter: "all",
                      format: "pdf",
                    });
                    setTimeout(() => setIsReceiptDownloading(false), 2000);
                  }}
                  className="h-9 px-4 rounded-md bg-[var(--vt-color-orange-500,#EF5F18)] hover:bg-[var(--vt-color-orange-600,#D84C0B)] text-white text-xs font-bold transition-all cursor-pointer shadow-2xs font-sans flex items-center gap-1.5"
                >
                  {isReceiptDownloading ? (
                    <>
                      <span className="text-white font-bold">✓ Opening Statement...</span>
                    </>
                  ) : (
                    <span>Download Receipt (PDF)</span>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── DEPOSIT FUNDS MODAL (Clean, Plain-Language Escrow Top-Up) ── */}
      {isDepositModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs animate-in fade-in duration-150">
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white border border-[var(--vt-color-border-default,#E2E0EC)] rounded-2xl shadow-2xl flex flex-col overflow-hidden animate-in zoom-in-95 duration-150 font-sans"
          >
            {/* Modal Header */}
            <div className="p-5 bg-[var(--vt-color-indigo-900,#261A66)] text-white flex items-center justify-between shrink-0">
              <div>
                <h2 className="text-lg font-black text-white">Deposit to Your Main Vantaged Account</h2>
                <p className="text-[11px] text-[var(--vt-color-indigo-200,#D5D2EF)] mt-0.5">
                  Fund your Main Vantaged Account from your bank or card via Paystack. You can then transfer funds to any building project whenever you are ready.
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  setIsDepositModalOpen(false);
                  setDepositStep("form");
                  setDepositError(null);
                }}
                className="w-8 h-8 rounded-md bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer shrink-0 ml-3"
              >
                ✕
              </button>
            </div>

            {/* Modal Body: STEP 1 - Form */}
            {depositStep === "form" && (
              <div className="p-5 sm:p-6 flex flex-col gap-4.5 text-xs max-h-[72vh] overflow-y-auto">
                {/* Current Main Balance Summary */}
                <div className="p-3.5 rounded-xl bg-[var(--vt-color-neutral-50,#F7F7FA)] border border-[var(--vt-color-border-default,#E2E0EC)] flex items-center justify-between">
                  <div>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--vt-color-neutral-500,#7C7894)] block">
                      Destination Account
                    </span>
                    <span className="text-xs font-extrabold text-[var(--vt-color-indigo-900,#261A66)]">
                      Main Vantaged Account
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--vt-color-neutral-500,#7C7894)] block">
                      Current Balance
                    </span>
                    <span
                      className="text-sm font-black text-[var(--vt-color-indigo-900,#261A66)]"
                      style={{ fontFeatureSettings: "'tnum' 1" }}
                    >
                      ₦{mainWalletBalance.toLocaleString("en-NG")}
                    </span>
                  </div>
                </div>

                {depositError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
                    {depositError}
                  </div>
                )}

                {/* 2. Enter Deposit Amount */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--vt-color-neutral-500,#7C7894)]">
                      How much do you want to deposit?
                    </label>
                    <span className="text-[10.5px] text-[var(--vt-color-neutral-400,#A3A0B8)]">In Nigerian Naira (₦)</span>
                  </div>
                  
                  <div className="relative">
                    <span className="absolute left-3.5 top-2.5 text-sm font-black text-[var(--vt-color-neutral-400,#A3A0B8)]">₦</span>
                    <input
                      type="text"
                      value={depositAmountInput}
                      onChange={(e) => {
                        const val = e.target.value.replace(/[^0-9]/g, "");
                        setDepositAmountInput(val);
                      }}
                      placeholder="25,000,000"
                      className="w-full h-11 pl-8 pr-3 text-base font-black text-[var(--vt-color-indigo-900,#261A66)] bg-[var(--vt-color-neutral-50,#F7F7FA)] border border-[var(--vt-color-border-default,#E2E0EC)] rounded-md focus:outline-hidden focus:border-[var(--vt-color-orange-500,#EF5F18)] focus:ring-1 focus:ring-[var(--vt-color-orange-500,#EF5F18)]"
                    />
                  </div>

                  {/* Quick Amount Chips */}
                  <div className="flex flex-wrap items-center gap-1.5 mt-2">
                    {[500000, 5000000, 10000000, 25000000, 50000000].map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setDepositAmountInput(amt.toString())}
                        className={`px-2.5 py-1 rounded-md text-[10.5px] font-bold border transition-all cursor-pointer ${
                          depositAmountInput === amt.toString()
                            ? "bg-[var(--vt-color-orange-50,#FFF4EE)] text-[var(--vt-color-orange-700,#B33C08)] border-[var(--vt-color-orange-300,#FBA674)]"
                            : "bg-white text-[var(--vt-color-neutral-600,#5E5A7D)] border-[var(--vt-color-border-default,#E2E0EC)] hover:border-[var(--vt-color-neutral-400,#A3A0B8)]"
                        }`}
                      >
                        +{formatNaira(amt)}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 3. Choose Paystack Channel */}
                <div>
                  <label className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--vt-color-neutral-500,#7C7894)] block mb-1.5">
                    Choose Paystack Payment Channel
                  </label>
                  
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setDepositMethod("bank_transfer")}
                      className={`p-3 rounded-md border text-left flex flex-col gap-1 transition-all cursor-pointer ${
                        depositMethod === "bank_transfer"
                          ? "bg-[var(--vt-color-orange-50,#FFF4EE)]/60 border-[var(--vt-color-orange-400,#FA8747)] ring-1 ring-[var(--vt-color-orange-400,#FA8747)]"
                          : "bg-white border-[var(--vt-color-border-default,#E2E0EC)] hover:bg-[var(--vt-color-neutral-50,#F7F7FA)]"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-xs text-[var(--vt-color-indigo-900,#261A66)]">Bank Transfer</span>
                      </div>
                      <span className="text-[10.5px] text-[var(--vt-color-neutral-500,#7C7894)]">Paystack Bank / NIBSS</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setDepositMethod("card")}
                      className={`p-3 rounded-md border text-left flex flex-col gap-1 transition-all cursor-pointer ${
                        depositMethod === "card"
                          ? "bg-[var(--vt-color-orange-50,#FFF4EE)]/60 border-[var(--vt-color-orange-400,#FA8747)] ring-1 ring-[var(--vt-color-orange-400,#FA8747)]"
                          : "bg-white border-[var(--vt-color-border-default,#E2E0EC)] hover:bg-[var(--vt-color-neutral-50,#F7F7FA)]"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-xs text-[var(--vt-color-indigo-900,#261A66)]">Debit / Credit Card</span>
                      </div>
                      <span className="text-[10.5px] text-[var(--vt-color-neutral-500,#7C7894)]">Visa, Mastercard, Verve</span>
                    </button>
                  </div>
                </div>

                {/* 4. Paystack Checkout Explanation */}
                <div className="p-4 rounded-xl bg-[var(--vt-color-neutral-50,#F7F7FA)] border border-[var(--vt-color-border-default,#E2E0EC)] flex flex-col gap-2">
                  <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-[var(--vt-color-indigo-900,#261A66)]">
                    Secured by Paystack Checkout
                  </span>
                  <p className="text-[11px] text-[var(--vt-color-neutral-600,#5E5A7D)] leading-relaxed">
                    {depositMethod === "bank_transfer"
                      ? "You will be redirected to Paystack to generate a one-time NIBSS bank transfer account or authorize your bank directly. Once confirmed, your Main Vantaged Account is credited immediately."
                      : "You will be redirected to Paystack's 256-bit encrypted checkout to pay with your Nigerian or international card (Visa, Mastercard, Verve). Your Main Vantaged Account is credited automatically on return."}
                  </p>
                </div>
              </div>
            )}

            {/* Modal Body: STEP - Confirming Spinner */}
            {depositStep === "confirming" && (
              <div className="p-10 flex flex-col items-center justify-center gap-3 text-center">
                <div className="w-12 h-12 rounded-full border-3 border-[var(--vt-color-orange-500,#EF5F18)] border-t-transparent animate-spin" />
                <h3 className="font-extrabold text-base text-[var(--vt-color-indigo-900,#261A66)] mt-2">
                  Connecting to Paystack...
                </h3>
                <p className="text-xs text-[var(--vt-color-neutral-500,#7C7894)] max-w-xs">
                  Preparing your secure Paystack checkout session for your Main Vantaged Account deposit.
                </p>
              </div>
            )}

            {/* Modal Body: STEP 2 - Success Screen */}
            {depositStep === "success" && lastDepositReceipt && (
              <div className="p-6 sm:p-8 flex flex-col items-center justify-center gap-4 text-center">
                <div className="w-14 h-14 rounded-full bg-[var(--vt-color-green-500,#2E9E57)] text-white flex items-center justify-center text-2xl font-black shadow-md animate-in zoom-in-75 duration-200">
                  ✓
                </div>

                <div>
                  <h3 className="font-black text-xl text-[var(--vt-color-indigo-900,#261A66)]">
                    Main Vantaged Account Credited!
                  </h3>
                  <div className="text-2xl font-black text-[var(--vt-color-orange-600,#D84C0B)] mt-1">
                    ₦{lastDepositReceipt.amount.toLocaleString("en-NG")}
                  </div>
                  <p className="text-xs text-[var(--vt-color-neutral-600,#5E5A7D)] max-w-sm mt-1.5 leading-relaxed">
                    Your Paystack deposit has been verified and credited to your <strong>Main Vantaged Account</strong> (New Balance: <strong>₦{mainWalletBalance.toLocaleString("en-NG")}</strong>). You can now open any project&apos;s Transactions page to transfer funds into that project.
                  </p>
                </div>

                <div className="w-full p-3.5 rounded-md bg-[var(--vt-color-neutral-50,#F7F7FA)] border border-[var(--vt-color-border-default,#E2E0EC)] text-left flex flex-col gap-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-[var(--vt-color-neutral-500,#7C7894)]">Transaction Reference:</span>
                    <span className="font-mono font-bold text-[var(--vt-color-indigo-900,#261A66)]">{lastDepositReceipt.reference}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--vt-color-neutral-500,#7C7894)]">Protection Status:</span>
                    <span className="font-bold text-[var(--vt-color-green-700,#1F6B3E)]">Protected in Bank Escrow</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--vt-color-neutral-500,#7C7894)]">Release Rule:</span>
                    <span className="font-medium text-[var(--vt-color-indigo-900,#261A66)]">Only upon site engineer inspection</span>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 w-full pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIsDepositModalOpen(false);
                      setDepositStep("form");
                      const historyEl = document.getElementById("payment-history-section");
                      if (historyEl) {
                        historyEl.scrollIntoView({ behavior: "smooth", block: "start" });
                      }
                    }}
                    className="flex-1 h-10 rounded-md bg-[var(--vt-color-orange-500,#EF5F18)] hover:bg-[var(--vt-color-orange-600,#D84C0B)] text-white text-xs font-bold transition-all cursor-pointer shadow-2xs"
                  >
                    View in Payment History
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsDepositModalOpen(false);
                      setDepositStep("form");
                    }}
                    className="px-4 h-10 rounded-md bg-white border border-[var(--vt-color-border-default,#E2E0EC)] text-xs font-bold text-[var(--vt-color-neutral-600,#5E5A7D)] hover:bg-[var(--vt-color-neutral-50,#F7F7FA)] cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </div>
            )}

            {/* Modal Actions Footer (Only on form step) */}
            {depositStep === "form" && (
              <div className="p-4 bg-[var(--vt-color-neutral-50,#F7F7FA)] border-t border-[var(--vt-color-border-default,#E2E0EC)] flex items-center justify-between gap-3 font-sans shrink-0">
                <button
                  type="button"
                  onClick={() => setIsDepositModalOpen(false)}
                  className="h-9 px-4 rounded-md bg-white border border-[var(--vt-color-border-default,#E2E0EC)] text-xs font-bold text-[var(--vt-color-neutral-600,#5E5A7D)] hover:bg-[var(--vt-color-neutral-50,#F7F7FA)] cursor-pointer shadow-2xs"
                >
                  Cancel
                </button>

                <button
                  type="button"
                  onClick={handleExecuteDeposit}
                  className="h-9 px-5 rounded-md bg-[var(--vt-color-orange-500,#EF5F18)] hover:bg-[var(--vt-color-orange-600,#D84C0B)] text-white text-xs font-extrabold flex items-center gap-1.5 transition-all shadow-2xs cursor-pointer active:scale-98"
                >
                  <span>
                    Continue to Paystack ({formatNaira(parseInt(depositAmountInput || "0", 10) || 0)})
                  </span>
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <polyline points="9 18 15 12 9 6" />
                  </svg>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
      {/* ── WITHDRAW TO BANK MODAL (Main Vantaged Account → Owner Bank NUBAN) ── */}
      {isWithdrawModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={() => {
            setIsWithdrawModalOpen(false);
            setWithdrawStep("form");
            setWithdrawError(null);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white border border-[var(--vt-color-border-default,#E2E0EC)] rounded-2xl shadow-2xl flex flex-col overflow-hidden animate-in zoom-in-95 duration-150 font-sans"
          >
            <div className="p-5 bg-[var(--vt-color-indigo-900,#261A66)] text-white flex items-center justify-between shrink-0">
              <div>
                <h2 className="text-lg font-black text-white">Withdraw to Your Bank Account</h2>
                <p className="text-[11px] text-[var(--vt-color-indigo-200,#D5D2EF)] mt-0.5">
                  Withdraw unallocated cash from your Main Vantaged Account directly to your Nigerian bank account via Paystack.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsWithdrawModalOpen(false);
                  setWithdrawStep("form");
                  setWithdrawError(null);
                }}
                className="w-8 h-8 rounded-md bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer shrink-0 ml-3"
              >
                ✕
              </button>
            </div>

            {withdrawStep === "form" && (
              <div className="p-5 sm:p-6 flex flex-col gap-4 text-xs max-h-[72vh] overflow-y-auto">
                <div className="p-3.5 rounded-xl bg-[var(--vt-color-neutral-50,#F7F7FA)] border border-[var(--vt-color-border-default,#E2E0EC)] flex items-center justify-between">
                  <div>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--vt-color-neutral-500,#7C7894)] block">
                      Available to Withdraw
                    </span>
                    <span className="text-[11px] text-[var(--vt-color-neutral-500,#7C7894)]">
                      Main Vantaged Account only
                    </span>
                  </div>
                  <span
                    className="text-lg font-black text-[var(--vt-color-indigo-900,#261A66)]"
                    style={{ fontFeatureSettings: "'tnum' 1" }}
                  >
                    ₦{mainWalletBalance.toLocaleString("en-NG")}
                  </span>
                </div>

                {withdrawError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
                    {withdrawError}
                  </div>
                )}

                <div>
                  <label className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--vt-color-neutral-500,#7C7894)] block mb-1.5">
                    Withdrawal Amount (₦)
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-2.5 text-sm font-black text-[var(--vt-color-neutral-400,#A3A0B8)]">
                      ₦
                    </span>
                    <input
                      type="text"
                      value={withdrawAmountInput}
                      onChange={(e) => setWithdrawAmountInput(e.target.value.replace(/[^0-9]/g, ""))}
                      placeholder="Enter amount"
                      className="w-full h-11 pl-8 pr-3 text-base font-black text-[var(--vt-color-indigo-900,#261A66)] bg-[var(--vt-color-neutral-50,#F7F7FA)] border border-[var(--vt-color-border-default,#E2E0EC)] rounded-md focus:outline-hidden focus:border-[var(--vt-color-orange-500,#EF5F18)]"
                    />
                  </div>
                  {mainWalletBalance >= 1000 && (
                    <div className="flex flex-wrap items-center gap-1.5 mt-2">
                      {[
                        { label: "25%", val: Math.round(mainWalletBalance * 0.25) },
                        { label: "50%", val: Math.round(mainWalletBalance * 0.5) },
                        { label: "Max Available", val: mainWalletBalance },
                      ].map((chip) => (
                        <button
                          key={chip.label}
                          type="button"
                          onClick={() => setWithdrawAmountInput(String(chip.val))}
                          className="px-2.5 py-1 rounded-md text-[10.5px] font-bold border bg-white text-[var(--vt-color-indigo-900,#261A66)] border-[var(--vt-color-border-default,#E2E0EC)] hover:border-[var(--vt-color-orange-400,#FA8747)] cursor-pointer"
                        >
                          {chip.label} ({formatNaira(chip.val)})
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--vt-color-neutral-500,#7C7894)] block mb-1.5">
                      Destination Bank
                    </label>
                    <select
                      value={withdrawBankCode}
                      onChange={(e) => setWithdrawBankCode(e.target.value)}
                      className="w-full h-10 px-3 rounded-md bg-[var(--vt-color-neutral-50,#F7F7FA)] border border-[var(--vt-color-border-default,#E2E0EC)] text-xs font-bold text-[var(--vt-color-indigo-900,#261A66)] outline-none focus:border-[var(--vt-color-orange-500,#EF5F18)]"
                    >
                      {paystackBanks.length === 0 ? (
                        <option value="">Loading Nigerian banks...</option>
                      ) : (
                        paystackBanks.map((b) => (
                          <option key={b.code} value={b.code}>
                            {b.name}
                          </option>
                        ))
                      )}
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--vt-color-neutral-500,#7C7894)] block mb-1.5">
                      10-Digit NUBAN Account
                    </label>
                    <input
                      type="text"
                      maxLength={10}
                      value={withdrawAccountNumber}
                      onChange={(e) =>
                        setWithdrawAccountNumber(e.target.value.replace(/\D/g, "").slice(0, 10))
                      }
                      placeholder="0123456789"
                      className="w-full h-10 px-3 rounded-md bg-[var(--vt-color-neutral-50,#F7F7FA)] border border-[var(--vt-color-border-default,#E2E0EC)] text-xs font-bold text-[var(--vt-color-indigo-900,#261A66)] outline-none focus:border-[var(--vt-color-orange-500,#EF5F18)]"
                    />
                  </div>
                </div>

                {(isResolvingAccount || withdrawAccountName) && (
                  <div className="p-3 rounded-xl bg-[var(--vt-color-green-50,#E9F6EC)] border border-[var(--vt-color-green-200,#A3D9B1)] flex items-center justify-between text-xs">
                    <span className="text-[var(--vt-color-green-800,#17512F)] font-bold">
                      {isResolvingAccount ? "Verifying account name..." : "Verified Account Name"}
                    </span>
                    {withdrawAccountName && (
                      <span className="font-black text-[var(--vt-color-green-900,#0F331E)]">
                        {withdrawAccountName}
                      </span>
                    )}
                  </div>
                )}

                <p className="text-[10.5px] text-[var(--vt-color-neutral-500,#7C7894)] leading-relaxed">
                  Funds locked in active project escrow accounts cannot be withdrawn until all stages are completed and any surplus is automatically returned here.
                </p>
              </div>
            )}

            {withdrawStep === "confirming" && (
              <div className="p-10 flex flex-col items-center justify-center gap-3 text-center">
                <div className="w-12 h-12 rounded-full border-3 border-[var(--vt-color-orange-500,#EF5F18)] border-t-transparent animate-spin" />
                <h3 className="font-extrabold text-base text-[var(--vt-color-indigo-900,#261A66)] mt-2">
                  Initiating Bank Transfer...
                </h3>
                <p className="text-xs text-[var(--vt-color-neutral-500,#7C7894)] max-w-xs">
                  Verifying Main Account balance and dispatching payout via Paystack Transfers.
                </p>
              </div>
            )}

            {withdrawStep === "success" && lastWithdrawReceipt && (
              <div className="p-6 sm:p-8 flex flex-col items-center justify-center gap-4 text-center">
                <div className="w-14 h-14 rounded-full bg-[var(--vt-color-green-500,#2E9E57)] text-white flex items-center justify-center text-2xl font-black shadow-md">
                  ✓
                </div>
                <div>
                  <h3 className="font-black text-xl text-[var(--vt-color-indigo-900,#261A66)]">
                    Withdrawal Dispatched!
                  </h3>
                  <div
                    className="text-2xl font-black text-[var(--vt-color-orange-600,#D84C0B)] mt-1"
                    style={{ fontFeatureSettings: "'tnum' 1" }}
                  >
                    ₦{lastWithdrawReceipt.amountNaira.toLocaleString("en-NG")}
                  </div>
                  <p className="text-xs text-[var(--vt-color-neutral-600,#5E5A7D)] max-w-sm mt-1.5 leading-relaxed">
                    Sent to <strong>{lastWithdrawReceipt.accountName}</strong> ({lastWithdrawReceipt.bankName}{" "}
                    {lastWithdrawReceipt.accountNumberMasked}). Remaining Main Account balance:{" "}
                    <strong>₦{mainWalletBalance.toLocaleString("en-NG")}</strong>.
                  </p>
                </div>
                <span className="px-3 py-1 rounded-md bg-[#F7F7FA] border border-[#E2E0EC] text-[11px] font-bold text-[#261A66]">
                  Ref: {lastWithdrawReceipt.reference}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setIsWithdrawModalOpen(false);
                    setWithdrawStep("form");
                  }}
                  className="mt-1 h-10 px-6 rounded-md bg-[var(--vt-color-indigo-900,#261A66)] hover:bg-[var(--vt-color-indigo-950,#191147)] text-white text-xs font-bold cursor-pointer"
                >
                  Done
                </button>
              </div>
            )}

            {withdrawStep === "form" && (
              <div className="p-4 bg-[var(--vt-color-neutral-50,#F7F7FA)] border-t border-[var(--vt-color-border-default,#E2E0EC)] flex items-center justify-between gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setIsWithdrawModalOpen(false);
                    setWithdrawError(null);
                  }}
                  className="h-9 px-4 rounded-md bg-white border border-[var(--vt-color-border-default,#E2E0EC)] text-xs font-bold text-[var(--vt-color-neutral-600,#5E5A7D)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={
                    mainWalletBalance < 1000 ||
                    isResolvingAccount ||
                    !withdrawAccountName ||
                    (parseInt(withdrawAmountInput || "0", 10) || 0) < 1000
                  }
                  onClick={handleExecuteWithdraw}
                  className="h-9 px-5 rounded-md bg-[var(--vt-color-orange-500,#EF5F18)] hover:bg-[var(--vt-color-orange-600,#D84C0B)] disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-extrabold cursor-pointer shadow-2xs transition-colors"
                >
                  Confirm Bank Withdrawal
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── DOWNLOAD PAYMENT SUMMARY FILTER MODAL (lazy-loaded) ── */}
      {isDownloadModalOpen && (
        <DownloadPaymentSummaryModal
          isOpen={isDownloadModalOpen}
          onClose={() => setIsDownloadModalOpen(false)}
          transactions={transactions}
          projectSummaries={projectSummaries}
        />
      )}
    </div>
  );
}
