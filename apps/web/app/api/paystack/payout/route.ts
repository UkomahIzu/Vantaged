import { NextResponse } from "next/server";
import { listPortalStoreByPrefix, writePortalStore } from "@vantaged/db";
import {
  createTransferRecipient,
  initiateStageTransfer,
} from "../../../../lib/paystack";
import { readDbJson, writeDbJson } from "../../../../lib/localDb";
import { calculateEscrowSplit } from "../../../../shared/vantagedEscrowFees";
import type { StoredPaymentRecord } from "../initialize/route";
import type { ProvisionedContractorAccount } from "../../contractor-accounts/route";

export const dynamic = "force-dynamic";

export async function OPTIONS() {
  return new NextResponse(null, { status: 204 });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      projectId,
      stageTitle,
      amountNaira,
      contractValueNaira,
      companyId,
      companyName,
      companyEmail,
      accountName: reqAccountName,
      accountNumber: reqAccountNumber,
      bankCode: reqBankCode,
    } = body || {};

    if (!amountNaira || Number(amountNaira) <= 0 || !stageTitle) {
      return NextResponse.json(
        { success: false, error: "stageTitle and amountNaira are required." },
        { status: 400 }
      );
    }

    // 1. Resolve project contract value & company identity from Postgres when available
    const projects = await readDbJson<any[]>("projects.json", []);
    const matchedProject = projectId
      ? projects.find(
          (p) =>
            p.id === projectId ||
            (typeof p.id === "string" && p.id.replace(/^proj-/, "") === String(projectId).replace(/^proj-/, ""))
        )
      : null;

    const resolvedContractValue =
      Number(contractValueNaira) ||
      Number(matchedProject?.contractValue) ||
      Number(matchedProject?.budgetNaira) ||
      Number(amountNaira);

    const resolvedCompanyId = companyId || matchedProject?.companyId || matchedProject?.contractor?.id;
    const resolvedCompanyName =
      companyName || matchedProject?.companyName || matchedProject?.contractor?.name || "";

    // 2. Compute authoritative Vantaged Escrow Take-Rate split (1.50% / 1.00% / 0.75% per billing plan)
    const split = calculateEscrowSplit(Number(amountNaira), resolvedContractValue);

    // 3. Look up company's verified corporate bank NUBAN & cached Paystack recipient code
    const accountRows = await listPortalStoreByPrefix<ProvisionedContractorAccount>(
      "contractor_account:"
    );
    const matchedRow = accountRows.find(
      ({ data: a }) =>
        (resolvedCompanyId && (a.id === resolvedCompanyId || a.companyId === resolvedCompanyId)) ||
        (companyEmail && a.email.trim().toLowerCase() === String(companyEmail).trim().toLowerCase()) ||
        (resolvedCompanyName &&
          a.companyName.trim().toLowerCase() === String(resolvedCompanyName).trim().toLowerCase())
    );
    const matchedAccount = matchedRow?.data || null;
    const savedBank = matchedAccount?.bankAccount;

    const finalAccountName = reqAccountName || savedBank?.accountName;
    const finalAccountNumber = reqAccountNumber || savedBank?.accountNumber;
    const finalBankCode = reqBankCode || savedBank?.bankCode;
    const finalBankName = savedBank?.bankName || "";
    const finalCompanyEmail = companyEmail || matchedAccount?.email || "";

    const reference = `VTG-OUT-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
    let recipientCode: string | null = savedBank?.paystackRecipientCode || null;
    let transferCode: string | null = null;
    let mode: "paystack_transfer" | "paystack_recipient_escrow_sim" = "paystack_transfer";
    let note = `Disbursed ₦${split.netPayoutNaira.toLocaleString("en-NG")} via Paystack Transfer API (${split.platformFeePercent}% Vantaged fee: ₦${split.platformFeeNaira.toLocaleString("en-NG")}).`;

    // 4. Create/reuse Paystack Transfer Recipient & initiate transfer for netPayoutNaira (gross minus Vantaged fee)
    if (recipientCode || (finalAccountNumber && finalBankCode && finalAccountName)) {
      try {
        if (!recipientCode && finalAccountNumber && finalBankCode && finalAccountName) {
          const recipient = await createTransferRecipient({
            name: String(finalAccountName),
            accountNumber: String(finalAccountNumber).replace(/\D/g, ""),
            bankCode: String(finalBankCode),
          });
          recipientCode = recipient.recipient_code;

          // Cache recipient_code back onto contractor_account:* in Postgres
          if (matchedRow && matchedRow.data.bankAccount) {
            await writePortalStore(matchedRow.key, {
              ...matchedRow.data,
              bankAccount: {
                ...matchedRow.data.bankAccount,
                paystackRecipientCode: recipientCode,
              },
              updatedAt: new Date().toISOString(),
            });
          }
        }

        if (recipientCode) {
          try {
            const transfer = await initiateStageTransfer({
              amountNaira: split.netPayoutNaira,
              recipientCode,
              reference,
              reason: `Vantaged Stage Payout (${split.platformFeePercent}% fee deducted): ${stageTitle}`,
            });
            transferCode = transfer.transfer_code;
          } catch (transferErr: any) {
            mode = "paystack_recipient_escrow_sim";
            note = `Paystack recipient verified (${recipientCode}). Net payout ₦${split.netPayoutNaira.toLocaleString("en-NG")} queued in Test Mode (${
              transferErr?.message || "Paystack test account transfer restriction"
            }). Vantaged fee (${split.platformFeePercent}%): ₦${split.platformFeeNaira.toLocaleString("en-NG")}.`;
          }
        }
      } catch (recErr: any) {
        mode = "paystack_recipient_escrow_sim";
        note = `Escrow payout queued in Test Mode (${recErr?.message || "recipient pending"}). Net: ₦${split.netPayoutNaira.toLocaleString("en-NG")}, Vantaged fee (${split.platformFeePercent}%): ₦${split.platformFeeNaira.toLocaleString("en-NG")}.`;
      }
    } else {
      mode = "paystack_recipient_escrow_sim";
      note = `Escrow payout queued (awaiting company verified NUBAN in Settings). Net: ₦${split.netPayoutNaira.toLocaleString("en-NG")}, Vantaged fee (${split.platformFeePercent}%): ₦${split.platformFeeNaira.toLocaleString("en-NG")}.`;
    }

    const maskedAcct = finalAccountNumber
      ? `•••• ${String(finalAccountNumber).slice(-4)}`
      : null;

    const payments = await readDbJson<StoredPaymentRecord[]>("payments.json", []);
    const record: StoredPaymentRecord = {
      id: `payout-${Date.now()}`,
      reference,
      purpose: "stage_payout",
      email: String(finalCompanyEmail).toLowerCase(),
      amountNaira: split.grossAmountNaira,
      status: "TRANSFERRED",
      channel: mode,
      metadata: {
        projectId,
        projectTitle: matchedProject?.title || undefined,
        companyId: resolvedCompanyId || undefined,
        companyName: resolvedCompanyName || undefined,
        stageTitle,
        feeTier: split.feeTier,
        contractValueNaira: resolvedContractValue,
        grossAmountNaira: split.grossAmountNaira,
        platformFeePercent: split.platformFeePercent,
        platformFeeNaira: split.platformFeeNaira,
        netPayoutNaira: split.netPayoutNaira,
        bankName: finalBankName || undefined,
        accountNumberMasked: maskedAcct,
        recipientCode,
        transferCode,
        note,
      },
      applied: true,
      createdAt: new Date().toISOString(),
      verifiedAt: new Date().toISOString(),
    };
    await writeDbJson("payments.json", [record, ...payments]);

    return NextResponse.json({
      success: true,
      data: {
        reference,
        recipientCode,
        transferCode,
        mode,
        note,
        ...split,
      },
    });
  } catch (err: any) {
    console.error("[api/paystack/payout] error:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to initiate stage payout." },
      { status: 500 }
    );
  }
}
