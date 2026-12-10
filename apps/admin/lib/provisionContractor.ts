import {
  listPortalStoreByPrefix,
  prisma,
  writePortalStore,
} from "@vantaged/db";
import { createSupabaseAdminClient } from "./supabase/server";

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
  updatedAt?: string;
}

const CONTRACTOR_PREFIX = "contractor_account:";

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

export async function listContractorAccounts(): Promise<ProvisionedContractorAccount[]> {
  const rows = await listPortalStoreByPrefix<ProvisionedContractorAccount>(
    CONTRACTOR_PREFIX
  );
  return rows
    .map((r) => r.data)
    .filter((a) => Boolean(a && a.id && a.email))
    .map((a) => {
      const { password: _pw, ...safe } = a as ProvisionedContractorAccount & {
        password?: string;
      };
      return safe;
    });
}

export async function provisionContractorAccount(input: {
  companyName: string;
  rcNumber?: string;
  directorName: string;
  email: string;
  password: string;
  role?: ProvisionedContractorAccount["role"];
  phone?: string;
  submissionId?: string;
  issuedBy?: "Vantaged Admin" | "Company Director";
}): Promise<ProvisionedContractorAccount> {
  const normalizedEmail = String(input.email).trim().toLowerCase();
  const cleanCompanyName = String(input.companyName).trim();
  const cleanRcNumber = String(input.rcNumber || "RC-VERIFIED").trim();
  const cleanDirectorName = String(input.directorName).trim();
  const cleanRole = (input.role || "Director") as ProvisionedContractorAccount["role"];
  const issuedBy = input.issuedBy || "Vantaged Admin";

  const admin = createSupabaseAdminClient();
  const existingAccounts = await listContractorAccounts();
  const existing = existingAccounts.find(
    (a) => a.email.trim().toLowerCase() === normalizedEmail
  );

  let contractor =
    cleanRcNumber && cleanRcNumber !== "RC-PENDING" && cleanRcNumber !== "TRADE-INDIVIDUAL"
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
          cleanRcNumber &&
          cleanRcNumber !== "RC-PENDING" &&
          cleanRcNumber !== "TRADE-INDIVIDUAL"
            ? cleanRcNumber
            : undefined,
        verificationStatus: "VERIFIED",
        verifiedAt: new Date(),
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
    const { data, error } = await admin.auth.admin.updateUserById(existing.id, {
      password: String(input.password),
      user_metadata: { fullName: cleanDirectorName },
      app_metadata: appMetadata,
    });
    if (error || !data?.user) {
      throw new Error(error?.message || "Failed to update contractor credentials.");
    }
    userId = data.user.id;
  } else {
    const { data, error } = await admin.auth.admin.createUser({
      email: normalizedEmail,
      password: String(input.password),
      email_confirm: true,
      user_metadata: { fullName: cleanDirectorName },
      app_metadata: appMetadata,
    });
    if (error || !data?.user) {
      throw new Error(error?.message || "Failed to create contractor credentials.");
    }
    userId = data.user.id;
  }

  let e164Phone = input.phone
    ? String(input.phone).replace(/[^\d+]/g, "")
    : `+001${userId.replace(/-/g, "").slice(0, 12)}`;
  if (!e164Phone.startsWith("+") || e164Phone.length < 8) {
    e164Phone = `+001${userId.replace(/-/g, "").slice(0, 12)}`;
  }
  const conflict = await prisma.user.findFirst({
    where: { phone: e164Phone, NOT: { id: userId } },
  });
  if (conflict) {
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
    phone: input.phone ? String(input.phone).trim() : existing?.phone,
    submissionId: input.submissionId || existing?.submissionId,
    createdAt: existing?.createdAt || new Date().toISOString(),
    issuedBy,
    status: existing?.status || "ACTIVE",
    planId: existing?.planId,
    planName: existing?.planName,
    baseSlots: existing?.baseSlots,
    extraSlots: existing?.extraSlots,
    slotsUsed: existing?.slotsUsed,
    updatedAt: new Date().toISOString(),
  };

  await writePortalStore(`${CONTRACTOR_PREFIX}${record.id}`, record);
  return record;
}
