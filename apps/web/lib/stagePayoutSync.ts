import { listPortalStoreByPrefix, readPortalStore, writePortalStore } from "@vantaged/db";
import { calculateEscrowSplit } from "../shared/vantagedEscrowFees";
import { createTransferRecipient, initiateStageTransfer } from "./paystack";
import type { StoredPaymentRecord } from "../app/api/paystack/initialize/route";

export interface StagePayoutSyncParams {
  projectId: string;
  projectTitle: string;
  stageId: string;
  stageNumber?: number;
  stageTitle: string;
  grossAmountNaira: number;
  contractValueNaira: number;
  companyId?: string;
  companyName?: string;
  approvedByLabel: string;
  projectState: Record<string, any>;
}

/**
 * Builds atomic JSONB patch entries for BOTH Owner (`vantaged_tranches_*`) and
 * Contractor (`vantaged_cproj_tranches_*`) tranche arrays when a stage is approved.
 */
export function buildStagePayoutTranchePatch(params: StagePayoutSyncParams): {
  patch: Record<string, any>;
  reference: string;
  split: ReturnType<typeof calculateEscrowSplit>;
  retainageAmount: number;
  contractorNetPayout: number;
} {
  const {
    projectId,
    stageId,
    stageNumber,
    stageTitle,
    grossAmountNaira,
    contractValueNaira,
    approvedByLabel,
    projectState,
  } = params;

  const gross = Math.max(0, Math.round(Number(grossAmountNaira) || 0));
  const contractVal = Math.max(gross, Math.round(Number(contractValueNaira) || gross));
  const split = calculateEscrowSplit(gross, contractVal);
  const retainageAmount = Math.round(gross * 0.05);
  const contractorNetPayout = Math.max(0, gross - retainageAmount - split.platformFeeNaira);
  const reference = `VTG-OUT-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;

  const ownerTranchesKey = `vantaged_tranches_${projectId}`;
  const companyTranchesKey = `vantaged_cproj_tranches_${projectId}`;
  const patch: Record<string, any> = {};

  const normTitle = String(stageTitle || "").trim().toLowerCase();
  const stageNumFromId = (() => {
    const m = String(stageId || "").match(/(\d+)$/);
    return m ? Number(m[1]) : undefined;
  })();
  const resolvedStageNum = stageNumber ?? stageNumFromId;

  const matchesTranche = (t: any, idx: number) => {
    if (String(t.id || "") === `trx-${resolvedStageNum}` || String(t.id || "") === `ctr-${resolvedStageNum}`) {
      return true;
    }
    if (resolvedStageNum !== undefined && Number(t.trancheNumber) === resolvedStageNum) {
      return true;
    }
    const tStage = String(t.stageTitle || t.stageLinked || t.title || "").trim().toLowerCase();
    if (normTitle && tStage && (tStage.includes(normTitle) || normTitle.includes(tStage))) {
      return true;
    }
    if (resolvedStageNum !== undefined && idx + 1 === resolvedStageNum && !String(t.id || "").startsWith("tx-trf-")) {
      return true;
    }
    return false;
  };

  const nowIso = new Date().toISOString();
  const confirmDeadlineIso = new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString();

  // 1. Update Owner tranches (`vantaged_tranches_${projectId}`)
  const existingOwnerTranches: any[] = Array.isArray(projectState[ownerTranchesKey])
    ? projectState[ownerTranchesKey]
    : [];
  if (existingOwnerTranches.length > 0) {
    let matchedAny = false;
    const updatedOwner = existingOwnerTranches.map((t: any, idx: number) => {
      if (String(t.id || "").startsWith("tx-trf-") || String(t.id || "") === "trx-retention") {
        return t;
      }
      if (!matchedAny && matchesTranche(t, idx)) {
        matchedAny = true;
        return {
          ...t,
          status: "Paid to Builder",
          paidDate: "Today",
          disbursedAt: nowIso,
          confirmDeadlineAt: confirmDeadlineIso,
          bankSessionId: reference,
          paymentMethod: "Paystack Escrow Disbursement",
          contractorConfirmed: false,
          platformFeePercent: split.platformFeePercent,
          platformFeeNaira: split.platformFeeNaira,
          netPayoutNaira: contractorNetPayout,
          notes: `Approved by ${approvedByLabel}. Released ₦${contractorNetPayout.toLocaleString(
            "en-NG"
          )} net to builder (5% warranty holdback: ₦${retainageAmount.toLocaleString(
            "en-NG"
          )}, ${split.platformFeePercent}% Vantaged fee: ₦${split.platformFeeNaira.toLocaleString("en-NG")}).`,
        };
      }
      return t;
    });
    patch[ownerTranchesKey] = updatedOwner;
  }

  // 2. Update Contractor tranches (`vantaged_cproj_tranches_${projectId}`)
  const existingCompTranches: any[] = Array.isArray(projectState[companyTranchesKey])
    ? projectState[companyTranchesKey]
    : [];
  if (existingCompTranches.length > 0) {
    let matchedAny = false;
    const updatedComp = existingCompTranches.map((t: any, idx: number) => {
      if (!matchedAny && matchesTranche(t, idx)) {
        matchedAny = true;
        return {
          ...t,
          status: "Awaiting Your Confirmation",
          reference,
          bankSessionId: reference,
          disbursedDate: "Today",
          disbursedAt: nowIso,
          confirmDeadlineAt: confirmDeadlineIso,
          confirmDeadline: "Within 3 days",
          grossAmount: gross || t.grossAmount,
          retainageAmount,
          platformFeePercent: split.platformFeePercent,
          platformFeeNaira: split.platformFeeNaira,
          netPayout: contractorNetPayout,
        };
      }
      return t;
    });
    if (!matchedAny && gross > 0) {
      updatedComp.unshift({
        id: `ctr-${resolvedStageNum || Date.now()}`,
        trancheNumber: resolvedStageNum || updatedComp.length + 1,
        stageTitle: stageTitle || `Stage ${resolvedStageNum || ""}`,
        grossAmount: gross,
        retainageAmount,
        platformFeePercent: split.platformFeePercent,
        platformFeeNaira: split.platformFeeNaira,
        netPayout: contractorNetPayout,
        status: "Awaiting Your Confirmation",
        reference,
        bankSessionId: reference,
        disbursedDate: "Today",
        disbursedAt: nowIso,
        confirmDeadlineAt: confirmDeadlineIso,
        confirmDeadline: "Within 3 days",
      });
    }
    patch[companyTranchesKey] = updatedComp;
  } else if (gross > 0) {
    patch[companyTranchesKey] = [
      {
        id: `ctr-${resolvedStageNum || 1}`,
        trancheNumber: resolvedStageNum || 1,
        stageTitle: stageTitle || `Stage ${resolvedStageNum || 1}`,
        grossAmount: gross,
        retainageAmount,
        platformFeePercent: split.platformFeePercent,
        platformFeeNaira: split.platformFeeNaira,
        netPayout: contractorNetPayout,
        status: "Awaiting Your Confirmation",
        reference,
        bankSessionId: reference,
        disbursedDate: "Today",
        disbursedAt: nowIso,
        confirmDeadlineAt: confirmDeadlineIso,
        confirmDeadline: "Within 3 days",
      },
    ];
  }

  return { patch, reference, split, retainageAmount, contractorNetPayout };
}

/**
 * Records the authoritative `stage_payout` in Postgres `payments` store and initiates
 * Paystack Transfer API payout to the company's verified corporate NUBAN when configured.
 */
export async function recordAndDispatchStagePayout(params: {
  projectId: string;
  projectTitle: string;
  stageTitle: string;
  companyId?: string;
  companyName?: string;
  grossAmountNaira: number;
  contractValueNaira: number;
  reference: string;
  split: ReturnType<typeof calculateEscrowSplit>;
  contractorNetPayout: number;
}): Promise<void> {
  const {
    projectId,
    projectTitle,
    stageTitle,
    companyId,
    companyName,
    contractValueNaira,
    reference,
    split,
    contractorNetPayout,
  } = params;

  if (split.grossAmountNaira <= 0) return;

  try {
    // Resolve contractor account + verified corporate bank NUBAN from Postgres
    const accountRows = await listPortalStoreByPrefix<any>("contractor_account:");
    const matchedRow = accountRows.find(
      ({ data: a }) =>
        (companyId && (a.id === companyId || a.companyId === companyId)) ||
        (companyName &&
          String(a.companyName || "").trim().toLowerCase() ===
            String(companyName).trim().toLowerCase())
    );
    const matchedAccount = matchedRow?.data || null;
    const savedBank = matchedAccount?.bankAccount;

    let recipientCode: string | null = savedBank?.paystackRecipientCode || null;
    let transferCode: string | null = null;
    let mode = "paystack_transfer";
    let note = `Disbursed ₦${contractorNetPayout.toLocaleString("en-NG")} net to ${
      companyName || "contractor"
    } via Paystack Escrow (${split.platformFeePercent}% Vantaged fee: ₦${split.platformFeeNaira.toLocaleString(
      "en-NG"
    )}).`;

    if (
      recipientCode ||
      (savedBank?.accountNumber && savedBank?.bankCode && savedBank?.accountName)
    ) {
      try {
        if (!recipientCode && savedBank?.accountNumber && savedBank?.bankCode) {
          const rec = await createTransferRecipient({
            name: String(savedBank.accountName || companyName || "Contractor"),
            accountNumber: String(savedBank.accountNumber).replace(/\D/g, ""),
            bankCode: String(savedBank.bankCode),
          });
          recipientCode = rec.recipient_code;
          if (matchedRow) {
            await writePortalStore(matchedRow.key, {
              ...matchedRow.data,
              bankAccount: { ...savedBank, paystackRecipientCode: recipientCode },
              updatedAt: new Date().toISOString(),
            });
          }
        }
        if (recipientCode) {
          const transfer = await initiateStageTransfer({
            amountNaira: contractorNetPayout,
            recipientCode,
            reference,
            reason: `Vantaged Stage Payout: ${stageTitle} (${projectTitle})`,
          });
          transferCode = transfer.transfer_code;
        }
      } catch (err: any) {
        mode = "paystack_escrow_settlement";
        note = `Stage payout ₦${contractorNetPayout.toLocaleString(
          "en-NG"
        )} released from project escrow (${err?.message || "queued for bank settlement"}).`;
      }
    } else {
      mode = "paystack_escrow_settlement";
    }

    const payments = await readPortalStore<StoredPaymentRecord[]>("payments", []);
    if (payments.some((p) => p.reference === reference)) return;

    const record: StoredPaymentRecord = {
      id: `payout-${Date.now()}`,
      reference,
      purpose: "stage_payout",
      email: String(matchedAccount?.email || "").toLowerCase(),
      amountNaira: split.grossAmountNaira,
      status: "TRANSFERRED",
      channel: mode,
      metadata: {
        projectId,
        projectTitle,
        companyId: companyId || matchedAccount?.id,
        companyName: companyName || matchedAccount?.companyName,
        stageTitle,
        feeTier: split.feeTier,
        contractValueNaira,
        grossAmountNaira: split.grossAmountNaira,
        platformFeePercent: split.platformFeePercent,
        platformFeeNaira: split.platformFeeNaira,
        netPayoutNaira: contractorNetPayout,
        bankName: savedBank?.bankName,
        accountNumberMasked: savedBank?.accountNumber
          ? `•••• ${String(savedBank.accountNumber).slice(-4)}`
          : undefined,
        recipientCode,
        transferCode,
        note,
      },
      applied: true,
      createdAt: new Date().toISOString(),
      verifiedAt: new Date().toISOString(),
    };
    await writePortalStore("payments", [record, ...payments]);
  } catch (err) {
    console.error("[stagePayoutSync] payout dispatch warning:", err);
  }
}

const THREE_DAYS_MS = 72 * 60 * 60 * 1000;

/**
 * Automatically verifies any disbursed stage payment whose 3-day (72h) builder
 * confirmation window has elapsed without a reported dispute.
 */
export function autoVerifyExpiredBuilderConfirmations(
  store: Record<string, any>
): { mutated: boolean; patch: Record<string, any> } {
  const nowMs = Date.now();
  const patch: Record<string, any> = {};
  let mutated = false;

  const isDeadlineExpired = (tr: any): boolean => {
    const deadlineRaw = tr?.confirmDeadlineAt || tr?.contractorConfirmationDeadline;
    if (deadlineRaw) {
      const ms = new Date(deadlineRaw).getTime();
      if (!Number.isNaN(ms) && nowMs >= ms) return true;
    }
    const disbursedRaw = tr?.disbursedAt || tr?.paidAt;
    if (disbursedRaw) {
      const ms = new Date(disbursedRaw).getTime();
      if (!Number.isNaN(ms) && nowMs - ms >= THREE_DAYS_MS) return true;
    }
    return false;
  };

  for (const [k, val] of Object.entries(store || {})) {
    if (!Array.isArray(val)) continue;

    if (k.startsWith("vantaged_tranches_")) {
      let changed = false;
      const next = val.map((tr: any) => {
        const st = String(tr?.status || "").toLowerCase();
        if (
          st.includes("paid") &&
          tr?.contractorConfirmed === false &&
          !st.includes("dispute") &&
          !st.includes("issue") &&
          isDeadlineExpired(tr)
        ) {
          changed = true;
          return {
            ...tr,
            contractorConfirmed: true,
            contractorConfirmedDate: "Auto-verified (3-day SLA)",
            autoVerified: true,
            notes: tr.notes
              ? `${tr.notes} Auto-verified by Vantaged after 3-day builder confirmation window elapsed.`
              : "Auto-verified by Vantaged after 3-day builder confirmation window elapsed.",
          };
        }
        return tr;
      });
      if (changed) {
        mutated = true;
        patch[k] = next;
        store[k] = next;
      }
    } else if (k.startsWith("vantaged_cproj_tranches_")) {
      let changed = false;
      const next = val.map((tr: any) => {
        if (
          tr?.status === "Awaiting Your Confirmation" &&
          isDeadlineExpired(tr)
        ) {
          changed = true;
          return {
            ...tr,
            status: "Receipt Confirmed",
            confirmedAt: "Auto-verified (3-day SLA)",
            autoVerified: true,
          };
        }
        return tr;
      });
      if (changed) {
        mutated = true;
        patch[k] = next;
        store[k] = next;
      }
    }
  }

  return { mutated, patch };
}
