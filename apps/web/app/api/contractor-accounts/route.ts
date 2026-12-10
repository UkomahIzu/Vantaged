import { NextResponse } from "next/server";
import { prisma } from "@vantaged/db";
import { createTransferRecipient } from "../../../lib/paystack";
import { createSupabaseAdminClient } from "../../../lib/supabase/server";

export const dynamic = "force-dynamic";

export interface ContractorBankAccount {
  bankName: string;
  bankCode: string;
  accountNumber: string;
  accountName: string;
  paystackRecipientCode?: string;
  verifiedAt?: string;
}

export interface ProvisionedContractorAccount {
  id: string;
  companyId?: string;
  companyName: string;
  rcNumber: string;
  directorName: string;
  email: string;
  role: "Director" | "Site Manager" | "Office Coordinator" | "Crew Member";
  phone?: string;
  submissionId?: string;
  createdAt: string;
  issuedBy: "Vantaged Admin" | "Company Director";
  status?: "ACTIVE" | "SUSPENDED";
  planId?: string;
  planName?: string;
  baseSlots?: number;
  extraSlots?: number;
  slotsUsed?: number;
  bankAccount?: ContractorBankAccount;
  officeAddress?: string;
  state?: string;
  description?: string;
  companyEmail?: string;
  notificationPrefs?: Record<string, boolean>;
  updatedAt?: string;
}

const CONTRACTOR_PREFIX = "contractor_account:";

function contractorKey(id: string): string {
  return `${CONTRACTOR_PREFIX}${id}`;
}

function mapContractorRole(
  role: string
): "DIRECTOR" | "SITE_MANAGER" | "OFFICE_COORDINATOR" | "CREW_MEMBER" {
  switch (role.toLowerCase()) {
    case "site manager":
      return "SITE_MANAGER";
    case "office coordinator":
      return "OFFICE_COORDINATOR";
    case "crew member":
      return "CREW_MEMBER";
    default:
      return "DIRECTOR";
  }
}

async function listContractorAccounts(): Promise<ProvisionedContractorAccount[]> {
  const rows = await prisma.portalStore.findMany({
    where: { key: { startsWith: CONTRACTOR_PREFIX } },
    orderBy: { updatedAt: "desc" },
  });
  return rows
    .map((row) => row.data as unknown as ProvisionedContractorAccount)
    .filter((a) => Boolean(a && a.id && a.email))
    .map((a) => {
      // Defensive strip in case any legacy field exists
      const { password: _pw, ...safe } = a as ProvisionedContractorAccount & {
        password?: string;
      };
      return safe;
    });
}

async function saveContractorAccount(
  account: ProvisionedContractorAccount
): Promise<void> {
  const { password: _pw, ...safe } = account as ProvisionedContractorAccount & {
    password?: string;
  };
  await prisma.portalStore.upsert({
    where: { key: contractorKey(safe.id) },
    create: {
      key: contractorKey(safe.id),
      data: safe as unknown as object,
    },
    update: {
      data: safe as unknown as object,
    },
  });
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204 });
}

