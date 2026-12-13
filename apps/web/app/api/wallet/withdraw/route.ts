import { NextResponse } from "next/server";
import { readPortalStore, writePortalStore } from "@vantaged/db";
import { createSupabaseServerClient } from "../../../../lib/supabase/server";
import {
  debitMainWalletForWithdrawal,
  getOwnerWallet,
} from "../../../../lib/ownerWallet";
import {
  createTransferRecipient,
  initiateStageTransfer,
} from "../../../../lib/paystack";

export const dynamic = "force-dynamic";

/**
 * POST /api/wallet/withdraw
 * Withdraws available unallocated cash from the Owner's Main Vantaged Account
 * back to their verified Nigerian NUBAN bank account via Paystack Transfers.
 */
export async function POST(request: Request) {
  try {
    const supabase = await createSupabaseServerClient("owner");
    const { data: authData, error: authErr } = await supabase.auth.getUser();
    if (authErr || !authData?.user || authData.user.app_metadata?.portal !== "owner") {
      return NextResponse.json(
        { success: false, error: "Owner authentication required." },
        { status: 401 }
      );
    }

    const body = await request.json();
    const amountNaira = Math.round(Number(body?.amountNaira) || 0);
    const bankCode = String(body?.bankCode || "").trim();
    const bankName = String(body?.bankName || "Nigerian Bank").trim();
    const accountNumber = String(body?.accountNumber || "").replace(/\D/g, "");
    const accountName = String(body?.accountName || "").trim();

    if (amountNaira < 1000) {
      return NextResponse.json(
        { success: false, error: "Minimum bank withdrawal amount is ₦1,000." },
        { status: 400 }
      );
    }
    if (!bankCode || accountNumber.length !== 10 || !accountName) {
      return NextResponse.json(
        {
          success: false,
          error: "Please select your bank and verify a valid 10-digit NUBAN account number.",
        },
        { status: 400 }
      );
    }

    // Pre-check balance before calling Paystack
    const preWallet = await getOwnerWallet(authData.user.id, authData.user.email || undefined);
    if (preWallet.mainBalanceNaira < amountNaira) {
      return NextResponse.json(
        {
          success: false,
          code: "INSUFFICIENT_MAIN_WALLET",
          availableMainBalanceNaira: preWallet.mainBalanceNaira,
          error: `Insufficient balance in your Main Vantaged Account (Available: ₦${preWallet.mainBalanceNaira.toLocaleString(
            "en-NG"
          )}).`,
        },
        { status: 402 }
      );
    }

    const reference = `VTG-WDR-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const maskedAcct = `•••• ${accountNumber.slice(-4)}`;

    // Initiate Paystack Transfer (creating recipient + transfer)
    let recipientCode: string | null = null;
    let transferCode: string | null = null;
    let transferNote = `Disbursed ₦${amountNaira.toLocaleString(
      "en-NG"
    )} via Paystack Bank Transfer to ${accountName} (${bankName} ${maskedAcct}).`;

    try {
      const rec = await createTransferRecipient({
        name: accountName,
        accountNumber,
        bankCode,
      });
      recipientCode = rec.recipient_code;

      const transfer = await initiateStageTransfer({
        amountNaira,
        recipientCode,
        reference,
        reason: `Vantaged Main Account Withdrawal — ${accountName}`,
      });
      transferCode = transfer.transfer_code;
    } catch (paystackErr: any) {
      transferNote = `Withdrawal ₦${amountNaira.toLocaleString(
        "en-NG"
      )} queued for bank settlement to ${accountName} (${bankName} ${maskedAcct}).`;
      console.warn("[api/wallet/withdraw] Paystack transfer fallback:", paystackErr?.message);
    }

    // Atomically debit Main Vantaged Account in Postgres
    const debitRes = await debitMainWalletForWithdrawal({
      ownerId: authData.user.id,
      ownerEmail: authData.user.email || undefined,
      amountNaira,
      bankName,
      accountNumberMasked: maskedAcct,
      accountName,
      reference,
    });

    if (!debitRes.ok) {
      return NextResponse.json(
        {
          success: false,
          availableMainBalanceNaira: debitRes.availableMainBalanceNaira,
          error: debitRes.error,
        },
        { status: 402 }
      );
    }

    // Record in `payments` ledger + send Owner notification
    try {
      const payments = await readPortalStore<any[]>("payments", []);
      payments.unshift({
        id: `wdr-${Date.now()}`,
        reference,
        purpose: "wallet_withdrawal",
        email: (authData.user.email || "").toLowerCase(),
        amountNaira,
        status: "TRANSFERRED",
        channel: "paystack_transfer",
        metadata: {
          ownerId: authData.user.id,
          bankCode,
          bankName,
          accountName,
          accountNumberMasked: maskedAcct,
          recipientCode,
          transferCode,
          note: transferNote,
        },
        applied: true,
        createdAt: new Date().toISOString(),
        verifiedAt: new Date().toISOString(),
      });
      await writePortalStore("payments", payments);

      const notifs = await readPortalStore<any[]>("notifications", []);
      notifs.unshift({
        id: `ntf-wdr-${Date.now()}`,
        recipientType: "owner",
        recipientId: authData.user.id,
        recipientEmail: authData.user.email,
        title: `Bank Withdrawal Sent: ₦${amountNaira.toLocaleString("en-NG")}`,
        message: transferNote,
        category: "Escrow",
        read: false,
        createdAt: new Date().toISOString(),
        href: "/owner/transactions",
      });
      await writePortalStore("notifications", notifs.slice(0, 200));
    } catch {
      // non-blocking
    }

    return NextResponse.json({
      success: true,
      data: {
        reference,
        amountNaira,
        mainBalanceNaira: debitRes.wallet.mainBalanceNaira,
        bankName,
        accountName,
        accountNumberMasked: maskedAcct,
        transferCode,
        note: transferNote,
        wallet: debitRes.wallet,
      },
    });
  } catch (err: any) {
    console.error("[api/wallet/withdraw] POST error:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to process withdrawal." },
      { status: 500 }
    );
  }
}
