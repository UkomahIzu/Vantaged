import { NextResponse } from "next/server";
import { prisma } from "@vantaged/db";
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
} from "../../../../lib/supabase/server";

export const dynamic = "force-dynamic";

export interface StoredOwnerAccount {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  countryCode: string;
  role: string;
  idMethod: "NIN" | "PASSPORT";
  idNumber: string;
  orgName?: string;
  rcNumber?: string;
  stateRegion?: string;
  currency?: "NGN" | "USD";
  bankName?: string;
  accountNumber?: string;
  accountName?: string;
  tierId?: string;
  extraSlots?: number;
  is2FAEnabled?: boolean;
  notificationPrefs?: Record<string, boolean>;
  createdAt: string;
  updatedAt?: string;
}

const OWNER_PROFILE_PREFIX = "owner_profile:";

function ownerProfileKey(userId: string): string {
  return `${OWNER_PROFILE_PREFIX}${userId}`;
}

function normalizeE164(countryCode: string, phone: string, fallbackId: string): string {
  const digits = `${countryCode || "+234"}${phone || ""}`.replace(/[^\d+]/g, "");
  if (digits.length >= 8) {
    return digits.startsWith("+") ? digits : `+${digits}`;
  }
  return `+000${fallbackId.replace(/-/g, "").slice(0, 12)}`;
}

async function resolveAuthUser(request: Request) {
  const authHeader = request.headers.get("authorization") || "";
  if (authHeader.toLowerCase().startsWith("bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) {
      const admin = createSupabaseAdminClient();
      const { data, error } = await admin.auth.getUser(token);
      if (!error && data.user) return data.user;
    }
  }

  const supabase = await createSupabaseServerClient("owner");
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  return data.user;
}

async function getOwnerProfile(userId: string): Promise<StoredOwnerAccount | null> {
  const storeRow = await prisma.portalStore.findUnique({
    where: { key: ownerProfileKey(userId) },
  });
  if (storeRow?.data && typeof storeRow.data === "object") {
    const profile = storeRow.data as unknown as StoredOwnerAccount;
    return { ...profile, id: userId };
  }

  const dbUser = await prisma.user.findUnique({ where: { id: userId } });
  if (!dbUser) return null;

  return {
    id: dbUser.id,
    fullName: dbUser.fullName,
    email: dbUser.email,
    phone: dbUser.phone,
    countryCode: "+234",
    role: "Owner Admin",
    idMethod: "NIN",
    idNumber: "",
    createdAt: dbUser.createdAt.toISOString(),
  };
}

