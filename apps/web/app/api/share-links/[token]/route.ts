import { NextResponse } from "next/server";
import { readDbJson, writeDbJson } from "../../../../lib/localDb";
import {
  SHARE_LINKS_FILE,
  StoredShareLink,
  isLinkExpired,
  pruneActiveViewers,
  toPublicLinkMeta,
} from "../route";

export const dynamic = "force-dynamic";

export interface PublicShareStage {
  id: string;
  stageNumber: number;
  title: string;
  category: string;
  description: string;
  weightPercent: number;
  status: string;
  ballInCourt?: string;
  startDate?: string;
  targetEndDate?: string;
  checklist: Array<{
    id: string;
    label: string;
    isPassed: boolean;
    notes?: string;
  }>;
  proofMedia: Array<{
    id: string;
    type: "photo" | "video";
    title: string;
    url: string;
    gpsLocation: string;
    timestamp: string;
    uploadedBy?: string;
  }>;
  comments: Array<{
    id: string;
    authorName: string;
    authorRole: string;
    text: string;
    timestamp: string;
    isClient?: boolean;
  }>;
}

export interface PublicShareUpdateItem {
  id: string;
  kind: "proof" | "approval" | "review" | "comment" | "milestone";
  stageNumber: number;
  stageTitle: string;
  title: string;
  description: string;
  actor: string;
  timestamp: string;
  thumbnailUrl?: string;
}

export interface PublicShareProjectPayload {
  id: string;
  jobId: string;
  title: string;
  category: string;
  specs: string;
  address: string;
  status: string;
  verifiedProgress: number;
  approvedStagesCount: number;
  totalStagesCount: number;
  totalProofCount: number;
  lastUpdated: string;
  contractor: {
    name: string;
    rating: string;
    directorName: string;
  };
  stages: PublicShareStage[];
  recentUpdates: PublicShareUpdateItem[];
}

