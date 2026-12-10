import { NextResponse } from "next/server";
import { readDbJson, writeDbJson } from "../../../lib/localDb";
import type { StoredPaymentRecord } from "../paystack/initialize/route";

export const dynamic = "force-dynamic";

const FILE = "payments.json";

export async function OPTIONS() {
  return new NextResponse(null, { status: 204 });
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const email = searchParams.get("email")?.trim().toLowerCase();
  const ownerId = searchParams.get("ownerId")?.trim();
  const projectId = searchParams.get("projectId")?.trim();

  let payments = await readDbJson<StoredPaymentRecord[]>(FILE, []);
  if (email || ownerId) {
    payments = payments.filter((p) => {
      const pEmail = String(p.email || "").trim().toLowerCase();
      const metaOwnerId = p.metadata?.ownerId ? String(p.metadata.ownerId) : "";
      const metaOwnerEmail = p.metadata?.ownerEmail
        ? String(p.metadata.ownerEmail).trim().toLowerCase()
        : "";
      if (ownerId && metaOwnerId && metaOwnerId === ownerId) return true;
      if (email && (pEmail === email || metaOwnerEmail === email)) return true;
      return false;
    });
  }
  if (projectId) {
    payments = payments.filter((p) => p.metadata?.projectId === projectId);
  }

  return NextResponse.json({ success: true, data: payments });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      reference,
      purpose = "escrow_deposit",
      email,
      amountNaira,
      status = "SUCCESS",
      channel = "bank_transfer",
      metadata = {},
    } = body || {};

    if (!amountNaira || Number(amountNaira) <= 0) {
      return NextResponse.json(
        { success: false, error: "Valid amountNaira is required." },
        { status: 400 }
      );
    }

    const payments = await readDbJson<StoredPaymentRecord[]>(FILE, []);
    const ref =
      reference || `DEP-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;

    const record: StoredPaymentRecord = {
      id: `pay-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      reference: ref,
      purpose,
      email: String(email || "").trim().toLowerCase(),
      amountNaira: Number(amountNaira),
      status,
      channel,
      metadata,
      applied: true,
      createdAt: new Date().toISOString(),
      verifiedAt: new Date().toISOString(),
    };

    await writeDbJson(FILE, [record, ...payments]);
    return NextResponse.json({ success: true, data: record });
  } catch (err) {
    console.error("[api/payments] POST error:", err);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}
