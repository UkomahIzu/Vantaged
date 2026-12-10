import { NextResponse } from "next/server";
import { readDbJson, writeDbJson } from "../../../lib/localDb";

export const dynamic = "force-dynamic";

export const SHARE_LINKS_FILE = "share-links.json";
export const ACTIVE_VIEWER_TTL_MS = 40_000;

export interface StoredShareLink {
  id: string;
  token: string;
  url: string;
  ownerId?: string;
  projectId: string;
  projectTitle: string;
  projectLocation: string;
  expiresInMinutes: number | null; // null = never expires
  expiresAt: string | null; // ISO timestamp or null
  expiryLabel: string;
  recipientEmail?: string;
  viewsCount: number;
  lastViewedAt?: string;
  /** Map of viewerId -> last heartbeat epoch ms */
  activeViewers?: Record<string, number>;
  /** Map of viewerId -> last counted view epoch ms (prevents double-count on strict mode mount) */
  recentViewHits?: Record<string, number>;
  isRevoked: boolean;
  revokedAt?: string;
  isDemo?: boolean;
  createdAt: string;
}

export function pruneActiveViewers(
  map?: Record<string, number>,
  now = Date.now()
): Record<string, number> {
  const next: Record<string, number> = {};
  if (!map || typeof map !== "object") return next;
  for (const [k, ts] of Object.entries(map)) {
    if (typeof ts === "number" && now - ts <= ACTIVE_VIEWER_TTL_MS) {
      next[k] = ts;
    }
  }
  return next;
}

export function isLinkExpired(link: StoredShareLink, now = Date.now()): boolean {
  if (!link.expiresAt) return false;
  const expMs = new Date(link.expiresAt).getTime();
  if (Number.isNaN(expMs)) return false;
  return now >= expMs;
}

