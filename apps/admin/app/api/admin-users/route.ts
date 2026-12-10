import { NextResponse } from "next/server";
import { prisma, readPortalStore, writePortalStore } from "@vantaged/db";
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
} from "../../../lib/supabase/server";
import type { AdminRole } from "../../../types/admin";

export const dynamic = "force-dynamic";

const ALLOWED_DELEGATED_ROLES: AdminRole[] = [
  "COMPLIANCE_OFFICER",
  "DISPUTES_ARBITRATOR",
  "SUPPORT_SPECIALIST",
];

async function appendAuditLog(entry: {
  actor: string;
  action: string;
  actionLabel: string;
  target: string;
  details: string;
  level?: "INFO" | "SUCCESS" | "WARNING" | "CRITICAL";
}) {
  try {
    const logs = await readPortalStore<any[]>("audit-trail", []);
    const newLog = {
      id: `AUD-${Date.now().toString().slice(-6)}`,
      timestamp:
        new Date().toLocaleString("en-GB", {
          timeZone: "Africa/Lagos",
          day: "2-digit",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
        }) + " WAT",
      actor: entry.actor,
      action: entry.action,
      actionLabel: entry.actionLabel,
      target: entry.target,
      details: entry.details,
      ipAddress: "127.0.0.1 (Private Admin Network)",
      level: entry.level || "INFO",
    };
    await writePortalStore("audit-trail", [newLog, ...logs].slice(0, 500));
  } catch (err) {
    console.warn("[admin-users] audit log append skipped:", err);
  }
}

async function getAuthenticatedAdmin() {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  if (data.user.app_metadata?.portal !== "admin") return null;
  return data.user;
}

/**
 * GET /api/admin-users — SUPER_ADMIN only.
 * Lists all Supabase Auth users with app_metadata.portal === "admin".
 */
