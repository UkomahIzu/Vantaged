import { NextResponse } from "next/server";
import { prisma, readPortalStore, writePortalStore } from "@vantaged/db";
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
} from "../../../../lib/supabase/server";
import {
  CLIENT_REPS_STORE_KEY,
  withComputedCodeStatus,
  type StoredClientRep,
} from "../route";

export const dynamic = "force-dynamic";

function normalizeCode(raw: string): string {
  return decodeURIComponent(raw || "").trim().toUpperCase();
}

/**
 * GET /api/client-reps/[code] — Publicly verifies a Rep Link Code (read-only preview)
 * so the Representative can confirm who invited them before activating their login.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await context.params;
    const normalized = normalizeCode(code);
    if (!normalized) {
      return NextResponse.json(
        { success: false, error: "Link code is required." },
        { status: 400 }
      );
    }

    const allReps = await readPortalStore<StoredClientRep[]>(
      CLIENT_REPS_STORE_KEY,
      []
    );
    const found = allReps.find(
      (r) => r.linkCode.trim().toUpperCase() === normalized
    );

    if (!found) {
      return NextResponse.json(
        { success: false, error: "Invalid link code. Please check with the property owner." },
        { status: 404 }
      );
    }

    const computed = withComputedCodeStatus(found);
    if (computed.codeStatus === "REVOKED") {
      return NextResponse.json(
        { success: false, error: "This representative link code has been revoked by the owner." },
        { status: 410 }
      );
    }
    if (computed.codeStatus === "EXPIRED") {
      return NextResponse.json(
        { success: false, error: "This link code has expired. Ask the owner to regenerate a new code." },
        { status: 410 }
      );
    }

    // Check if this Representative already has an existing Vantaged account (from a previous Owner)
    // or is currently signed into the Rep portal in this browser.
    const normalizedEmail = computed.email.trim().toLowerCase();
    const existingRepMatch = allReps.find(
      (r) =>
        Boolean(r.repUserId) &&
        r.email.trim().toLowerCase() === normalizedEmail
    );
    let existingUser = existingRepMatch
      ? { id: existingRepMatch.repUserId! }
      : await prisma.user.findFirst({
          where: { email: { equals: normalizedEmail, mode: "insensitive" } },
          select: { id: true },
        });

    let signedInAsRep = false;
    try {
      const supabase = await createSupabaseServerClient("rep");
      const { data: authData } = await supabase.auth.getUser();
      if (authData?.user && authData.user.app_metadata?.portal === "client_rep") {
        signedInAsRep = true;
        if (!existingUser) {
          existingUser = { id: authData.user.id };
        }
      }
    } catch {
      // ignore cookie read errors on public preview
    }

    return NextResponse.json({
      success: true,
      data: {
        repId: computed.id,
        name: computed.name,
        email: computed.email,
        title: computed.title,
        discipline: computed.discipline,
        ownerName: computed.ownerName,
        assignedProjects: computed.assignedProjects,
        linkCode: computed.linkCode,
        codeStatus: computed.codeStatus,
        codeExpiresAt: computed.codeExpiresAt,
        hasExistingAccount: Boolean(existingUser),
        signedInAsRep,
      },
    });
  } catch (err) {
    console.error("[api/client-reps/[code]] GET error:", err);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}

/**
 * POST /api/client-reps/[code] — Claims a PENDING Rep Link Code by creating/updating
 * the Representative's Supabase Auth account (app_metadata.portal = "client_rep"),
 * linking them to the Owner, and signing them in with an isolated Rep cookie.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await context.params;
    const normalized = normalizeCode(code);
    const body = await request.json();
    const password = String(body?.password || "");
    const phone = String(body?.phone || "").trim();
    const fullName = String(body?.fullName || "").trim();
    const title = String(body?.title || "").trim();
    const location = String(body?.location || "").trim();
    const licenseNumber = String(body?.licenseNumber || "").trim();

    const allReps = await readPortalStore<StoredClientRep[]>(
      CLIENT_REPS_STORE_KEY,
      []
    );
    const idx = allReps.findIndex(
      (r) => r.linkCode.trim().toUpperCase() === normalized
    );
    if (idx === -1) {
      return NextResponse.json(
        { success: false, error: "Invalid link code." },
        { status: 404 }
      );
    }

    const computed = withComputedCodeStatus(allReps[idx]);
    if (computed.codeStatus === "REVOKED") {
      return NextResponse.json(
        { success: false, error: "This link code has been revoked." },
        { status: 410 }
      );
    }
    if (computed.codeStatus === "EXPIRED") {
      return NextResponse.json(
        { success: false, error: "This link code has expired. Ask the owner to regenerate it." },
        { status: 410 }
      );
    }
    if (computed.codeStatus === "CLAIMED") {
      return NextResponse.json(
        { success: false, error: "This link code has already been claimed. Please sign in with your email and password." },
        { status: 409 }
      );
    }

    const repName = fullName || computed.name;
    const repEmail = (body?.email ? String(body.email) : computed.email)
      .trim()
      .toLowerCase();
    const admin = createSupabaseAdminClient();
    const supabase = await createSupabaseServerClient("rep");

    const appMetadata = {
      portal: "client_rep",
      role: "CLIENT_REP",
      repId: computed.id,
      ownerId: computed.ownerId,
      ownerName: computed.ownerName,
    };

    // Check if the caller is ALREADY signed into the Rep portal (e.g. switching/adding a new Owner from dashboard or /rep/join)
    let signedInRepUser: { id: string; email?: string } | null = null;
    try {
      const { data: currentAuth } = await supabase.auth.getUser();
      if (
        currentAuth?.user &&
        currentAuth.user.app_metadata?.portal === "client_rep"
      ) {
        signedInRepUser = {
          id: currentAuth.user.id,
          email: currentAuth.user.email,
        };
      }
    } catch {
      // Not signed in
    }

    // Check if an existing Representative account already exists for this email (e.g. from a previous Owner)
    const priorRepRecord = allReps.find(
      (r) =>
        Boolean(r.repUserId) &&
        r.email.trim().toLowerCase() === repEmail
    );
    const existingDbUser = priorRepRecord?.repUserId
      ? { id: priorRepRecord.repUserId }
      : await prisma.user.findFirst({
          where: { email: { equals: repEmail, mode: "insensitive" } },
          select: { id: true },
        });

    let repUserId = computed.repUserId;
    let needsSignIn = true;

    if (signedInRepUser) {
      // Case 1: Already signed in as a Rep — link this new Owner mandate directly without requiring a new password
      repUserId = signedInRepUser.id;
      const { error: updErr } = await admin.auth.admin.updateUserById(repUserId, {
        user_metadata: { fullName: repName },
        app_metadata: appMetadata,
      });
      if (updErr) {
        return NextResponse.json(
          { success: false, error: updErr.message || "Failed to link new owner to your account." },
          { status: 400 }
        );
      }
      needsSignIn = false;
    } else if (existingDbUser?.id) {
      // Case 2: Existing Rep account (not currently signed in) — verify existing password and link new Owner
      if (!password) {
        return NextResponse.json(
          {
            success: false,
            error:
              "This email already has a Representative account. Enter your existing password to link to this Property Owner.",
          },
          { status: 401 }
        );
      }
      const { data: verifiedSignIn, error: verifyErr } =
        await supabase.auth.signInWithPassword({
          email: repEmail,
          password,
        });
      if (verifyErr || !verifiedSignIn?.user) {
        return NextResponse.json(
          {
            success: false,
            error:
              "Invalid password for your existing Representative account. Please enter your current password to switch owners.",
          },
          { status: 401 }
        );
      }
      if (verifiedSignIn.user.app_metadata?.portal !== "client_rep") {
        await supabase.auth.signOut();
        return NextResponse.json(
          {
            success: false,
            error:
              "This email belongs to a non-Representative Vantaged account. Ask the Owner to invite you using a separate email.",
          },
          { status: 409 }
        );
      }
      repUserId = verifiedSignIn.user.id;
      await admin.auth.admin.updateUserById(repUserId, {
        user_metadata: { fullName: repName },
        app_metadata: appMetadata,
      });
      // Re-sign in so the JWT carries the updated active ownerId/repId
      await supabase.auth.signInWithPassword({
        email: repEmail,
        password,
      });
      needsSignIn = false;
    } else if (repUserId) {
      if (!password || password.length < 8) {
        return NextResponse.json(
          { success: false, error: "Please choose a password of at least 8 characters." },
          { status: 400 }
        );
      }
      const { error: updErr } = await admin.auth.admin.updateUserById(repUserId, {
        password,
        email_confirm: true,
        user_metadata: { fullName: repName },
        app_metadata: appMetadata,
      });
      if (updErr) {
        return NextResponse.json(
          { success: false, error: updErr.message || "Failed to activate rep account." },
          { status: 400 }
        );
      }
    } else {
      // Case 3: Brand-new Representative account
      if (!password || password.length < 8) {
        return NextResponse.json(
          { success: false, error: "Please choose a password of at least 8 characters." },
          { status: 400 }
        );
      }
      const { data: createdAuth, error: createErr } =
        await admin.auth.admin.createUser({
          email: repEmail,
          password,
          email_confirm: true,
          user_metadata: { fullName: repName },
          app_metadata: appMetadata,
        });
      if (createErr || !createdAuth?.user) {
        return NextResponse.json(
          {
            success: false,
            error:
              createErr?.message ||
              "Could not create representative login. This email may already belong to another Vantaged account.",
          },
          { status: 400 }
        );
      }
      repUserId = createdAuth.user.id;
    }

    // Upsert User row in Postgres
    let e164Phone = phone.replace(/[^\d+]/g, "");
    if (!e164Phone.startsWith("+") || e164Phone.length < 8) {
      e164Phone = `+002${repUserId.replace(/-/g, "").slice(0, 12)}`;
    }
    const phoneConflict = await prisma.user.findFirst({
      where: { phone: e164Phone, NOT: { id: repUserId } },
    });
    if (phoneConflict) {
      e164Phone = `+002${repUserId.replace(/-/g, "").slice(0, 12)}`;
    }

    await prisma.user.upsert({
      where: { id: repUserId },
      create: {
        id: repUserId,
        fullName: repName,
        email: repEmail,
        phone: e164Phone,
        lastLoginAt: new Date(),
      },
      update: {
        fullName: repName,
        email: repEmail,
        lastLoginAt: new Date(),
      },
    });

    const nowIso = new Date().toISOString();
    allReps[idx] = {
      ...computed,
      repUserId,
      name: repName,
      email: repEmail,
      phone: phone || computed.phone,
      title: title || computed.title,
      location: location || computed.location,
      licenseNumber: licenseNumber || computed.licenseNumber,
      status: "Active",
      isVerified: true,
      codeStatus: "CLAIMED",
      claimedAt: nowIso,
      updatedAt: nowIso,
    };
    await writePortalStore(CLIENT_REPS_STORE_KEY, allReps);

    // Sign in with isolated Rep cookie for newly created accounts
    if (needsSignIn) {
      await supabase.auth.signInWithPassword({
        email: repEmail,
        password,
      });
    }

    return NextResponse.json({
      success: true,
      data: {
        repId: computed.id,
        userId: repUserId,
        name: repName,
        email: repEmail,
        ownerName: computed.ownerName,
        assignedProjects: computed.assignedProjects,
        permissions: allReps[idx].permissions,
      },
    });
  } catch (err) {
    console.error("[api/client-reps/[code]] POST error:", err);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}