export async function GET() {
  try {
    const accounts = await listContractorAccounts();
    return NextResponse.json({ success: true, data: accounts });
  } catch (err) {
    console.error("[api/contractor-accounts] GET error:", err);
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
      issuedBy = "Company Director",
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

    if (String(password).length < 6) {
      return NextResponse.json(
        { success: false, error: "Password must be at least 6 characters long." },
        { status: 400 }
      );
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const cleanCompanyName = String(companyName).trim();
    const cleanRcNumber = String(rcNumber || "RC-PENDING").trim();
    const cleanDirectorName = String(directorName).trim();
    const cleanRole = role as ProvisionedContractorAccount["role"];

    const admin = createSupabaseAdminClient();

    // Check if an account already exists in Postgres for this email
    const existingAccounts = await listContractorAccounts();
    const existing = existingAccounts.find(
      (a) => a.email.trim().toLowerCase() === normalizedEmail
    );

    // Find or create Contractor company entity in Postgres
    let contractor =
      cleanRcNumber && cleanRcNumber !== "RC-PENDING"
        ? await prisma.contractor.findUnique({ where: { rcNumber: cleanRcNumber } })
        : null;
    if (!contractor) {
      contractor = await prisma.contractor.findFirst({
        where: { name: { equals: cleanCompanyName, mode: "insensitive" } },
      });
    }
    if (!contractor) {
      contractor = await prisma.contractor.create({
        data: {
          name: cleanCompanyName,
          rcNumber:
            cleanRcNumber && cleanRcNumber !== "RC-PENDING"
              ? cleanRcNumber
              : undefined,
          verificationStatus:
            issuedBy === "Vantaged Admin" ? "VERIFIED" : "NOT_STARTED",
          verifiedAt: issuedBy === "Vantaged Admin" ? new Date() : undefined,
        },
      });
    }

    const appMetadata = {
      portal: "contractor",
      role: cleanRole,
      companyId: contractor.id,
      companyName: cleanCompanyName,
      rcNumber: cleanRcNumber,
    };

    let userId: string;

    if (existing?.id) {
      // Update existing Supabase Auth user's password and app_metadata
      const { data: updatedAuth, error: updErr } =
        await admin.auth.admin.updateUserById(existing.id, {
          password: String(password),
          user_metadata: { fullName: cleanDirectorName },
          app_metadata: appMetadata,
        });
      if (updErr || !updatedAuth?.user) {
        return NextResponse.json(
          {
            success: false,
            error: updErr?.message || "Failed to update contractor credentials.",
          },
          { status: 400 }
        );
      }
      userId = updatedAuth.user.id;
    } else {
      const { data: createdAuth, error: createErr } =
        await admin.auth.admin.createUser({
          email: normalizedEmail,
          password: String(password),
          email_confirm: true,
          user_metadata: { fullName: cleanDirectorName },
          app_metadata: appMetadata,
        });

      if (createErr || !createdAuth?.user) {
        return NextResponse.json(
          {
            success: false,
            error: createErr?.message || "Failed to provision contractor account.",
          },
          { status: 400 }
        );
      }
      userId = createdAuth.user.id;
    }

    // Ensure relational User + ContractorMember rows exist in Postgres
    let e164Phone = phone
      ? String(phone).replace(/[^\d+]/g, "")
      : `+001${userId.replace(/-/g, "").slice(0, 12)}`;
    if (!e164Phone.startsWith("+") || e164Phone.length < 8) {
      e164Phone = `+001${userId.replace(/-/g, "").slice(0, 12)}`;
    }
    const phoneConflict = await prisma.user.findFirst({
      where: { phone: e164Phone, NOT: { id: userId } },
    });
    if (phoneConflict) {
      e164Phone = `+001${userId.replace(/-/g, "").slice(0, 12)}`;
    }

    await prisma.user.upsert({
      where: { id: userId },
      create: {
        id: userId,
        fullName: cleanDirectorName,
        email: normalizedEmail,
        phone: e164Phone,
      },
      update: {
        fullName: cleanDirectorName,
        email: normalizedEmail,
      },
    });

    await prisma.contractorMember.upsert({
      where: {
        contractorId_userId: {
          contractorId: contractor.id,
          userId,
        },
      },
      create: {
        contractorId: contractor.id,
        userId,
        role: mapContractorRole(cleanRole),
        status: "ACTIVE",
        workDays: [1, 2, 3, 4, 5],
      },
      update: {
        role: mapContractorRole(cleanRole),
        status: "ACTIVE",
      },
    });

    const record: ProvisionedContractorAccount = {
      id: userId,
      companyId: contractor.id,
      companyName: cleanCompanyName,
      rcNumber: cleanRcNumber,
      directorName: cleanDirectorName,
      email: normalizedEmail,
      role: cleanRole,
      phone: phone ? String(phone).trim() : existing?.phone,
      submissionId: submissionId || existing?.submissionId,
      createdAt: existing?.createdAt || new Date().toISOString(),
      issuedBy,
      status: existing?.status || "ACTIVE",
      planId: existing?.planId,
      planName: existing?.planName,
      baseSlots: existing?.baseSlots,
      extraSlots: existing?.extraSlots,
      slotsUsed: existing?.slotsUsed,
      bankAccount: existing?.bankAccount,
      updatedAt: new Date().toISOString(),
    };

    await saveContractorAccount(record);
    return NextResponse.json({ success: true, data: record });
  } catch (err) {
    console.error("[api/contractor-accounts] POST error:", err);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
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
      bankAccount,
      phone,
      officeAddress,
      state,
      description,
      companyEmail,
      notificationPrefs,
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

    // Proactively create/cache a Paystack Transfer Recipient if bank details are provided
    let resolvedBankAccount: ContractorBankAccount | undefined = undefined;
    if (
      bankAccount &&
      bankAccount.accountNumber &&
      bankAccount.bankCode &&
      bankAccount.accountName
    ) {
      let recipientCode =
        bankAccount.paystackRecipientCode ||
        matched.bankAccount?.paystackRecipientCode;
      const acctChanged =
        matched.bankAccount?.accountNumber !== bankAccount.accountNumber ||
        matched.bankAccount?.bankCode !== bankAccount.bankCode;
      if (!recipientCode || acctChanged) {
        try {
          const rec = await createTransferRecipient({
            name: String(bankAccount.accountName).trim(),
            accountNumber: String(bankAccount.accountNumber).replace(/\D/g, ""),
            bankCode: String(bankAccount.bankCode).trim(),
          });
          recipientCode = rec.recipient_code;
        } catch (recErr) {
          console.warn(
            "[contractor-accounts] Paystack recipient creation skipped:",
            recErr
          );
        }
      }
      resolvedBankAccount = {
        bankName: String(bankAccount.bankName || ""),
        bankCode: String(bankAccount.bankCode).trim(),
        accountNumber: String(bankAccount.accountNumber).replace(/\D/g, ""),
        accountName: String(bankAccount.accountName).trim(),
        paystackRecipientCode: recipientCode,
        verifiedAt: bankAccount.verifiedAt || new Date().toISOString(),
      };
    }

    const updated: ProvisionedContractorAccount = {
      ...matched,
      ...(status === "ACTIVE" || status === "SUSPENDED" ? { status } : {}),
      ...(planId !== undefined ? { planId } : {}),
      ...(planName !== undefined ? { planName } : {}),
      ...(typeof baseSlots === "number" ? { baseSlots } : {}),
      ...(typeof extraSlots === "number" ? { extraSlots } : {}),
      ...(typeof slotsUsed === "number" ? { slotsUsed } : {}),
      ...(resolvedBankAccount ? { bankAccount: resolvedBankAccount } : {}),
      ...(phone !== undefined ? { phone: String(phone).trim() } : {}),
      ...(officeAddress !== undefined ? { officeAddress: String(officeAddress).trim() } : {}),
      ...(state !== undefined ? { state: String(state).trim() } : {}),
      ...(description !== undefined ? { description: String(description).trim() } : {}),
      ...(companyEmail !== undefined ? { companyEmail: String(companyEmail).trim().toLowerCase() } : {}),
      ...(notificationPrefs && typeof notificationPrefs === "object"
        ? { notificationPrefs }
        : {}),
      updatedAt: new Date().toISOString(),
    };

    await saveContractorAccount(updated);

    if (matched.companyId) {
      await prisma.contractor
        .update({
          where: { id: matched.companyId },
          data: {
            ...(status === "ACTIVE" || status === "SUSPENDED"
              ? { suspendedAt: status === "SUSPENDED" ? new Date() : null }
              : {}),
            ...(officeAddress !== undefined ? { officeAddress: String(officeAddress).trim() } : {}),
            ...(state !== undefined ? { state: String(state).trim() } : {}),
            ...(description !== undefined ? { description: String(description).trim() } : {}),
          },
        })
        .catch(() => {});
    }

    return NextResponse.json({ success: true, data: updated });
  } catch (err) {
    console.error("[api/contractor-accounts] PATCH error:", err);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}