export function toPublicLinkMeta(link: StoredShareLink, now = Date.now()) {
  const active = pruneActiveViewers(link.activeViewers, now);
  const expired = isLinkExpired(link, now);
  return {
    id: link.id,
    token: link.token,
    url: link.url,
    ownerId: link.ownerId,
    projectId: link.projectId,
    projectTitle: link.projectTitle,
    projectLocation: link.projectLocation,
    expiresInMinutes: link.expiresInMinutes,
    expiresAt: link.expiresAt,
    expiryLabel: link.expiryLabel,
    recipientEmail: link.recipientEmail,
    viewsCount: Number(link.viewsCount || 0),
    activeViewersCount: Object.keys(active).length,
    lastViewedAt: link.lastViewedAt || null,
    isRevoked: Boolean(link.isRevoked),
    isExpired: expired,
    status: link.isRevoked ? "revoked" : expired ? "expired" : "active",
    isDemo: Boolean(link.isDemo),
    createdAt: link.createdAt,
  };
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204 });
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const ownerId = searchParams.get("ownerId")?.trim();
  const projectId = searchParams.get("projectId")?.trim();
  const includeDemo = searchParams.get("includeDemo") === "true";

  const now = Date.now();
  let links = await readDbJson<StoredShareLink[]>(SHARE_LINKS_FILE, []);

  if (ownerId) {
    links = links.filter((l) => l.ownerId === ownerId);
  }
  if (projectId) {
    links = links.filter((l) => l.projectId === projectId);
  }
  if (!includeDemo) {
    links = links.filter((l) => !l.isDemo);
  }

  return NextResponse.json({
    success: true,
    data: links.map((l) => toPublicLinkMeta(l, now)),
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      ownerId,
      projectId,
      projectTitle,
      projectLocation = "Nigeria",
      expiresInMinutes,
      expiresInDays,
      recipientEmail,
      isDemo = false,
    } = body || {};

    if (!projectId || !projectTitle) {
      return NextResponse.json(
        { success: false, error: "projectId and projectTitle are required." },
        { status: 400 }
      );
    }

    const now = new Date();
    let totalMinutes: number | null = null;
    if (typeof expiresInMinutes === "number" && expiresInMinutes > 0) {
      totalMinutes = expiresInMinutes;
    } else if (typeof expiresInDays === "number" && expiresInDays > 0) {
      totalMinutes = Math.round(expiresInDays * 24 * 60);
    }

    const expiresAt =
      totalMinutes !== null
        ? new Date(now.getTime() + totalMinutes * 60 * 1000).toISOString()
        : null;

    const expiryLabel = (() => {
      if (!expiresAt || totalMinutes === null) return "Never expires";
      if (totalMinutes < 60) return `Expires in ${totalMinutes} min`;
      if (totalMinutes < 24 * 60) {
        const hrs = Math.round(totalMinutes / 60);
        return `Expires in ${hrs} hour${hrs === 1 ? "" : "s"}`;
      }
      return new Date(expiresAt).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
    })();

    const slug = String(projectId)
      .replace(/^proj-/, "")
      .replace(/[^a-zA-Z0-9]/g, "")
      .slice(0, 12)
      .toLowerCase();
    const rand = Math.random().toString(36).slice(2, 8);
    const token = `vnt-${slug || "site"}-${rand}`;

    const created: StoredShareLink = {
      id: `sh-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      token,
      url: `/s/${token}`,
      ownerId: ownerId ? String(ownerId) : undefined,
      projectId: String(projectId),
      projectTitle: String(projectTitle).trim(),
      projectLocation: String(projectLocation || "Nigeria").trim(),
      expiresInMinutes: totalMinutes,
      expiresAt,
      expiryLabel,
      recipientEmail: recipientEmail ? String(recipientEmail).trim() : undefined,
      viewsCount: 0,
      activeViewers: {},
      recentViewHits: {},
      isRevoked: false,
      isDemo: Boolean(isDemo),
      createdAt: now.toISOString(),
    };

    const existing = await readDbJson<StoredShareLink[]>(SHARE_LINKS_FILE, []);
    await writeDbJson(SHARE_LINKS_FILE, [created, ...existing]);

    return NextResponse.json({
      success: true,
      data: toPublicLinkMeta(created, now.getTime()),
    });
  } catch (err) {
    console.error("[api/share-links] POST error:", err);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const { id, token, isRevoked, expiresInMinutes, recipientEmail } = body || {};
    if (!id && !token) {
      return NextResponse.json(
        { success: false, error: "Link id or token is required." },
        { status: 400 }
      );
    }

    const links = await readDbJson<StoredShareLink[]>(SHARE_LINKS_FILE, []);
    const idx = links.findIndex(
      (l) => (id && l.id === id) || (token && l.token === token)
    );
    if (idx === -1) {
      return NextResponse.json(
        { success: false, error: "Share link not found." },
        { status: 404 }
      );
    }

    const current = links[idx];
    const now = new Date();
    let nextExpiresAt = current.expiresAt;
    let nextExpiresInMinutes = current.expiresInMinutes;
    let nextExpiryLabel = current.expiryLabel;

    if (expiresInMinutes === null) {
      nextExpiresAt = null;
      nextExpiresInMinutes = null;
      nextExpiryLabel = "Never expires";
    } else if (typeof expiresInMinutes === "number" && expiresInMinutes > 0) {
      nextExpiresInMinutes = expiresInMinutes;
      nextExpiresAt = new Date(now.getTime() + expiresInMinutes * 60 * 1000).toISOString();
      nextExpiryLabel =
        expiresInMinutes < 60
          ? `Expires in ${expiresInMinutes} min`
          : expiresInMinutes < 1440
          ? `Expires in ${Math.round(expiresInMinutes / 60)}h`
          : new Date(nextExpiresAt).toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
              year: "numeric",
            });
    }

    const updated: StoredShareLink = {
      ...current,
      ...(typeof isRevoked === "boolean"
        ? {
            isRevoked,
            revokedAt: isRevoked ? now.toISOString() : undefined,
          }
        : {}),
      expiresInMinutes: nextExpiresInMinutes,
      expiresAt: nextExpiresAt,
      expiryLabel: nextExpiryLabel,
      ...(recipientEmail !== undefined
        ? { recipientEmail: String(recipientEmail).trim() || undefined }
        : {}),
    };

    links[idx] = updated;
    await writeDbJson(SHARE_LINKS_FILE, links);

    return NextResponse.json({
      success: true,
      data: toPublicLinkMeta(updated, now.getTime()),
    });
  } catch (err) {
    console.error("[api/share-links] PATCH error:", err);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    const token = searchParams.get("token");
    if (!id && !token) {
      return NextResponse.json(
        { success: false, error: "id or token is required." },
        { status: 400 }
      );
    }

    const links = await readDbJson<StoredShareLink[]>(SHARE_LINKS_FILE, []);
    const next = links.filter((l) => !(id && l.id === id) && !(token && l.token === token));
    await writeDbJson(SHARE_LINKS_FILE, next);
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[api/share-links] DELETE error:", err);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}
