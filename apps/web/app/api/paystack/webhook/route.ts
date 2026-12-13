import { NextResponse } from "next/server";
import { verifyPaystackWebhookSignature } from "../../../../lib/paystack";
import { readDbJson, writeDbJson } from "../../../../lib/localDb";
import {
  creditMainWalletFromPaystack,
  creditProjectEscrowFromPaystack,
  resolveOwnerIdByEmail,
} from "../../../../lib/ownerWallet";
import type { StoredPaymentRecord } from "../initialize/route";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    const signature = request.headers.get("x-paystack-signature");

    if (!verifyPaystackWebhookSignature(rawBody, signature)) {
      return NextResponse.json(
        { success: false, error: "Invalid Paystack webhook signature." },
        { status: 401 }
      );
    }

    const payload = JSON.parse(rawBody);
    const event = payload?.event as string;
    const data = payload?.data || {};
    const reference = data?.reference as string | undefined;

    if (
      reference &&
      (event === "charge.success" ||
        event === "transfer.success" ||
        event === "transfer.failed" ||
        event === "transfer.reversed")
    ) {
      const payments = await readDbJson<StoredPaymentRecord[]>("payments.json", []);
      const idx = payments.findIndex((p) => p.reference === reference);
      if (idx >= 0) {
        const nextStatus: StoredPaymentRecord["status"] =
          event === "transfer.success"
            ? "TRANSFERRED"
            : event === "charge.success"
            ? "SUCCESS"
            : "FAILED";

        payments[idx] = {
          ...payments[idx],
          status: nextStatus,
          channel: data.channel || payments[idx].channel,
          verifiedAt: new Date().toISOString(),
          metadata: {
            ...(payments[idx].metadata || {}),
            webhookEvent: event,
            transferCode: data.transfer_code || payments[idx].metadata?.transferCode,
            webhookMessage: data.reason || data.gateway_response || undefined,
          },
        };

        // Also credit owner wallet / project escrow idempotently if webhook arrives before redirect
        if (event === "charge.success" && !payments[idx].applied) {
          const rec = payments[idx];
          const meta = rec.metadata || {};
          const ownerId =
            (typeof meta.ownerId === "string" && meta.ownerId.trim()) ||
            (await resolveOwnerIdByEmail(rec.email));
          if (ownerId && rec.purpose === "wallet_deposit") {
            await creditMainWalletFromPaystack({
              ownerId,
              ownerEmail: rec.email,
              amountNaira: rec.amountNaira,
              reference: rec.reference,
              channel: rec.channel || "paystack",
            });
            payments[idx].applied = true;
          } else if (ownerId && rec.purpose === "escrow_deposit" && meta.projectId) {
            await creditProjectEscrowFromPaystack({
              ownerId,
              ownerEmail: rec.email,
              projectId: String(meta.projectId),
              projectTitle: meta.projectTitle || "Project Escrow",
              amountNaira: rec.amountNaira,
              reference: rec.reference,
              channel: rec.channel || "paystack",
            });
            payments[idx].applied = true;
          }
        }

        await writeDbJson("payments.json", payments);
      }
    }

    return NextResponse.json({ success: true, received: event });
  } catch (err: any) {
    console.error("[api/paystack/webhook] error:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Webhook error" },
      { status: 500 }
    );
  }
}
