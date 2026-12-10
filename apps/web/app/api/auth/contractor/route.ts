import { NextResponse } from "next/server";
import { prisma } from "@vantaged/db";
import { createSupabaseServerClient } from "../../../../lib/supabase/server";
import type { ProvisionedContractorAccount } from "../../contractor-accounts/route";

export const dynamic = "force-dynamic";

const CONTRACTOR_PREFIX = "contractor_account:";
const GENERIC_AUTH_ERROR =
  "Invalid credentials or role selection. Please check your details and try again.";

async function getContractorProfile(
  userId: string
): Promise<ProvisionedContractorAccount | null> {
  const row = await prisma.portalStore.findUnique({
    where: { key: `${CONTRACTOR_PREFIX}${userId}` },
  });
  if (!row?.data || typeof row.data !== "object") return null;
  const { password: _pw, ...safe } =
    row.data as unknown as ProvisionedContractorAccount & { password?: string };
  return { ...safe, id: userId };
}

export async function GET() {
  try {
    const supabase = await createSupabaseServerClient("contractor");
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user || data.user.app_metadata?.portal !== "contractor") {
      return NextResponse.json({ success: true, data: null });
    }

    const profile = await getContractorProfile(data.user.id);
    if (!profile) {
      return NextResponse.json({
        success: true,
        data: {
          id: data.user.id,
          email: data.user.email || "",
          directorName:
            (data.user.user_metadata?.fullName as string) ||
            data.user.email?.split("@")[0] ||
            "Team Member",
          role: (data.user.app_metadata?.role as string) || "Director",
          companyId: data.user.app_metadata?.companyId,
          companyName:
            (data.user.app_metadata?.companyName as string) || "Vantaged Partner",
          rcNumber: (data.user.app_metadata?.rcNumber as string) || "RC-PENDING",
          status: "ACTIVE",
        },
      });
    }

    return NextResponse.json({ success: true, data: profile });
  } catch (err) {
    console.error("[api/auth/contractor] GET error:", err);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const action = (body?.action || "signin") as "signin" | "logout";

    const supabase = await createSupabaseServerClient("contractor");

    if (action === "logout") {
      await supabase.auth.signOut();
      return NextResponse.json({ success: true });
    }

    const normalizedEmail = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const selectedRoleLabel = body.selectedRoleLabel
      ? String(body.selectedRoleLabel).trim()
      : "";

    if (!normalizedEmail || !password) {
      return NextResponse.json(
        { success: false, error: GENERIC_AUTH_ERROR },
        { status: 401 }
      );
    }

    const { data: signInData, error: signInErr } =
      await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      });

    if (signInErr || !signInData.user) {
      return NextResponse.json(
        { success: false, error: GENERIC_AUTH_ERROR },
        { status: 401 }
      );
    }

    // Authorize strictly via app_metadata (never user_metadata)
    const appMeta = signInData.user.app_metadata || {};
    if (appMeta.portal !== "contractor") {
      await supabase.auth.signOut();
      return NextResponse.json(
        { success: false, error: GENERIC_AUTH_ERROR },
        { status: 401 }
      );
    }

    const profile = await getContractorProfile(signInData.user.id);
    const assignedRole = String(profile?.role || appMeta.role || "Director");

    if (profile?.status === "SUSPENDED") {
      await supabase.auth.signOut();
      return NextResponse.json(
        {
          success: false,
          error:
            "This company account has been suspended by Vantaged Admin. You cannot sign in until your account is reinstated.",
        },
        { status: 403 }
      );
    }

    // PRD CO-3: Role mismatch returns the same generic error as invalid password
    if (
      selectedRoleLabel &&
      assignedRole.toLowerCase() !== selectedRoleLabel.toLowerCase()
    ) {
      await supabase.auth.signOut();
      return NextResponse.json(
        { success: false, error: GENERIC_AUTH_ERROR },
        { status: 401 }
      );
    }

    await prisma.user
      .update({
        where: { id: signInData.user.id },
        data: { lastLoginAt: new Date() },
      })
      .catch(() => {});

    const safeAccount: ProvisionedContractorAccount = profile || {
      id: signInData.user.id,
      companyId: appMeta.companyId as string | undefined,
      companyName: (appMeta.companyName as string) || "Vantaged Partner",
      rcNumber: (appMeta.rcNumber as string) || "RC-PENDING",
      directorName:
        (signInData.user.user_metadata?.fullName as string) ||
        normalizedEmail.split("@")[0],
      email: normalizedEmail,
      role: assignedRole as ProvisionedContractorAccount["role"],
      createdAt: signInData.user.created_at,
      issuedBy: "Vantaged Admin",
      status: "ACTIVE",
    };

    return NextResponse.json({ success: true, data: safeAccount });
  } catch (err) {
    console.error("[api/auth/contractor] POST error:", err);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  try {
    const supabase = await createSupabaseServerClient("contractor");
    await supabase.auth.signOut();
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[api/auth/contractor] DELETE error:", err);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}