async function buildPublicProjectPayload(
  link: StoredShareLink
): Promise<PublicShareProjectPayload | null> {
  const projects = await readDbJson<any[]>("projects.json", []);
  const state = await readDbJson<Record<string, any>>("project-state.json", {});

  const proj = projects.find((p) => p?.id === link.projectId);
  const ownerStagesRaw = state[`vantaged_stages_${link.projectId}`];
  const compStagesRaw = state[`vantaged_cproj_stages_${link.projectId}`];

  let stages: PublicShareStage[] = [];

  if (Array.isArray(ownerStagesRaw) && ownerStagesRaw.length > 0) {
    stages = ownerStagesRaw.map((s: any, idx: number) => ({
      id: String(s.id || `stg-${idx + 1}`),
      stageNumber: Number(s.stageNumber || idx + 1),
      title: String(s.title || `Stage ${idx + 1}`).replace(/^Stage\s+\d+:\s*/i, ""),
      category: String(s.category || proj?.category || "Construction"),
      description: String(s.description || "Verified construction milestone."),
      weightPercent: Number(s.weightPercent || Math.round(100 / ownerStagesRaw.length)),
      status: String(s.status || "Scheduled"),
      ballInCourt: s.ballInCourt ? String(s.ballInCourt) : undefined,
      startDate: s.startDate ? String(s.startDate) : undefined,
      targetEndDate: s.targetEndDate ? String(s.targetEndDate) : undefined,
      checklist: Array.isArray(s.checklist)
        ? s.checklist.map((c: any, ci: number) => ({
            id: String(c.id || `chk-${idx}-${ci}`),
            label: String(c.label || ""),
            isPassed: Boolean(c.isPassed),
            notes: c.notes ? String(c.notes) : undefined,
          }))
        : [],
      proofMedia: Array.isArray(s.proofMedia)
        ? s.proofMedia.map((m: any, mi: number) => ({
            id: String(m.id || `pm-${idx}-${mi}`),
            type: m.type === "video" ? "video" : "photo",
            title: String(m.title || "Site Verification Proof"),
            url: String(
              m.url ||
                "https://images.unsplash.com/photo-1504307651254-35680f356dfd?w=800&q=80"
            ),
            gpsLocation: String(
              m.gpsLocation || m.gpsCoordinates || proj?.location || link.projectLocation
            ),
            timestamp: String(m.timestamp || "Recently"),
            uploadedBy: m.uploadedBy ? String(m.uploadedBy) : undefined,
          }))
        : [],
      comments: Array.isArray(s.comments)
        ? s.comments.map((cm: any, cmi: number) => ({
            id: String(cm.id || `cm-${idx}-${cmi}`),
            authorName: String(cm.authorName || "Site Team"),
            authorRole: String(cm.authorRole || "Project Participant"),
            text: String(cm.text || ""),
            timestamp: String(cm.timestamp || "Recently"),
            isClient: Boolean(cm.isClient),
          }))
        : [],
    }));
  } else if (Array.isArray(compStagesRaw) && compStagesRaw.length > 0) {
    stages = compStagesRaw.map((cs: any, idx: number) => ({
      id: String(cs.id || `stg-${idx + 1}`),
      stageNumber: Number(cs.order || idx + 1),
      title: String(cs.title || `Stage ${idx + 1}`).replace(/^Stage\s+\d+:\s*/i, ""),
      category: String(proj?.category || "Construction"),
      description: String(cs.summary || "Verified construction milestone."),
      weightPercent: Math.round(Number(cs.weightBps || 10000 / compStagesRaw.length) / 100),
      status: String(cs.status || "Scheduled"),
      targetEndDate: cs.dueDate ? String(cs.dueDate) : undefined,
      checklist: Array.isArray(cs.checklist)
        ? cs.checklist.map((c: any, ci: number) => ({
            id: String(c.id || `chk-${idx}-${ci}`),
            label: String(c.label || ""),
            isPassed: Boolean(c.isCompleted),
            notes: c.ownerNote ? String(c.ownerNote) : undefined,
          }))
        : [],
      proofMedia: Array.isArray(cs.proofItems)
        ? cs.proofItems.map((p: any, pi: number) => ({
            id: String(p.id || `pm-${idx}-${pi}`),
            type: p.type === "video" ? "video" : "photo",
            title: String(p.title || "Site Verification Proof"),
            url: String(
              p.thumbnailUrl ||
                "https://images.unsplash.com/photo-1504307651254-35680f356dfd?w=800&q=80"
            ),
            gpsLocation: String(p.gpsCoords || proj?.location || link.projectLocation),
            timestamp: String(p.uploadedAt || "Recently"),
            uploadedBy: p.uploadedBy ? String(p.uploadedBy) : undefined,
          }))
        : [],
      comments: Array.isArray(cs.comments)
        ? cs.comments.map((cm: any, cmi: number) => ({
            id: String(cm.id || `cm-${idx}-${cmi}`),
            authorName: String(cm.authorName || "Site Team"),
            authorRole: String(cm.authorRole || "Site Engineer"),
            text: String(cm.text || ""),
            timestamp: String(cm.timestamp || "Recently"),
            isClient: !cm.isCompany,
          }))
        : [],
    }));
  } else if (Array.isArray(proj?.proposedStages) && proj.proposedStages.length > 0) {
    const total = proj.proposedStages.length;
    stages = proj.proposedStages.map((ps: any, idx: number) => ({
      id: `stg-${ps.order || idx + 1}`,
      stageNumber: Number(ps.order || idx + 1),
      title: String(ps.title || `Stage ${idx + 1}`).replace(/^Stage\s+\d+:\s*/i, ""),
      category: String(proj.category || "Construction"),
      description: String(ps.evidence || "Milestone deliverables and site inspection."),
      weightPercent: Math.round(100 / total),
      status: idx === 0 ? "In Progress" : "Scheduled",
      checklist: [
        {
          id: `chk-${idx + 1}-1`,
          label: String(ps.evidence || `Complete Stage ${idx + 1}`),
          isPassed: false,
        },
      ],
      proofMedia: [],
      comments: [],
    }));
  }

  if (!proj && stages.length === 0) {
    return null;
  }

  const approvedStagesCount = stages.filter((s) => s.status === "Approved").length;
  const totalStagesCount = stages.length || Number(proj?.milestonesTotal || 0);
  const verifiedProgress =
    totalStagesCount > 0
      ? Math.round((approvedStagesCount / totalStagesCount) * 100)
      : Number(proj?.progressPercent || 0);
  const totalProofCount = stages.reduce((acc, s) => acc + s.proofMedia.length, 0);

  // Build real chronological updates from stage approvals, proof uploads, ready-for-review & comments
  const recentUpdates: PublicShareUpdateItem[] = [];
  for (const stg of stages) {
    if (stg.status === "Approved") {
      recentUpdates.push({
        id: `upd-app-${stg.id}`,
        kind: "approval",
        stageNumber: stg.stageNumber,
        stageTitle: stg.title,
        title: `Stage ${stg.stageNumber} Verified & Approved`,
        description: `${stg.title} passed site inspection and owner sign-off.`,
        actor: "Project Owner",
        timestamp: stg.targetEndDate || "Verified",
      });
    } else if (stg.status === "Ready for Review") {
      recentUpdates.push({
        id: `upd-rev-${stg.id}`,
        kind: "review",
        stageNumber: stg.stageNumber,
        stageTitle: stg.title,
        title: `Stage ${stg.stageNumber} Submitted for Inspection`,
        description: `${stg.proofMedia.length} proof item(s) uploaded for ${stg.title}. Awaiting final owner sign-off.`,
        actor: proj?.companyName || "Site Builder",
        timestamp: "Awaiting Review",
      });
    } else if (stg.status === "In Progress") {
      recentUpdates.push({
        id: `upd-prog-${stg.id}`,
        kind: "milestone",
        stageNumber: stg.stageNumber,
        stageTitle: stg.title,
        title: `Stage ${stg.stageNumber} Currently Underway`,
        description: stg.description,
        actor: proj?.companyName || "Site Builder",
        timestamp: stg.startDate || "Active",
      });
    }

    for (const pm of stg.proofMedia) {
      recentUpdates.push({
        id: `upd-proof-${pm.id}`,
        kind: "proof",
        stageNumber: stg.stageNumber,
        stageTitle: stg.title,
        title: `GPS Proof Uploaded: ${pm.title}`,
        description: `Verified at ${pm.gpsLocation} for Stage ${stg.stageNumber}: ${stg.title}.`,
        actor: pm.uploadedBy || proj?.companyName || "Site Engineer",
        timestamp: pm.timestamp,
        thumbnailUrl: pm.url,
      });
    }

    for (const cm of stg.comments) {
      recentUpdates.push({
        id: `upd-cm-${cm.id}`,
        kind: "comment",
        stageNumber: stg.stageNumber,
        stageTitle: stg.title,
        title: `Site Note on Stage ${stg.stageNumber}`,
        description: cm.text,
        actor: `${cm.authorName} (${cm.authorRole})`,
        timestamp: cm.timestamp,
      });
    }
  }

  // Most recent / highest stage first
  recentUpdates.sort((a, b) => b.stageNumber - a.stageNumber);

  const builderName =
    proj?.companyName ||
    (proj?.contractor?.name && proj.contractor.name !== proj.ownerName
      ? proj.contractor.name
      : "Verified Vantaged Builder");

  return {
    id: link.projectId,
    jobId: String(proj?.jobId || `JOB-${link.projectId.slice(-4).toUpperCase()}`),
    title: String(proj?.title || link.projectTitle),
    category: String(proj?.category || "Residential"),
    specs: String(proj?.specs || `${totalStagesCount}-Stage Escrow Protected Build`),
    address: String(proj?.location || link.projectLocation || "Nigeria"),
    status:
      verifiedProgress >= 100
        ? "Completed"
        : stages.some((s) => s.status === "Ready for Review")
        ? "Inspection Pending"
        : String(proj?.status || "In progress"),
    verifiedProgress,
    approvedStagesCount,
    totalStagesCount,
    totalProofCount,
    lastUpdated: proj?.updatedAt
      ? new Date(proj.updatedAt).toLocaleString("en-NG", {
          month: "short",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        })
      : String(proj?.lastUpdated || "Live synced"),
    contractor: {
      name: builderName,
      rating: "4.9 ★ CAC Verified",
      directorName: String(proj?.contractor?.assignedRep || "Project Director"),
    },
    stages,
    recentUpdates: recentUpdates.slice(0, 20),
  };
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204 });
}