async function saveOwnerProfile(profile: StoredOwnerAccount): Promise<void> {
  await prisma.portalStore.upsert({
    where: { key: ownerProfileKey(profile.id) },
    create: {
      key: ownerProfileKey(profile.id),
      data: profile as unknown as object,
    },
    update: {
      data: profile as unknown as object,
    },
  });
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204 });
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const identifier = searchParams.get("identifier")?.trim().toLowerCase();

    if (identifier) {
      const cleanPhone = identifier.replace(/\s+/g, "");
      const dbUser = await prisma.user.findFirst({
        where: {
          OR: [
            { email: { equals: identifier, mode: "insensitive" } },
            { phone: cleanPhone },
          ],
        },
        select: {
          id: true,
          fullName: true,
          email: true,
        },
      });
      return NextResponse.json({ success: true, data: dbUser || null });
    }

    const authUser = await resolveAuthUser(request);
    if (!authUser || authUser.app_metadata?.portal !== "owner") {
      return NextResponse.json({ success: true, data: null });
    }

    const profile = await getOwnerProfile(authUser.id);
    return NextResponse.json({ success: true, data: profile });
  } catch (err) {
    console.error("[api/auth/owners] GET error:", err);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const action = body?.action as "signup" | "signin" | "login" | "logout" | "google";

    if (action === "logout") {
      const supabase = await createSupabaseServerClient("owner");
      await supabase.auth.signOut();
      return NextResponse.json({ success: true });
    }

    if (action === "signup") {
      const normalizedEmail = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");
      const fullName = String(body.fullName || "").trim();

      if (!normalizedEmail || !password || !fullName) {
        return NextResponse.json(
          { success: false, error: "Please fill in your full name, email, and password." },
          { status: 400 }
        );
      }

      if (password.length < 6) {
        return NextResponse.json(
          { success: false, error: "Password must be at least 6 characters long." },
          { status: 400 }
        );
      }

      const admin = createSupabaseAdminClient();
      const { data: createdAuth, error: createErr } = await admin.auth.admin.createUser({
        email: normalizedEmail,
        password,
        email_confirm: true,
        user_metadata: {
          fullName,
        },
        app_metadata: {
          portal: "owner",
          role: "CLIENT_ADMIN",
        },
      });

      if (createErr || !createdAuth?.user) {
        const msg = createErr?.message || "Failed to create account.";
        const isDuplicate =
          msg.toLowerCase().includes("already") || msg.toLowerCase().includes("exists");
        return NextResponse.json(
          {
            success: false,
            error: isDuplicate
              ? "An account with this email already exists. Please log in instead."
              : msg,
          },
          { status: isDuplicate ? 409 : 400 }
        );
      }

      const userId = createdAuth.user.id;
      const countryCode = String(body.countryCode || "+234").trim();
      const rawPhone = String(body.phone || "").trim();
      let e164Phone = normalizeE164(countryCode, rawPhone, userId);

      // Ensure User.phone unique constraint never fails if another user registered the same phone
      const existingPhone = await prisma.user.findUnique({ where: { phone: e164Phone } });
      if (existingPhone) {
        e164Phone = `+000${userId.replace(/-/g, "").slice(0, 12)}`;
      }

      const orgName = body.orgName ? String(body.orgName).trim() : undefined;
      const nowIso = new Date().toISOString();

      await prisma.$transaction(async (tx) => {
        await tx.user.upsert({
          where: { id: userId },
          create: {
            id: userId,
            fullName,
            email: normalizedEmail,
            phone: e164Phone,
            lastLoginAt: new Date(),
          },
          update: {
            fullName,
            email: normalizedEmail,
            phone: e164Phone,
            lastLoginAt: new Date(),
          },
        });

        const clientAccount = await tx.clientAccount.create({
          data: {
            type: orgName ? "ORGANISATION" : "INDIVIDUAL",
            name: orgName || fullName,
          },
        });

        await tx.clientMember.create({
          data: {
            clientAccountId: clientAccount.id,
            userId,
            role: "CLIENT_ADMIN",
            modules: [],
          },
        });
      });

      const profile: StoredOwnerAccount = {
        id: userId,
        fullName,
        email: normalizedEmail,
        phone: rawPhone,
        countryCode,
        role: String(body.role || "Owner Admin"),
        idMethod: body.idMethod === "PASSPORT" ? "PASSPORT" : "NIN",
        idNumber: String(body.idNumber || "").trim(),
        orgName,
        rcNumber: body.rcNumber ? String(body.rcNumber).trim() : undefined,
        createdAt: nowIso,
      };
      await saveOwnerProfile(profile);

      // Establish HTTP-only session cookie via Supabase Auth
      const supabase = await createSupabaseServerClient("owner");
      const { data: sessionData } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      });

      return NextResponse.json({
        success: true,
        data: {
          ...profile,
          accessToken: sessionData?.session?.access_token,
        },
      });
    }

    if (action === "signin" || action === "login") {
      const normalizedEmail = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");

      if (!normalizedEmail || !password) {
        return NextResponse.json(
          {
            success: false,
            error: "Invalid email or password. Please check your credentials and try again.",
          },
          { status: 401 }
        );
      }

      const supabase = await createSupabaseServerClient("owner");
      const { data: signInData, error: signInErr } =
        await supabase.auth.signInWithPassword({
          email: normalizedEmail,
          password,
        });

      if (signInErr || !signInData.user) {
        return NextResponse.json(
          {
            success: false,
            error: "Invalid email or password. Please check your credentials and try again.",
          },
          { status: 401 }
        );
      }

      // Authorize using app_metadata (never user_metadata)
      if (signInData.user.app_metadata?.portal !== "owner") {
        await supabase.auth.signOut();
        return NextResponse.json(
          {
            success: false,
            error: "Invalid email or password. Please check your credentials and try again.",
          },
          { status: 401 }
        );
      }

      await prisma.user
        .update({
          where: { id: signInData.user.id },
          data: { lastLoginAt: new Date() },
        })
        .catch(() => {});

      const profile =
        (await getOwnerProfile(signInData.user.id)) ||
        ({
          id: signInData.user.id,
          fullName:
            (signInData.user.user_metadata?.fullName as string) ||
            normalizedEmail.split("@")[0],
          email: normalizedEmail,
          phone: "",
          countryCode: "+234",
          role: "Owner Admin",
          idMethod: "NIN",
          idNumber: "",
          createdAt: signInData.user.created_at,
        } satisfies StoredOwnerAccount);

      return NextResponse.json({
        success: true,
        data: {
          ...profile,
          accessToken: signInData.session?.access_token,
        },
      });
    }

    if (action === "google") {
      return NextResponse.json(
        {
          success: false,
          error:
            "Google sign-in requires OAuth verification. Please use email and password or configure Google OAuth in Supabase.",
        },
        { status: 400 }
      );
    }

    return NextResponse.json(
      { success: false, error: "Invalid auth action." },
      { status: 400 }
    );
  } catch (err) {
    console.error("[api/auth/owners] POST error:", err);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  try {
    const supabase = await createSupabaseServerClient("owner");
    await supabase.auth.signOut();
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[api/auth/owners] DELETE error:", err);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const authUser = await resolveAuthUser(request);
    if (!authUser || authUser.app_metadata?.portal !== "owner") {
      return NextResponse.json(
        { success: false, error: "Authentication required." },
        { status: 401 }
      );
    }

    const body = await request.json();
    const {
      fullName,
      newEmail,
      phone,
      countryCode,
      role,
      orgName,
      rcNumber,
      stateRegion,
      currency,
      bankName,
      accountNumber,
      accountName,
      tierId,
      extraSlots,
      addExtraSlots,
      is2FAEnabled,
      notificationPrefs,
      currentPassword,
      newPassword,
    } = body || {};

    const current = await getOwnerProfile(authUser.id);
    if (!current) {
      return NextResponse.json(
        { success: false, error: "Owner account not found." },
        { status: 404 }
      );
    }

    const admin = createSupabaseAdminClient();

    if (newPassword !== undefined) {
      if (String(newPassword).length < 6) {
        return NextResponse.json(
          { success: false, error: "New password must be at least 6 characters." },
          { status: 400 }
        );
      }
      if (currentPassword !== undefined) {
        const supabase = await createSupabaseServerClient("owner");
        const { error: verifyErr } = await supabase.auth.signInWithPassword({
          email: current.email,
          password: String(currentPassword),
        });
        if (verifyErr) {
          return NextResponse.json(
            { success: false, error: "Current password is incorrect." },
            { status: 401 }
          );
        }
      }
      const { error: pwdErr } = await admin.auth.admin.updateUserById(authUser.id, {
        password: String(newPassword),
      });
      if (pwdErr) {
        return NextResponse.json(
          { success: false, error: pwdErr.message || "Failed to update password." },
          { status: 400 }
        );
      }
    }

    const nextEmail = newEmail
      ? String(newEmail).trim().toLowerCase()
      : current.email;
    if (nextEmail !== current.email.trim().toLowerCase()) {
      const { error: emailErr } = await admin.auth.admin.updateUserById(authUser.id, {
        email: nextEmail,
        email_confirm: true,
      });
      if (emailErr) {
        return NextResponse.json(
          {
            success: false,
            error: emailErr.message || "Another account already uses this email.",
          },
          { status: 409 }
        );
      }
    }

    const nextExtraSlots =
      typeof extraSlots === "number"
        ? Math.max(0, extraSlots)
        : typeof addExtraSlots === "number"
        ? Math.max(0, (Number(current.extraSlots) || 0) + addExtraSlots)
        : current.extraSlots;

    const updated: StoredOwnerAccount = {
      ...current,
      ...(fullName !== undefined && String(fullName).trim()
        ? { fullName: String(fullName).trim() }
        : {}),
      email: nextEmail,
      ...(phone !== undefined ? { phone: String(phone).trim() } : {}),
      ...(countryCode !== undefined ? { countryCode: String(countryCode).trim() } : {}),
      ...(role !== undefined ? { role: String(role).trim() } : {}),
      ...(orgName !== undefined ? { orgName: String(orgName).trim() } : {}),
      ...(rcNumber !== undefined ? { rcNumber: String(rcNumber).trim() } : {}),
      ...(stateRegion !== undefined ? { stateRegion: String(stateRegion).trim() } : {}),
      ...(currency === "NGN" || currency === "USD" ? { currency } : {}),
      ...(bankName !== undefined ? { bankName: String(bankName).trim() } : {}),
      ...(accountNumber !== undefined ? { accountNumber: String(accountNumber).trim() } : {}),
      ...(accountName !== undefined ? { accountName: String(accountName).trim() } : {}),
      ...(tierId !== undefined ? { tierId: String(tierId) } : {}),
      ...(nextExtraSlots !== undefined ? { extraSlots: nextExtraSlots } : {}),
      ...(typeof is2FAEnabled === "boolean" ? { is2FAEnabled } : {}),
      ...(notificationPrefs && typeof notificationPrefs === "object"
        ? { notificationPrefs }
        : {}),
      updatedAt: new Date().toISOString(),
    };

    await saveOwnerProfile(updated);
    await prisma.user
      .update({
        where: { id: authUser.id },
        data: {
          fullName: updated.fullName,
          email: updated.email,
        },
      })
      .catch(() => {});

    return NextResponse.json({ success: true, data: updated });
  } catch (err) {
    console.error("[api/auth/owners] PATCH error:", err);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}
