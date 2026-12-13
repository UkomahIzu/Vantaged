import { NextResponse } from "next/server";
import { initializePaystackTransaction } from "../../../../lib/paystack";
import { readDbJson, writeDbJson } from "../../../../lib/localDb";
import { createSupabaseServerClient } from "../../../../lib/supabase/server";

export const dynamic = "force-dynamic";

export interface StoredPaymentRecord {
  id: string;
  reference: string;
  purpose:
    | "owner_plan"
    | "owner_extra_slots"
    | "company_plan"
    | "company_extra_slots"
    | "wallet_deposit"
    | "escrow_deposit"
    | "stage_payout";
  email: string;
  amountNaira: number;
  status: "PENDING" | "SUCCESS" | "FAILED" | "TRANSFERRED";
  channel?: string;
  metadata: Record<string, any>;
  applied?: boolean;
  createdAt: string;
  verifiedAt?: string;
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      email,
      amountNaira,
      purpose,
      callbackPath = "/owner/settings?tab=subscription",
      channels,
      metadata = {},
    } = body || {};

    if (!email || !amountNaira || Number(amountNaira) < 100 || !purpose) {
      return NextResponse.json(
        {
          success: false,
          error: "Valid email, amountNaira (>= ₦100), and purpose are required.",
        },
        { status: 400 }
      );
    }

    // Attach authoritative server-side ownerId for owner wallet & escrow deposits
    let resolvedOwnerId: string | undefined = metadata?.ownerId;
    if (
      purpose === "wallet_deposit" ||
      purpose === "escrow_deposit" ||
      purpose === "owner_plan" ||
      purpose === "owner_extra_slots"
    ) {
      try {
        const supabase = await createSupabaseServerClient("owner");
        const { data } = await supabase.auth.getUser();
        if (data?.user && data.user.app_metadata?.portal === "owner") {
          resolvedOwnerId = data.user.id;
        }
      } catch {
        // non-blocking fallback to metadata.ownerId
      }
    }

    const reference = `VTG-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const origin =
      request.headers.get("origin") ||
      process.env.NEXT_PUBLIC_APP_URL ||
      "http://localhost:3000";
    const sep = callbackPath.includes("?") ? "&" : "?";
    const callbackUrl = `${origin}${callbackPath}${sep}paystack_ref=${encodeURIComponent(
      reference
    )}`;

    const requestedAmountNaira = Math.round(Number(amountNaira));
    const isTestMode = Boolean(process.env.PAYSTACK_SECRET_KEY?.startsWith("sk_test_"));
    // Paystack Test Mode cards cap at ~₦500,000 per transaction.
    // In Test Mode only (sk_test_), authorize ₦100,000 on Paystack's sandbox while preserving
    // and crediting the full requestedAmountNaira on Vantaged. Never applies in Live Mode (sk_live_).
    const paystackChargeNaira =
      isTestMode && requestedAmountNaira > 500000 ? 100000 : requestedAmountNaira;

    const mergedMeta = {
      ...metadata,
      ...(resolvedOwnerId ? { ownerId: resolvedOwnerId } : {}),
      purpose,
      vantagedRef: reference,
      requestedAmountNaira,
      paystackChargeNaira,
      testModeCapped: isTestMode && requestedAmountNaira > 500000,
    };

    const initData = await initializePaystackTransaction({
      email: String(email).trim(),
      amountNaira: paystackChargeNaira,
      reference,
      callbackUrl,
      ...(Array.isArray(channels) && channels.length > 0 ? { channels } : {}),
      metadata: mergedMeta,
    });

    const payments = await readDbJson<StoredPaymentRecord[]>("payments.json", []);
    const record: StoredPaymentRecord = {
      id: `pay-${Date.now()}`,
      reference: initData.reference,
      purpose,
      email: String(email).trim().toLowerCase(),
      amountNaira: requestedAmountNaira,
      status: "PENDING",
      metadata: mergedMeta,
      applied: false,
      createdAt: new Date().toISOString(),
    };
    await writeDbJson("payments.json", [record, ...payments]);

    return NextResponse.json({
      success: true,
      data: {
        authorization_url: initData.authorization_url,
        access_code: initData.access_code,
        reference: initData.reference,
      },
    });
  } catch (err: any) {
    console.error("[api/paystack/initialize] error:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to initialize Paystack payment." },
      { status: 500 }
    );
  }
}