export async function GET(
  request: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const { searchParams } = new URL(request.url);
  const shouldTrack = searchParams.get("track") === "1";
  const viewerId = searchParams.get("viewerId")?.trim() || "";

  const now = Date.now();
  const links = await readDbJson<StoredShareLink[]>(SHARE_LINKS_FILE, []);
  const idx = links.findIndex((l) => l.token === token);

  if (idx === -1) {
    return NextResponse.json(
      { success: false, status: "not_found", error: "Observer link not found." },
      { status: 404 }
    );
  }

  const link = links[idx];

  if (link.isRevoked) {
    return NextResponse.json(
      {
        success: false,
        status: "revoked",
        error: "This observer link has been revoked by the project owner.",
        link: toPublicLinkMeta(link, now),
      },
      { status: 410 }
    );
  }

  if (isLinkExpired(link, now)) {
    return NextResponse.json(
      {
        success: false,
        status: "expired",
        error: "This observer link has expired.",
        link: toPublicLinkMeta(link, now),
      },
      { status: 410 }
    );
  }

  // Track views & live active viewer heartbeat
  const prunedActive = pruneActiveViewers(link.activeViewers, now);
  const recentHits: Record<string, number> = {};
  if (link.recentViewHits) {
    for (const [k, ts] of Object.entries(link.recentViewHits)) {
      if (now - ts < 15_000) recentHits[k] = ts;
    }
  }

  let nextViewsCount = Number(link.viewsCount || 0);
  let dirty = false;

  if (shouldTrack) {
    const hitKey = viewerId || "anon";
    const lastHit = recentHits[hitKey] || 0;
    if (now - lastHit > 10_000) {
      nextViewsCount += 1;
      recentHits[hitKey] = now;
      dirty = true;
    }
  }

  if (viewerId) {
    prunedActive[viewerId] = now;
    dirty = true;
  }

  if (dirty) {
    links[idx] = {
      ...link,
      viewsCount: nextViewsCount,
      lastViewedAt: new Date(now).toISOString(),
      activeViewers: prunedActive,
      recentViewHits: recentHits,
    };
    await writeDbJson(SHARE_LINKS_FILE, links);
  }

  const updatedLink = links[idx];
  const projectPayload = await buildPublicProjectPayload(updatedLink);

  return NextResponse.json({
    success: true,
    status: "active",
    link: toPublicLinkMeta(updatedLink, now),
    project: projectPayload,
  });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const body = await request.json().catch(() => ({}));
    const viewerId = String(body?.viewerId || "").trim();
    const action = body?.action === "leave" ? "leave" : "heartbeat";

    const now = Date.now();
    const links = await readDbJson<StoredShareLink[]>(SHARE_LINKS_FILE, []);
    const idx = links.findIndex((l) => l.token === token);

    if (idx === -1) {
      return NextResponse.json({ success: false, status: "not_found" }, { status: 404 });
    }

    const link = links[idx];
    const prunedActive = pruneActiveViewers(link.activeViewers, now);

    if (viewerId) {
      if (action === "leave") {
        delete prunedActive[viewerId];
      } else if (!link.isRevoked && !isLinkExpired(link, now)) {
        prunedActive[viewerId] = now;
      }
      links[idx] = {
        ...link,
        activeViewers: prunedActive,
        ...(action === "heartbeat" ? { lastViewedAt: new Date(now).toISOString() } : {}),
      };
      await writeDbJson(SHARE_LINKS_FILE, links);
    }

    const meta = toPublicLinkMeta(links[idx], now);
    return NextResponse.json({
      success: meta.status === "active",
      status: meta.status,
      link: meta,
    });
  } catch (err) {
    console.error("[api/share-links/[token]] POST error:", err);
    return NextResponse.json({ success: false, error: "Internal server error" }, { status: 500 });
  }
}
