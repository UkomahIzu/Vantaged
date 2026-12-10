import { NextResponse } from "next/server";
import type { User as SupabaseUser } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "../../../lib/supabase/server";
import type { AdminRole, AdminUser } from "../../../types/admin";

export const dynamic = "force-dynamic";

const ROLE_META: Record<
  AdminRole,
  { roleTitle: string; securityLevel: string; department: string }
> = {
  SUPER_ADMIN: {
    roleTitle: "Platform Super Admin · Head of Operations",
    securityLevel: "Level 3 · Full Platform Authority",
    department: "Executive Operations",
  },
  COMPLIANCE_OFFICER: {
    roleTitle: "Senior CAC & Regulatory Compliance Lead",
    securityLevel: "Level 2 · Verification & Licenses",
    department: "Legal & Regulatory Compliance",
  },
  DISPUTES_ARBITRATOR: {
    roleTitle: "Commercial Arbitration & Escrow Lead",
    securityLevel: "Level 2 · Dispute & Risk Resolution",
    department: "Arbitration & Risk",
  },
  SUPPORT_SPECIALIST: {
    roleTitle: "Contractor Onboarding Specialist",
    securityLevel: "Level 1 · Read & Support Ops",
    department: "Partner Operations",
  },
};

function toAdminUser(user: SupabaseUser): AdminUser | null {
  const appMeta = user.app_metadata || {};
  if (appMeta.portal !== "admin") return null;

  const rawRole = String(appMeta.role || "SUPER_ADMIN") as AdminRole;
  const role: AdminRole = rawRole in ROLE_META ? rawRole : "SUPPORT_SPECIALIST";
  const meta = ROLE_META[role];
  const fullName =
    (user.user_metadata?.fullName as string) ||
    (appMeta.fullName as string) ||
    user.email?.split("@")[0] ||
    "Vantaged Admin";
  const initials = fullName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("") || "VA";

  return {
    id: user.id,
    name: fullName,
    email: user.email || "",
    role,
    roleTitle: meta.roleTitle,
    securityLevel: meta.securityLevel,
    department: meta.department,
    lastLogin: user.last_sign_in_at
      ? new Date(user.last_sign_in_at).toLocaleString("en-GB", {
          timeZone: "Africa/Lagos",
          hour: "2-digit",
          minute: "2-digit",
          day: "2-digit",
          month: "short",
        }) + " WAT"
      : "Active Session",
    avatar: initials,
  };
}

export async function GET() {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) {
      return NextResponse.json({ success: true, data: null });
    }
    const adminUser = toAdminUser(data.user);
    return NextResponse.json({ success: true, data: adminUser });
  } catch (err) {
    console.error("[admin/api/auth] GET error:", err);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const email = String(body?.email || "").trim().toLowerCase();
    const password = String(body?.password || "");

    if (!email || !password) {
      return NextResponse.json(
        { success: false, error: "Invalid admin email or password." },
        { status: 401 }
      );
    }

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error || !data.user) {
      return NextResponse.json(
        { success: false, error: "Invalid admin email or password." },
        { status: 401 }
      );
    }

    const adminUser = toAdminUser(data.user);
    if (!adminUser) {
      await supabase.auth.signOut();
      return NextResponse.json(
        { success: false, error: "Invalid admin email or password." },
        { status: 401 }
      );
    }

    return NextResponse.json({ success: true, data: adminUser });
  } catch (err) {
    console.error("[admin/api/auth] POST error:", err);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  try {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[admin/api/auth] DELETE error:", err);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}
