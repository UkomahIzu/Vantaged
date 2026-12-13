import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { readPortalStore, writePortalStore } from "@vantaged/db";
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
} from "../../../lib/supabase/server";
import {
  buildRepInvitePlainText,
  sendRepInviteEmailViaResend,
} from "../../../lib/vantagedEmail";

export const dynamic = "force-dynamic";

export const CLIENT_REPS_STORE_KEY = "client-reps";

export interface StoredRepPermissions {
  viewProgress: boolean;
  approveStages: boolean;
  managePayments: boolean;
  changeRequests: boolean;
  messageContractor: boolean;
  manageShareLinks: boolean;
  invitePeople: boolean;
  maxEscrowLimit?: number;
  maxChangeLimit?: number;
}

export interface StoredClientRep {
  id: string;
  ownerId: string;
  ownerName: string;
  ownerEmail: string;
  repUserId?: string;
  name: string;
  title: string;
  discipline:
    | "Structural & Civil"
    | "Architecture"
    | "Quantity Surveying"
    | "MEP Engineering"
    | "Marine & Geotech"
    | "Owner Proxy";
  location: string;
  state: string;
  stagesVerifiedCount: number;
  licenseNumber: string;
  isVerified: boolean;
  isFavorite?: boolean;
  isFeatured?: boolean;
  avatar: string;
  email: string;
  phone: string;
  status: "Active" | "Pending Invitation" | "Revoked";
  mandateSummary: string;
  assignedProjects: Array<{
    id: string;
    title: string;
    roleOnProject: string;
    progressPercent: number;
    status: string;
  }>;
  permissions: StoredRepPermissions;
  recentAudits: Array<{
    id: string;
    action: string;
    projectTitle: string;
    module: "Stage Sign-Off" | "BOQ & Escrow" | "Variation Review" | "Site Inspection";
    status: "Verified & Cleared" | "Punch List Flagged" | "Disbursed" | "Pending Review";
    timestamp: string;
  }>;
  linkCode: string;
  inviteUrl: string;
  codeStatus: "PENDING" | "CLAIMED" | "REVOKED" | "EXPIRED";
  codeExpiresAt: string;
  claimedAt?: string;
  createdAt: string;
  updatedAt: string;
}

const CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"; // excludes 0, O, 1, I

export function generateRepLinkCode(): string {
  const bytes = crypto.randomBytes(8);
  let part1 = "";
  let part2 = "";
  for (let i = 0; i < 4; i++) {
    part1 += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    part2 += CODE_ALPHABET[bytes[i + 4] % CODE_ALPHABET.length];
  }
  return `VTG-REP-${part1}-${part2}`;
}

export function withComputedCodeStatus(rep: StoredClientRep): StoredClientRep {
  if (
    rep.codeStatus === "PENDING" &&
    rep.codeExpiresAt &&
    Date.now() > new Date(rep.codeExpiresAt).getTime()
  ) {
    return { ...rep, codeStatus: "EXPIRED" };
  }
  return rep;
}

async function resolveOwnerUser(request: Request) {
  const authHeader = request.headers.get("authorization") || "";
  if (authHeader.toLowerCase().startsWith("bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) {
      const admin = createSupabaseAdminClient();
      const { data, error } = await admin.auth.getUser(token);
      if (!error && data.user && data.user.app_metadata?.portal === "owner") {
        return data.user;
      }
    }
  }
  const supabase = await createSupabaseServerClient("owner");
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user || data.user.app_metadata?.portal !== "owner") {
    return null;
  }
  return data.user;
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204 });
}

