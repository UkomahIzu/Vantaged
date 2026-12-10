import { NextResponse } from "next/server";
import { prisma, writePortalStore } from "@vantaged/db";
import {
  listContractorAccounts,
  provisionContractorAccount,
  type ProvisionedContractorAccount,
} from "../../../lib/provisionContractor";

export const dynamic = "force-dynamic";
export type { ProvisionedContractorAccount };

export async function GET() {
  try {
    const accounts = await listContractorAccounts();
    return NextResponse.json({ success: true, data: accounts });
  } catch (err) {
    console.error("[admin/api/contractor-accounts] GET error:", err);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      companyName,
      rcNumber,
      directorName,
      email,
      password,
      role = "Director",
      phone,
      submissionId,
      issuedBy = "Vantaged Admin",
    } = body;

    if (!email || !password || !companyName || !directorName) {
      return NextResponse.json(
        {
          success: false,
          error: "companyName, directorName, email, and password are required.",
        },
        { status: 400 }
      );
    }

    const record = await provisionContractorAccount({
      companyName,
      rcNumber,
      directorName,
      email,
      password,
      role,
      phone,
      submissionId,
      issuedBy,
    });

    return NextResponse.json({ success: true, data: record });
  } catch (err: any) {
    console.error("[admin/api/contractor-accounts] POST error:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Internal server error" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const {
      id,
      submissionId,
      email,
      companyName,
      status,
      planId,
      planName,
      baseSlots,
      extraSlots,
      slotsUsed,
    } = body;

    const accounts = await listContractorAccounts();
    const normalizedEmail = email ? String(email).trim().toLowerCase() : "";
    const normalizedCompany = companyName
      ? String(companyName).trim().toLowerCase()
      : "";

    const matched = accounts.find(
      (a) =>
        (id && a.id === id) ||
        (submissionId && a.submissionId === submissionId) ||
        (normalizedEmail && a.email.trim().toLowerCase() === normalizedEmail) ||
        (normalizedCompany &&
          a.companyName.trim().toLowerCase() === normalizedCompany)
    );

    if (!matched) {
      return NextResponse.json(
        { success: false, error: "Contractor account not found." },
        { status: 404 }
      );
    }

    const updated: ProvisionedContractorAccount = {
      ...matched,
      ...(status === "ACTIVE" || status === "SUSPENDED" ? { status } : {}),
      ...(planId !== undefined ? { planId } : {}),
      ...(planName !== undefined ? { planName } : {}),
      ...(typeof baseSlots === "number" ? { baseSlots } : {}),
      ...(typeof extraSlots === "number" ? { extraSlots } : {}),
      ...(typeof slotsUsed === "number" ? { slotsUsed } : {}),
      updatedAt: new Date().toISOString(),
    };

    await writePortalStore(`contractor_account:${updated.id}`, updated);

    if (matched.companyId && (status === "ACTIVE" || status === "SUSPENDED")) {
      await prisma.contractor
        .update({
          where: { id: matched.companyId },
          data: { suspendedAt: status === "SUSPENDED" ? new Date() : null },
        })
        .catch(() => {});
    }

    return NextResponse.json({ success: true, data: updated });
  } catch (err) {
    console.error("[admin/api/contractor-accounts] PATCH error:", err);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}
