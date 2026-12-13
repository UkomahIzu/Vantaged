import { NextResponse } from "next/server";
import { prisma } from "@vantaged/db";

export const dynamic = "force-dynamic";

const BOOTSTRAP_KEYS = [
  "projects",
  "project-requests",
  "notifications",
  "conversations",
  "project-state",
] as const;

function matchesNotificationRecipient(
  n: any,
  params: {
    recipientType: "owner" | "company";
    recipientId?: string;
    recipientEmail?: string;
    recipientCompanyName?: string;
  }
): boolean {
  if (n.recipientType !== params.recipientType) return false;
  const hasStoredTarget = Boolean(
    n.recipientId || n.recipientEmail || n.recipientCompanyName
  );
  if (!hasStoredTarget) return true;

  if (params.recipientId && n.recipientId && n.recipientId === params.recipientId) {
    return true;
  }
  if (params.recipientEmail && n.recipientEmail) {
    const targetEmail = params.recipientEmail.trim().toLowerCase();
    const cleanPhone = targetEmail.replace(/\s+/g, "");
    const storedEmail = String(n.recipientEmail).trim().toLowerCase();
    if (
      storedEmail === targetEmail ||
      (cleanPhone && storedEmail.replace(/\s+/g, "") === cleanPhone)
    ) {
      return true;
    }
  }
  if (params.recipientCompanyName && n.recipientCompanyName) {
    if (
      String(n.recipientCompanyName).trim().toLowerCase() ===
      params.recipientCompanyName.trim().toLowerCase()
    ) {
      return true;
    }
  }
  return false;
}

/**
 * GET /api/portal/bootstrap
 * Batched single-query hydration endpoint for Owner & Company dashboards.
 * Replaces 5 separate HTTP + Postgres round-trips with 1 `findMany` query.
 */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const role = searchParams.get("role") === "contractor" ? "contractor" : "owner";
    const userId = searchParams.get("userId")?.trim() || "";
    const email = searchParams.get("email")?.trim().toLowerCase() || "";
    const companyName = searchParams.get("companyName")?.trim().toLowerCase() || "";

    const rows = await prisma.portalStore.findMany({
      where: { key: { in: [...BOOTSTRAP_KEYS] } },
    });

    const storeMap = new Map<string, any>();
    for (const row of rows) {
      storeMap.set(row.key, row.data);
    }

    const allProjects: any[] = Array.isArray(storeMap.get("projects"))
      ? storeMap.get("projects")
      : [];
    const allRequests: any[] = Array.isArray(storeMap.get("project-requests"))
      ? storeMap.get("project-requests")
      : [];
    const allNotifs: any[] = Array.isArray(storeMap.get("notifications"))
      ? storeMap.get("notifications")
      : [];
    const allConvs: any[] = Array.isArray(storeMap.get("conversations"))
      ? storeMap.get("conversations")
      : [];
    const projectState: Record<string, any> =
      storeMap.get("project-state") &&
      typeof storeMap.get("project-state") === "object"
        ? storeMap.get("project-state")
        : {};

    if (role === "owner") {
      const cleanPhone = email.replace(/\s+/g, "");
      const projects = userId
        ? allProjects.filter((p) => p.ownerId === userId)
        : allProjects;

      const requests = allRequests.filter((r) => {
        if (r.direction !== "company_to_owner") return false;
        if (userId && r.ownerId === userId) return true;
        const candidates = [r.ownerIdentifier, r.ownerEmail].filter(Boolean);
        for (const cand of candidates) {
          const rid = String(cand).trim().toLowerCase();
          if (email && (rid === email || (cleanPhone && rid.replace(/\s+/g, "") === cleanPhone))) {
            return true;
          }
        }
        return false;
      });

      const notifications = allNotifs.filter((n) =>
        matchesNotificationRecipient(n, {
          recipientType: "owner",
          recipientId: userId,
          recipientEmail: email,
        })
      );

      const conversations = userId
        ? allConvs.filter((t) => !t.ownerId || t.ownerId === userId)
        : allConvs;

      return NextResponse.json({
        success: true,
        data: {
          projects,
          requests,
          notifications,
          conversations,
          projectState,
        },
      });
    }

    // Contractor / Company bootstrap
    const projects = allProjects.filter((p) => {
      if (userId && p.companyId === userId) return true;
      if (companyName && p.companyName) {
        return String(p.companyName).trim().toLowerCase() === companyName;
      }
      return false;
    });

    const requests = allRequests.filter((r) => {
      if (r.direction !== "owner_to_company") return false;
      if (userId && r.companyId === userId) return true;
      if (companyName && r.companyName) {
        return String(r.companyName).trim().toLowerCase() === companyName;
      }
      return false;
    });

    const notifications = allNotifs.filter((n) =>
      matchesNotificationRecipient(n, {
        recipientType: "company",
        recipientId: userId,
        recipientEmail: email,
        recipientCompanyName: companyName,
      })
    );

    const conversations = userId
      ? allConvs.filter((t) => !t.companyId || t.companyId === userId)
      : allConvs;

    return NextResponse.json({
      success: true,
      data: {
        projects,
        requests,
        notifications,
        conversations,
        projectState,
      },
    });
  } catch (err) {
    console.error("[api/portal/bootstrap] GET error:", err);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}