export async function GET(request: Request) {
  try {
    const owner = await resolveOwnerUser(request);
    if (!owner) {
      return NextResponse.json(
        { success: false, error: "Owner authentication required." },
        { status: 401 }
      );
    }

    const allReps = await readPortalStore<StoredClientRep[]>(
      CLIENT_REPS_STORE_KEY,
      []
    );
    const mine = allReps
      .filter((r) => r.ownerId === owner.id)
      .map(withComputedCodeStatus);

    return NextResponse.json({ success: true, data: mine });
  } catch (err) {
    console.error("[api/client-reps] GET error:", err);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const owner = await resolveOwnerUser(request);
    if (!owner) {
      return NextResponse.json(
        { success: false, error: "Owner authentication required." },
        { status: 401 }
      );
    }

    const body = await request.json();
    const name = String(body?.name || "").trim();
    const email = String(body?.email || "").trim().toLowerCase();
    if (!name || !email) {
      return NextResponse.json(
        { success: false, error: "Representative name and email are required." },
        { status: 400 }
      );
    }

    const allReps = await readPortalStore<StoredClientRep[]>(
      CLIENT_REPS_STORE_KEY,
      []
    );

    // Ensure globally unique linkCode
    const existingCodes = new Set(allReps.map((r) => r.linkCode));
    let linkCode = generateRepLinkCode();
    while (existingCodes.has(linkCode)) {
      linkCode = generateRepLinkCode();
    }

    const now = new Date();
    const expiresDays = Number(body?.expiresInDays) > 0 ? Number(body.expiresInDays) : 7;
    const codeExpiresAt = new Date(
      now.getTime() + expiresDays * 24 * 60 * 60 * 1000
    ).toISOString();

    const assignedProjects = Array.isArray(body?.assignedProjects)
      ? body.assignedProjects
      : body?.projectTitle
      ? [
          {
            id: String(body.projectId || `proj-${Date.now()}`),
            title: String(body.projectTitle).trim(),
            roleOnProject: String(
              body.title || "Independent Client Representative"
            ).trim(),
            progressPercent: Number(body.progressPercent || 0),
            status: String(body.projectStatus || "Active Construction"),
          },
        ]
      : [];

    const ownerName =
      (owner.user_metadata?.fullName as string) ||
      owner.email?.split("@")[0] ||
      "Property Owner";

    const created: StoredClientRep = {
      id: `rep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ownerId: owner.id,
      ownerName,
      ownerEmail: owner.email || "",
      name,
      title: String(body?.title || "Independent Client Representative").trim(),
      discipline: body?.discipline || "Owner Proxy",
      location: String(body?.location || "Lagos, Nigeria").trim(),
      state: String(body?.state || "Lagos").trim(),
      stagesVerifiedCount: 0,
      licenseNumber: String(
        body?.licenseNumber || "Pending Rep Activation"
      ).trim(),
      isVerified: false,
      isFavorite: false,
      isFeatured: false,
      avatar:
        body?.avatar ||
        "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=160&h=160&fit=crop&crop=face",
      email,
      phone: String(body?.phone || "").trim(),
      status: "Pending Invitation",
      mandateSummary:
        String(body?.mandateSummary || "").trim() ||
        `Authorized client representative appointed by ${ownerName} to oversee assigned build milestones.`,
      assignedProjects,
      // All 7 permissions strictly default to OFF (false) until Owner explicitly enables them
      permissions: {
        viewProgress: false,
        approveStages: false,
        managePayments: false,
        changeRequests: false,
        messageContractor: false,
        manageShareLinks: false,
        invitePeople: false,
        maxEscrowLimit: 0,
        maxChangeLimit: 0,
      },
      recentAudits: [],
      linkCode,
      inviteUrl: `/rep/join?code=${encodeURIComponent(linkCode)}`,
      codeStatus: "PENDING",
      codeExpiresAt,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };

    await writePortalStore(CLIENT_REPS_STORE_KEY, [created, ...allReps]);

    const origin =
      request.headers.get("origin") ||
      process.env.NEXT_PUBLIC_APP_URL ||
      "http://localhost:3000";
    const activationUrl = `${origin.replace(/\/+$/, "")}${created.inviteUrl}`;
    const emailParams = {
      repName: created.name,
      repEmail: created.email,
      ownerName: created.ownerName,
      ownerEmail: created.ownerEmail,
      discipline: created.discipline,
      title: created.title,
      projectTitle:
        created.assignedProjects[0]?.title || "Your Vantaged Build",
      linkCode: created.linkCode,
      activationUrl,
      expiresAtIso: created.codeExpiresAt,
    };

    const emailDelivery = await sendRepInviteEmailViaResend(emailParams);
    const emailDraft = buildRepInvitePlainText(emailParams);

    return NextResponse.json({
      success: true,
      data: created,
      emailDelivery,
      emailDraft,
    });
  } catch (err) {
    console.error("[api/client-reps] POST error:", err);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const owner = await resolveOwnerUser(request);
    if (!owner) {
      return NextResponse.json(
        { success: false, error: "Owner authentication required." },
        { status: 401 }
      );
    }

    const body = await request.json();
    const id = String(body?.id || "").trim();
    if (!id) {
      return NextResponse.json(
        { success: false, error: "Representative id is required." },
        { status: 400 }
      );
    }

    const allReps = await readPortalStore<StoredClientRep[]>(
      CLIENT_REPS_STORE_KEY,
      []
    );
    const idx = allReps.findIndex(
      (r) => r.id === id && r.ownerId === owner.id
    );
    if (idx === -1) {
      return NextResponse.json(
        { success: false, error: "Representative not found." },
        { status: 404 }
      );
    }

    const current = allReps[idx];
    const now = new Date();
    let updated: StoredClientRep = {
      ...current,
      updatedAt: now.toISOString(),
    };

    if (body.action === "regenerate_code") {
      const existingCodes = new Set(allReps.map((r) => r.linkCode));
      let nextCode = generateRepLinkCode();
      while (existingCodes.has(nextCode)) {
        nextCode = generateRepLinkCode();
      }
      updated = {
        ...updated,
        linkCode: nextCode,
        inviteUrl: `/rep/join?code=${encodeURIComponent(nextCode)}`,
        codeStatus: "PENDING",
        codeExpiresAt: new Date(
          now.getTime() + 7 * 24 * 60 * 60 * 1000
        ).toISOString(),
        status: current.repUserId ? "Active" : "Pending Invitation",
      };
    } else if (body.action === "revoke") {
      updated = {
        ...updated,
        codeStatus: "REVOKED",
        status: "Revoked",
      };
    } else {
      if (body.permissions && typeof body.permissions === "object") {
        updated.permissions = {
          ...current.permissions,
          ...body.permissions,
        };
      }
      if (typeof body.isFavorite === "boolean") {
        updated.isFavorite = body.isFavorite;
      }
      if (Array.isArray(body.assignedProjects)) {
        updated.assignedProjects = body.assignedProjects;
      }
    }

    allReps[idx] = updated;
    await writePortalStore(CLIENT_REPS_STORE_KEY, allReps);

    return NextResponse.json({
      success: true,
      data: withComputedCodeStatus(updated),
    });
  } catch (err) {
    console.error("[api/client-reps] PATCH error:", err);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const owner = await resolveOwnerUser(request);
    if (!owner) {
      return NextResponse.json(
        { success: false, error: "Owner authentication required." },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id")?.trim();
    if (!id) {
      return NextResponse.json(
        { success: false, error: "Representative id is required." },
        { status: 400 }
      );
    }

    const allReps = await readPortalStore<StoredClientRep[]>(
      CLIENT_REPS_STORE_KEY,
      []
    );
    const next = allReps.filter(
      (r) => !(r.id === id && r.ownerId === owner.id)
    );
    await writePortalStore(CLIENT_REPS_STORE_KEY, next);
    return NextResponse.json({ success: true, id });
  } catch (err) {
    console.error("[api/client-reps] DELETE error:", err);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}
