import { NextResponse } from "next/server";
import { listPortalStoreByPrefix, writePortalStore } from "@vantaged/db";
import { verifyPaystackTransaction } from "../../../../lib/paystack";
import { readDbJson, writeDbJson } from "../../../../lib/localDb";
import {
  creditMainWalletFromPaystack,
  creditProjectEscrowFromPaystack,
  resolveOwnerIdByEmail,
} from "../../../../lib/ownerWallet";
import type { StoredPaymentRecord } from "../initialize/route";

export const dynamic = "force-dynamic";

async function applyVerifiedPaymentEffect(payment: StoredPaymentRecord) {
  if (payment.applied) return;
  const meta = payment.metadata || {};

  // 1. Company Plan / Extra Slots → persist directly to contractor_account:* in Postgres
  if (
    payment.purpose === "company_plan" ||
    payment.purpose === "company_extra_slots"
  ) {
    const rows = await listPortalStoreByPrefix<any>("contractor_account:");
    const matched = rows.find(
      ({ data: a }) =>
        (meta.companyId && (a.id === meta.companyId || a.companyId === meta.companyId)) ||
        String(a.email || "").toLowerCase() === payment.email.toLowerCase()
    );
    if (matched) {
      const curr = matched.data;
      const updated =
        payment.purpose === "company_plan"
          ? {
              ...curr,
              planId: meta.planId || curr.planId,
              planName: meta.planName || curr.planName,
              baseSlots:
                typeof meta.baseSlots === "number" ? meta.baseSlots : curr.baseSlots,
              updatedAt: new Date().toISOString(),
            }
          : {
              ...curr,
              extraSlots: (Number(curr.extraSlots) || 0) + Number(meta.slotsCount || 1),
              updatedAt: new Date().toISOString(),
            };
      await writePortalStore(matched.key, updated);
    }
  }

  // 2. Owner Plan / Extra Slots → persist directly to owner_profile:* in Postgres
  if (
    payment.purpose === "owner_plan" ||
    payment.purpose === "owner_extra_slots"
  ) {
    const rows = await listPortalStoreByPrefix<any>("owner_profile:");
    const matched = rows.find(
      ({ data: o }) =>
        (meta.ownerId && o.id === meta.ownerId) ||
        String(o.email || "").toLowerCase() === payment.email.toLowerCase()
    );
    if (matched) {
      const curr = matched.data;
      const updated =
        payment.purpose === "owner_plan"
          ? {
              ...curr,
              tierId: meta.tierId || curr.tierId,
              updatedAt: new Date().toISOString(),
            }
          : {
              ...curr,
              extraSlots: (Number(curr.extraSlots) || 0) + Number(meta.slotsCount || 1),
              updatedAt: new Date().toISOString(),
            };
      await writePortalStore(matched.key, updated);
    }
  }

  // 3. Main Vantaged Wallet Deposit → credit Owner's Main Vantaged Account in Postgres
  if (payment.purpose === "wallet_deposit") {
    const ownerId =
      (typeof meta.ownerId === "string" && meta.ownerId.trim()) ||
      (await resolveOwnerIdByEmail(payment.email));
    if (ownerId) {
      await creditMainWalletFromPaystack({
        ownerId,
        ownerEmail: payment.email,
        amountNaira: payment.amountNaira,
        reference: payment.reference,
        channel: payment.channel || "paystack",
      });
    }
  }

  // 4. Direct Project Escrow Deposit → credit Project Escrow balance + record in project-state + notify Company
  if (payment.purpose === "escrow_deposit" && meta.projectId) {
    const ownerId =
      (typeof meta.ownerId === "string" && meta.ownerId.trim()) ||
      (await resolveOwnerIdByEmail(payment.email));
    if (ownerId) {
      await creditProjectEscrowFromPaystack({
        ownerId,
        ownerEmail: payment.email,
        projectId: String(meta.projectId),
        projectTitle: meta.projectTitle || "Project Escrow",
        amountNaira: payment.amountNaira,
        reference: payment.reference,
        channel: payment.channel || "paystack",
      });
    }

    const state = await readDbJson<Record<string, any>>("project-state.json", {});
    const escrowKey = `vantaged_escrow_ledger_${meta.projectId}`;
    const existingLedger: any[] = Array.isArray(state[escrowKey])
      ? state[escrowKey]
      : [];
    const newEntry = {
      id: `esc-${Date.now()}`,
      reference: payment.reference,
      amountNaira: payment.amountNaira,
      channel: payment.channel || "paystack",
      fundedAt: new Date().toISOString(),
      status: "Locked in Escrow",
    };
    state[escrowKey] = [newEntry, ...existingLedger];
    await writeDbJson("project-state.json", state);

    if (meta.companyId) {
      const notifs = await readDbJson<any[]>("notifications.json", []);
      notifs.unshift({
        id: `comp-notif-${Date.now()}`,
        recipientType: "company",
        recipientId: meta.companyId,
        category: "receipt",
        projectTitle: meta.projectTitle || "Project Escrow",
        title: `Owner Funded ₦${payment.amountNaira.toLocaleString("en-NG")} into Escrow`,
        description: `Verified Paystack deposit (${payment.reference}) is now locked on Vantaged for your next stage payout.`,
        timestamp: "Just now",
        isUnread: true,
        href: `/contractor/projects/${meta.projectId}/transactions`,
        createdAt: new Date().toISOString(),
      });
      await writeDbJson("notifications.json", notifs);
    }
  }
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const reference = searchParams.get("reference");
    if (!reference) {
      return NextResponse.json(
        { success: false, error: "Payment reference is required." },
        { status: 400 }
      );
    }

    const verified = await verifyPaystackTransaction(reference);
    const isSuccess = verified.status === "success";

    const payments = await readDbJson<StoredPaymentRecord[]>("payments.json", []);
    const idx = payments.findIndex((p) => p.reference === reference);
    let record: StoredPaymentRecord;

    if (idx >= 0) {
      record = {
        ...payments[idx],
        status: isSuccess ? "SUCCESS" : "FAILED",
        channel: verified.channel,
        verifiedAt: new Date().toISOString(),
      };
      if (isSuccess && !record.applied) {
        await applyVerifiedPaymentEffect(record);
        record.applied = true;
      }
      payments[idx] = record;
    } else {
      record = {
        id: `pay-${Date.now()}`,
        reference,
        purpose: (verified.metadata?.purpose || "escrow_deposit") as any,
        email: verified.customer?.email || "",
        amountNaira:
          typeof verified.metadata?.requestedAmountNaira === "number"
            ? verified.metadata.requestedAmountNaira
            : Math.round((verified.amount || 0) / 100),
        status: isSuccess ? "SUCCESS" : "FAILED",
        channel: verified.channel,
        metadata: verified.metadata || {},
        applied: false,
        createdAt: new Date().toISOString(),
        verifiedAt: new Date().toISOString(),
      };
      if (isSuccess) {
        await applyVerifiedPaymentEffect(record);
        record.applied = true;
      }
      payments.unshift(record);
    }

    await writeDbJson("payments.json", payments);

    return NextResponse.json({
      success: isSuccess,
      data: record,
      paystackStatus: verified.status,
    });
  } catch (err: any) {
    console.error("[api/paystack/verify] error:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Payment verification failed." },
      { status: 500 }
    );
  }
}