export async function GET() {
  try {
    const actor = await getAuthenticatedAdmin();
    if (!actor) {
      return NextResponse.json(
        { success: false, error: "Admin authentication required." },
        { status: 401 }
      );
    }
    if (actor.app_metadata?.role !== "SUPER_ADMIN") {
      return NextResponse.json(
        {
          success: false,
          error: "Only the Super Admin can view or manage admin accounts.",
        },
        { status: 403 }
      );
    }

    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.auth.admin.listUsers({
      page: 1,
      perPage: 200,
    });
    if (error) {
      return NextResponse.json(
        { success: false, error: error.message || "Failed to list admin users." },
        { status: 500 }
      );
    }

    const admins = (data?.users || [])
      .filter((u) => u.app_metadata?.portal === "admin")
      .map((u) => ({
        id: u.id,
        name:
          (u.user_metadata?.fullName as string) ||
          (u.app_metadata?.fullName as string) ||
          u.email?.split("@")[0] ||
          "Admin",
        email: u.email || "",
        role: (u.app_metadata?.role as AdminRole) || "SUPPORT_SPECIALIST",
        isRootAdmin: Boolean(u.app_metadata?.isRootAdmin),
        createdAt: u.created_at,
        lastSignInAt: u.last_sign_in_at || null,
      }))
      .sort((a, b) => {
        if (a.role === "SUPER_ADMIN" && b.role !== "SUPER_ADMIN") return -1;
        if (b.role === "SUPER_ADMIN" && a.role !== "SUPER_ADMIN") return 1;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });

    return NextResponse.json({ success: true, data: admins });
  } catch (err) {
    console.error("[admin/api/admin-users] GET error:", err);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}

/**
 * POST /api/admin-users — SUPER_ADMIN only.
 * Creates an operational admin account (never SUPER_ADMIN).
 */
export async function POST(request: Request) {
  try {
    const actor = await getAuthenticatedAdmin();
    if (!actor) {
      return NextResponse.json(
        { success: false, error: "Admin authentication required." },
        { status: 401 }
      );
    }
    if (actor.app_metadata?.role !== "SUPER_ADMIN") {
      return NextResponse.json(
        {
          success: false,
          error: "Only the Super Admin can create new admin accounts.",
        },
        { status: 403 }
      );
    }

    const body = await request.json();
    const fullName = String(body?.fullName || "").trim();
    const email = String(body?.email || "").trim().toLowerCase();
    const password = String(body?.password || "");
    const role = String(body?.role || "SUPPORT_SPECIALIST") as AdminRole;

    if (!fullName || !email || !password) {
      return NextResponse.json(
        { success: false, error: "Full name, email, and password are required." },
        { status: 400 }
      );
    }
    if (password.length < 8) {
      return NextResponse.json(
        { success: false, error: "Password must be at least 8 characters." },
        { status: 400 }
      );
    }
    if (!ALLOWED_DELEGATED_ROLES.includes(role)) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Operational admins can only be assigned COMPLIANCE_OFFICER, DISPUTES_ARBITRATOR, or SUPPORT_SPECIALIST.",
        },
        { status: 400 }
      );
    }

    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { fullName },
      app_metadata: {
        portal: "admin",
        role,
        fullName,
        isRootAdmin: false,
        createdBy: actor.id,
      },
    });

    if (error || !data?.user) {
      return NextResponse.json(
        { success: false, error: error?.message || "Failed to create admin user." },
        { status: 400 }
      );
    }

    await prisma.user.upsert({
      where: { id: data.user.id },
      create: {
        id: data.user.id,
        fullName,
        email,
        phone: `+999${data.user.id.replace(/-/g, "").slice(0, 12)}`,
        isPlatformAdmin: true,
      },
      update: {
        fullName,
        email,
        isPlatformAdmin: true,
      },
    });

    await appendAuditLog({
      actor: `${actor.user_metadata?.fullName || actor.email} (Super Admin)`,
      action: "ADMIN_CREATED",
      actionLabel: "Operational Admin Account Created",
      target: `${fullName} (${email})`,
      details: `Assigned role ${role}. Password stored hashed in Supabase Auth.`,
      level: "SUCCESS",
    });

    return NextResponse.json({
      success: true,
      data: {
        id: data.user.id,
        name: fullName,
        email,
        role,
        isRootAdmin: false,
        createdAt: data.user.created_at,
        lastSignInAt: null,
      },
    });
  } catch (err) {
    console.error("[admin/api/admin-users] POST error:", err);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/admin-users — Any authenticated admin can update THEIR OWN
 * fullName, email, and/or password (requires currentPassword for email/password change).
 */
export async function PATCH(request: Request) {
  try {
    const actor = await getAuthenticatedAdmin();
    if (!actor) {
      return NextResponse.json(
        { success: false, error: "Admin authentication required." },
        { status: 401 }
      );
    }

    const body = await request.json();
    const fullName =
      body?.fullName !== undefined ? String(body.fullName).trim() : undefined;
    const newEmail =
      body?.newEmail !== undefined
        ? String(body.newEmail).trim().toLowerCase()
        : undefined;
    const currentPassword = String(body?.currentPassword || "");
    const newPassword =
      body?.newPassword !== undefined ? String(body.newPassword) : undefined;

    const changingEmail = Boolean(newEmail && newEmail !== actor.email?.toLowerCase());
    const changingPassword = Boolean(newPassword && newPassword.length > 0);

    if (changingPassword && newPassword!.length < 8) {
      return NextResponse.json(
        { success: false, error: "New password must be at least 8 characters." },
        { status: 400 }
      );
    }

    // Require current password verification before changing email or password
    if (changingEmail || changingPassword) {
      if (!currentPassword) {
        return NextResponse.json(
          {
            success: false,
            error: "Current password is required to change your email or password.",
          },
          { status: 400 }
        );
      }
      const supabase = await createSupabaseServerClient();
      const { error: verifyErr } = await supabase.auth.signInWithPassword({
        email: actor.email || "",
        password: currentPassword,
      });
      if (verifyErr) {
        return NextResponse.json(
          { success: false, error: "Current password is incorrect." },
          { status: 401 }
        );
      }
    }

    const nextName =
      fullName ||
      (actor.user_metadata?.fullName as string) ||
      (actor.app_metadata?.fullName as string) ||
      actor.email?.split("@")[0] ||
      "Admin";
    const nextEmail = changingEmail ? newEmail! : actor.email || "";

    const admin = createSupabaseAdminClient();
    const { error: updErr } = await admin.auth.admin.updateUserById(actor.id, {
      ...(changingEmail ? { email: nextEmail, email_confirm: true } : {}),
      ...(changingPassword ? { password: newPassword } : {}),
      user_metadata: {
        ...(actor.user_metadata || {}),
        fullName: nextName,
      },
      app_metadata: {
        ...(actor.app_metadata || {}),
        fullName: nextName,
      },
    });

    if (updErr) {
      return NextResponse.json(
        { success: false, error: updErr.message || "Failed to update account." },
        { status: 400 }
      );
    }

    // Refresh cookie session if email or password changed so the admin stays logged in smoothly
    if (changingEmail || changingPassword) {
      const supabase = await createSupabaseServerClient();
      await supabase.auth.signInWithPassword({
        email: nextEmail,
        password: changingPassword ? newPassword! : currentPassword,
      });
    }

    await prisma.user
      .update({
        where: { id: actor.id },
        data: { fullName: nextName, email: nextEmail },
      })
      .catch(() => {});

    await appendAuditLog({
      actor: `${nextName} (${actor.app_metadata?.role})`,
      action: "ADMIN_SELF_UPDATE",
      actionLabel: "Admin Credentials / Profile Updated",
      target: nextEmail,
      details: [
        fullName ? "Updated display name" : null,
        changingEmail ? "Updated login email" : null,
        changingPassword ? "Updated password" : null,
      ]
        .filter(Boolean)
        .join(", "),
      level: "INFO",
    });

    return NextResponse.json({
      success: true,
      data: {
        id: actor.id,
        name: nextName,
        email: nextEmail,
      },
    });
  } catch (err) {
    console.error("[admin/api/admin-users] PATCH error:", err);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/admin-users?id=<userId> — SUPER_ADMIN only.
 * Revokes an operational admin account (never self or SUPER_ADMIN / Root Admin).
 */
export async function DELETE(request: Request) {
  try {
    const actor = await getAuthenticatedAdmin();
    if (!actor) {
      return NextResponse.json(
        { success: false, error: "Admin authentication required." },
        { status: 401 }
      );
    }
    if (actor.app_metadata?.role !== "SUPER_ADMIN") {
      return NextResponse.json(
        {
          success: false,
          error: "Only the Super Admin can revoke admin accounts.",
        },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const targetId = searchParams.get("id")?.trim();
    if (!targetId) {
      return NextResponse.json(
        { success: false, error: "Target admin id is required." },
        { status: 400 }
      );
    }
    if (targetId === actor.id) {
      return NextResponse.json(
        { success: false, error: "You cannot delete your own Super Admin account." },
        { status: 400 }
      );
    }

    const admin = createSupabaseAdminClient();
    const { data: targetRes, error: fetchErr } =
      await admin.auth.admin.getUserById(targetId);
    if (fetchErr || !targetRes?.user) {
      return NextResponse.json(
        { success: false, error: "Admin account not found." },
        { status: 404 }
      );
    }

    const target = targetRes.user;
    if (
      target.app_metadata?.portal !== "admin" ||
      target.app_metadata?.role === "SUPER_ADMIN" ||
      target.app_metadata?.isRootAdmin
    ) {
      return NextResponse.json(
        { success: false, error: "Cannot revoke a Super Admin or non-admin account." },
        { status: 403 }
      );
    }

    const { error: delErr } = await admin.auth.admin.deleteUser(targetId);
    if (delErr) {
      return NextResponse.json(
        { success: false, error: delErr.message || "Failed to revoke admin." },
        { status: 500 }
      );
    }

    await prisma.user.deleteMany({ where: { id: targetId } }).catch(() => {});

    await appendAuditLog({
      actor: `${actor.user_metadata?.fullName || actor.email} (Super Admin)`,
      action: "ADMIN_REVOKED",
      actionLabel: "Operational Admin Account Revoked",
      target: target.email || targetId,
      details: `Removed ${target.app_metadata?.role || "admin"} access from Supabase Auth.`,
      level: "WARNING",
    });

    return NextResponse.json({ success: true, id: targetId });
  } catch (err) {
    console.error("[admin/api/admin-users] DELETE error:", err);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}
