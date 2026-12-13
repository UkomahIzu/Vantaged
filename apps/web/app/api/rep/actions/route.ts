import { NextResponse } from "next/server";
import { prisma, readPortalStore, writePortalStore } from "@vantaged/db";
import { createSupabaseServerClient } from "../../../../lib/supabase/server";
import {
  debitProjectEscrowForStage,
  refundRemainingProjectEscrowToMain,
} from "../../../../lib/ownerWallet";
import {
  buildStagePayoutTranchePatch,
  recordAndDispatchStagePayout,
} from "../../../../lib/stagePayoutSync";
import {
  CLIENT_REPS_STORE_KEY,
  type StoredClientRep,
} from "../../client-reps/route";

export const dynamic = "force-dynamic";

function isTransientAuthError(error: any): boolean {
  if (!error) return false;
  const name = String(error.name || "");
  const message = String(error.message || "").toLowerCase();
  const status = typeof error.status === "number" ? error.status : undefined;
  return (
    name === "AuthRetryableFetchError" ||
    status === 0 ||
    (status !== undefined && status >= 500) ||
    message.includes("fetch failed") ||
    message.includes("network") ||
    message.includes("timeout")
  );
}

type ResolveRepResult =
  | { status: "ok"; rep: StoredClientRep; idx: number; allReps: StoredClientRep[] }
  | { status: "unauthenticated" }
  | { status: "revoked" }
  | { status: "transient" };

async function resolveActiveRep(requestedRepId?: string | null): Promise<ResolveRepResult> {
  const supabase = await createSupabaseServerClient("rep");
  const { data, error } = await supabase.auth.getUser();
  if (error && isTransientAuthError(error)) {
    return { status: "transient" };
  }
  if (error || !data.user || data.user.app_metadata?.portal !== "client_rep") {
    return { status: "unauthenticated" };
  }

  let allReps: StoredClientRep[];
  try {
    const row = await prisma.portalStore.findUnique({
      where: { key: CLIENT_REPS_STORE_KEY },
    });
    allReps = Array.isArray(row?.data)
      ? (row.data as unknown as StoredClientRep[])
      : [];
  } catch (dbErr) {
    console.error("[api/rep/actions] Transient DB error:", dbErr);
    return { status: "transient" };
  }

  const preferredRepId =
    requestedRepId ||
    (typeof data.user.app_metadata?.repId === "string"
      ? data.user.app_metadata.repId
      : null);

  const normalizedEmail = (data.user.email || "").trim().toLowerCase();
  const isOwnedByUser = (r: StoredClientRep) =>
    r.repUserId === data.user!.id ||
    (!r.repUserId &&
      Boolean(normalizedEmail) &&
      Boolean(r.email) &&
      r.email.trim().toLowerCase() === normalizedEmail);

  let idx = -1;
  if (preferredRepId) {
    idx = allReps.findIndex(
      (r) =>
        r.id === preferredRepId &&
        isOwnedByUser(r) &&
        r.status !== "Revoked" &&
        r.codeStatus !== "REVOKED"
    );
  }
  if (idx === -1) {
    idx = allReps.findIndex(
      (r) =>
        isOwnedByUser(r) &&
        r.status !== "Revoked" &&
        r.codeStatus !== "REVOKED"
    );
  }
  if (idx === -1) return { status: "revoked" };
  const rep = allReps[idx];
  return { status: "ok", rep, idx, allReps };
}

async function appendRepAudit(
  allReps: StoredClientRep[],
  idx: number,
  audit: {
    action: string;
    projectTitle: string;
    module: "Stage Sign-Off" | "BOQ & Escrow" | "Variation Review" | "Site Inspection";
    status: "Verified & Cleared" | "Punch List Flagged" | "Disbursed" | "Pending Review";
  }
) {
  const rep = allReps[idx];
  const entry = {
    id: `aud-${Date.now()}`,
    ...audit,
    timestamp: new Date().toLocaleString("en-NG", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }),
  };
  allReps[idx] = {
    ...rep,
    stagesVerifiedCount:
      audit.module === "Stage Sign-Off" && audit.status === "Verified & Cleared"
        ? (rep.stagesVerifiedCount || 0) + 1
        : rep.stagesVerifiedCount || 0,
    recentAudits: [entry, ...(rep.recentAudits || [])].slice(0, 50),
    updatedAt: new Date().toISOString(),
  };
  await writePortalStore(CLIENT_REPS_STORE_KEY, allReps);
}

/**
 * POST /api/rep/actions — Strictly enforces the Owner's 7 live permission toggles
 * on the server before executing any Representative action.
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const requestedRepId = body?.repId ? String(body.repId).trim() : null;
    const resolved = await resolveActiveRep(requestedRepId);
    if (resolved.status === "transient") {
      return NextResponse.json(
        {
          success: false,
          transient: true,
          error: "Temporary connection delay. Please try your action again.",
        },
        { status: 503 }
      );
    }
    if (resolved.status === "revoked") {
      return NextResponse.json(
        {
          success: false,
          error: "Your Representative access has been revoked by the Property Owner.",
        },
        { status: 403 }
      );
    }
    if (resolved.status !== "ok") {
      return NextResponse.json(
        { success: false, error: "Representative authentication required." },
        { status: 401 }
      );
    }

    const { rep, idx, allReps } = resolved;
    const perms = rep.permissions;
    const action = String(body?.action || "");

    // 1. Stage Sign-Off (Approve or Request Revision)
    if (action === "approve_stage" || action === "reject_stage") {
      if (!perms.approveStages) {
        return NextResponse.json(
          {
            success: false,
            error: "Permission denied: Stage Sign-Off is turned OFF by the Owner.",
          },
          { status: 403 }
        );
      }

      const { projectId, projectTitle, stageId, note } = body;
      if (!projectId || !stageId) {
        return NextResponse.json(
          { success: false, error: "projectId and stageId are required." },
          { status: 400 }
        );
      }

      const state = await readPortalStore<Record<string, any>>("project-state", {});
      const key = `vantaged_stages_${projectId}`;
      const stages = Array.isArray(state[key]) ? state[key] : [];
      const targetStage = stages.find((s: any) => String(s.id) === String(stageId));

      if (!targetStage) {
        return NextResponse.json(
          { success: false, error: "Stage not found for this project." },
          { status: 404 }
        );
      }

      // STRICT RULE: Only stages marked "Ready for Review" by the builder can be approved or flagged
      const currentStatusNorm = String(targetStage.status || "").trim().toLowerCase();
      if (currentStatusNorm !== "ready for review") {
        return NextResponse.json(
          {
            success: false,
            error:
              "Only stages marked 'Ready for Review' by the builder can be approved or flagged for revision.",
          },
          { status: 409 }
        );
      }

      const nextOwnerStatus = action === "approve_stage" ? "Approved" : "Changes Requested";
      const nextCompanyStatus = action === "approve_stage" ? "Approved" : "Fix Requested";

      let stageTitle = targetStage.title || "Stage";
      let nextStageUnlockedId: string | null = null;
      const targetIdx = stages.findIndex((s: any) => String(s.id) === String(stageId));
      const trimmedNote = note ? String(note).trim() : "";

      // STRICT WALLET ENFORCEMENT: Ensure Owner has funded this project's escrow account before releasing stage payment
      if (action === "approve_stage") {
        const cKeyCheck = `vantaged_cproj_stages_${projectId}`;
        const compStagesArr = Array.isArray(state[cKeyCheck]) ? state[cKeyCheck] : [];
        const compMatch = compStagesArr.find((cs: any) => String(cs.id) === String(stageId));
        const requiredStageAmount = Math.round(
          Number(targetStage.trancheAmount) || Number(compMatch?.trancheAmount) || 0
        );
        if (requiredStageAmount > 0 && rep.ownerId) {
          const debitRes = await debitProjectEscrowForStage({
            ownerId: rep.ownerId,
            projectId: String(projectId),
            projectTitle: projectTitle || "Building Project",
            stageId: String(stageId),
            stageTitle,
            amountNaira: requiredStageAmount,
            reference: `VTG-REP-STG-${Date.now()}`,
          });
          if (!debitRes.ok) {
            return NextResponse.json(
              {
                success: false,
                code: "INSUFFICIENT_PROJECT_FUNDS",
                availableBalanceNaira: debitRes.availableBalanceNaira,
                requiredAmountNaira: debitRes.requiredAmountNaira,
                error: `Cannot approve stage yet: ${rep.ownerName}'s project escrow account has ₦${debitRes.availableBalanceNaira.toLocaleString(
                  "en-NG"
                )} available, but this stage requires ₦${debitRes.requiredAmountNaira.toLocaleString(
                  "en-NG"
                )}. Ask the Owner to transfer funds into this project's account first.`,
              },
              { status: 402 }
            );
          }
        }
      }

      const updatedStages = stages.map((s: any, idx: number) => {
        if (String(s.id) === String(stageId)) {
          stageTitle = s.title || stageTitle;
          const nextComments = trimmedNote
            ? [
                ...(Array.isArray(s.comments) ? s.comments : []),
                {
                  id: `cm-${Date.now()}`,
                  authorName: rep.name,
                  authorRole: `Client Rep (${rep.discipline})`,
                  text: trimmedNote,
                  timestamp: "Just now",
                  isClient: true,
                },
              ]
            : s.comments || [];
          return {
            ...s,
            status: nextOwnerStatus,
            ballInCourt:
              action === "approve_stage"
                ? "Completed"
                : "Contractor (Fixing Issues)",
            ...(action === "approve_stage"
              ? { completedDate: "Today", verifiedBy: `${rep.name} (Client Rep)` }
              : {}),
            comments: nextComments,
          };
        }
        // When approving a stage, advance the immediate next Scheduled stage to In Progress
        if (
          action === "approve_stage" &&
          idx === targetIdx + 1 &&
          String(s.status || "").trim().toLowerCase() === "scheduled"
        ) {
          nextStageUnlockedId = String(s.id);
          return { ...s, status: "In Progress", ballInCourt: "Contractor" };
        }
        return s;
      });

      // Atomic Postgres JSONB merge for BOTH Owner and Company stages + released payout tranches
      const stagePatch: Record<string, any> = { [key]: updatedStages };
      const cKey = `vantaged_cproj_stages_${projectId}`;
      let repApprovedAmountNaira = 0;
      if (Array.isArray(state[cKey])) {
        const cTargetIdx = state[cKey].findIndex((cs: any) => String(cs.id) === String(stageId));
        if (cTargetIdx >= 0) {
          repApprovedAmountNaira = Math.round(
            Number(targetStage.trancheAmount) || Number(state[cKey][cTargetIdx]?.trancheAmount) || 0
          );
        }
        stagePatch[cKey] = state[cKey].map((cs: any, cIdx: number) => {
          if (String(cs.id) === String(stageId)) {
            const nextCompanyComments = trimmedNote
              ? [
                  ...(Array.isArray(cs.comments) ? cs.comments : []),
                  {
                    id: `cm-rep-${Date.now()}`,
                    authorName: rep.name,
                    authorRole: `Client Rep (${rep.discipline})`,
                    text: trimmedNote,
                    timestamp: "Just now",
                    isCompany: false,
                  },
                ]
              : cs.comments || [];
            return {
              ...cs,
              status: nextCompanyStatus,
              comments: nextCompanyComments,
            };
          }
          if (
            action === "approve_stage" &&
            ((nextStageUnlockedId && String(cs.id) === nextStageUnlockedId) ||
              (cTargetIdx >= 0 &&
                cIdx === cTargetIdx + 1 &&
                String(cs.status || "").trim().toLowerCase() === "scheduled"))
          ) {
            return { ...cs, status: "In Progress" };
          }
          return cs;
        });
      } else {
        repApprovedAmountNaira = Math.round(Number(targetStage.trancheAmount) || 0);
      }

      let repPayoutMeta: ReturnType<typeof buildStagePayoutTranchePatch> | null = null;
      let repMatchedProj: any = null;
      if (action === "approve_stage" && repApprovedAmountNaira > 0) {
        const allProjsForPayout = await readPortalStore<any[]>("projects", []);
        repMatchedProj = allProjsForPayout.find((p) => String(p.id) === String(projectId));
        repPayoutMeta = buildStagePayoutTranchePatch({
          projectId: String(projectId),
          projectTitle: projectTitle || repMatchedProj?.title || "Building Project",
          stageId: String(stageId),
          stageNumber: Number(targetStage.stageNumber || targetStage.order) || undefined,
          stageTitle,
          grossAmountNaira: repApprovedAmountNaira,
          contractValueNaira:
            Number(repMatchedProj?.contractValue) ||
            Number(repMatchedProj?.budgetNaira) ||
            repApprovedAmountNaira,
          companyId: repMatchedProj?.companyId,
          companyName: repMatchedProj?.companyName,
          approvedByLabel: `${rep.name} (Client Rep)`,
          projectState: state,
        });
        Object.assign(stagePatch, repPayoutMeta.patch);
      }

      const serializedStagePatch = JSON.stringify(stagePatch);
      await prisma.$executeRaw`
        INSERT INTO "PortalStore" ("key", "data", "updatedAt")
        VALUES ('project-state', ${serializedStagePatch}::jsonb, NOW())
        ON CONFLICT ("key")
        DO UPDATE SET
          "data" = COALESCE("PortalStore"."data", '{}'::jsonb) || ${serializedStagePatch}::jsonb,
          "updatedAt" = NOW()
      `;

      if (repPayoutMeta && action === "approve_stage" && repApprovedAmountNaira > 0) {
        await recordAndDispatchStagePayout({
          projectId: String(projectId),
          projectTitle: projectTitle || repMatchedProj?.title || "Building Project",
          stageTitle,
          companyId: repMatchedProj?.companyId,
          companyName: repMatchedProj?.companyName,
          grossAmountNaira: repApprovedAmountNaira,
          contractValueNaira:
            Number(repMatchedProj?.contractValue) ||
            Number(repMatchedProj?.budgetNaira) ||
            repApprovedAmountNaira,
          reference: repPayoutMeta.reference,
          split: repPayoutMeta.split,
          contractorNetPayout: repPayoutMeta.contractorNetPayout,
        });
      }

      // Update live project progressPercent & completion status in `projects` store
      let refundedSurplusNaira = 0;
      try {
        const allProjects = await readPortalStore<any[]>("projects", []);
        const pIdx = allProjects.findIndex((p) => String(p.id) === String(projectId));
        if (pIdx >= 0 && updatedStages.length > 0) {
          const totalW = updatedStages.reduce(
            (acc: number, s: any) => acc + (Number(s.weightPercent) || 0),
            0
          );
          const approvedW = updatedStages
            .filter((s: any) => String(s.status || "").toLowerCase().includes("approved"))
            .reduce((acc: number, s: any) => acc + (Number(s.weightPercent) || 0), 0);
          const allDone = updatedStages.every((s: any) =>
            String(s.status || "").toLowerCase().includes("approved")
          );
          const nextPct = allDone
            ? 100
            : totalW > 0
            ? Math.round((approvedW / totalW) * 100)
            : Math.round(
                (updatedStages.filter((s: any) =>
                  String(s.status || "").toLowerCase().includes("approved")
                ).length /
                  updatedStages.length) *
                  100
              );
          allProjects[pIdx] = {
            ...allProjects[pIdx],
            progressPercent: nextPct,
            verifiedProgress: nextPct,
            status: allDone ? "Completed" : allProjects[pIdx].status || "In progress",
            updatedAt: new Date().toISOString(),
          };
          await writePortalStore("projects", allProjects);

          // Automatically sweep any remaining unused project escrow balance back to Owner's Main Vantaged Account
          if (action === "approve_stage" && allDone && rep.ownerId) {
            const refundRes = await refundRemainingProjectEscrowToMain({
              ownerId: rep.ownerId,
              projectId: String(projectId),
              projectTitle: projectTitle || allProjects[pIdx]?.title || "Completed Project",
            });
            refundedSurplusNaira = refundRes.refundedAmountNaira;
          }
        }
      } catch {
        // non-blocking
      }

      // Push live notifications to BOTH Owner and Contractor so both dashboards reflect Rep's sign-off
      try {
        const notifs = await readPortalStore<any[]>("notifications", []);
        const nowIso = new Date().toISOString();
        if (refundedSurplusNaira > 0) {
          notifs.unshift({
            id: `ntf-rep-ref-${Date.now() + 2}`,
            recipientType: "owner",
            recipientId: rep.ownerId,
            recipientEmail: rep.ownerEmail,
            title: `Unused Escrow Returned: ₦${refundedSurplusNaira.toLocaleString("en-NG")}`,
            message: `${projectTitle || "Your project"} is 100% completed. Your remaining ₦${refundedSurplusNaira.toLocaleString(
              "en-NG"
            )} project escrow balance has been automatically returned to your Main Vantaged Account.`,
            category: "Escrow",
            read: false,
            createdAt: nowIso,
            href: "/owner/transactions",
          });
        }
        notifs.unshift(
          {
            id: `ntf-rep-own-${Date.now()}`,
            recipientType: "owner",
            recipientId: rep.ownerId,
            recipientEmail: rep.ownerEmail,
            title:
              action === "approve_stage"
                ? `Rep Approved ${stageTitle}`
                : `Rep Flagged Revision on ${stageTitle}`,
            message: `${rep.name} (Client Rep) ${
              action === "approve_stage" ? "approved" : "requested changes on"
            } ${stageTitle} for ${projectTitle || "your project"}${trimmedNote ? `: "${trimmedNote}"` : "."}`,
            category: "Milestone",
            read: false,
            createdAt: nowIso,
            href: `/owner/projects/${projectId}/stages`,
          },
          {
            id: `ntf-rep-con-${Date.now() + 1}`,
            recipientType: "contractor",
            projectId,
            title:
              action === "approve_stage"
                ? `Stage Approved: ${stageTitle}`
                : `Revision Requested: ${stageTitle}`,
            message: `${rep.name} (Client Rep) ${
              action === "approve_stage"
                ? "verified and approved"
                : "requested a revision on"
            } ${stageTitle}${trimmedNote ? ` — "${trimmedNote}"` : "."}`,
            category: "Milestone",
            read: false,
            createdAt: nowIso,
            href: `/contractor/projects/${projectId}/stages/${stageId}`,
          }
        );
        await writePortalStore("notifications", notifs.slice(0, 200));
      } catch {
        // non-blocking
      }

      await appendRepAudit(allReps, idx, {
        action:
          action === "approve_stage"
            ? `Approved ${stageTitle}${note ? ` — "${note}"` : ""}`
            : `Flagged revision on ${stageTitle}${note ? ` — "${note}"` : ""}`,
        projectTitle: projectTitle || "Assigned Project",
        module: "Stage Sign-Off",
        status:
          action === "approve_stage" ? "Verified & Cleared" : "Punch List Flagged",
      });

      return NextResponse.json({ success: true, status: nextOwnerStatus });
    }

    // 1b. Post Stage Comment (synced live to BOTH Owner & Contractor stage threads)
    if (action === "add_stage_comment") {
      if (!perms.approveStages && !perms.messageContractor && !perms.viewProgress) {
        return NextResponse.json(
          {
            success: false,
            error: "Permission denied: Stage commenting is not enabled for your role.",
          },
          { status: 403 }
        );
      }

      const projectId = String(body?.projectId || "").trim();
      const stageId = String(body?.stageId || "").trim();
      const text = String(body?.text || "").trim();

      if (!projectId || !stageId || !text) {
        return NextResponse.json(
          { success: false, error: "projectId, stageId, and comment text are required." },
          { status: 400 }
        );
      }

      const state = await readPortalStore<Record<string, any>>("project-state", {});
      const ownerKey = `vantaged_stages_${projectId}`;
      const compKey = `vantaged_cproj_stages_${projectId}`;
      const ownerStages: any[] = Array.isArray(state[ownerKey]) ? state[ownerKey] : [];
      const compStages: any[] = Array.isArray(state[compKey]) ? state[compKey] : [];

      const ownerTarget = ownerStages.find((s: any) => String(s.id) === stageId);
      const compTarget = compStages.find((s: any) => String(s.id) === stageId);
      if (!ownerTarget && !compTarget) {
        return NextResponse.json(
          { success: false, error: "Stage not found for this project." },
          { status: 404 }
        );
      }

      const stageTitle = ownerTarget?.title || compTarget?.title || "Stage";
      const commentId = `cm-rep-${Date.now()}`;
      const authorRole = `Client Rep (${rep.discipline})`;

      const stagePatch: Record<string, any> = {};
      if (ownerStages.length > 0) {
        stagePatch[ownerKey] = ownerStages.map((s: any) =>
          String(s.id) === stageId
            ? {
                ...s,
                comments: [
                  ...(Array.isArray(s.comments) ? s.comments : []),
                  {
                    id: commentId,
                    authorName: rep.name,
                    authorRole,
                    text,
                    timestamp: "Just now",
                    isClient: true,
                  },
                ],
              }
            : s
        );
      }
      if (compStages.length > 0) {
        stagePatch[compKey] = compStages.map((cs: any) =>
          String(cs.id) === stageId
            ? {
                ...cs,
                comments: [
                  ...(Array.isArray(cs.comments) ? cs.comments : []),
                  {
                    id: commentId,
                    authorName: rep.name,
                    authorRole,
                    text,
                    timestamp: "Just now",
                    isCompany: false,
                  },
                ],
              }
            : cs
        );
      }

      const serializedPatch = JSON.stringify(stagePatch);
      await prisma.$executeRaw`
        INSERT INTO "PortalStore" ("key", "data", "updatedAt")
        VALUES ('project-state', ${serializedPatch}::jsonb, NOW())
        ON CONFLICT ("key")
        DO UPDATE SET
          "data" = COALESCE("PortalStore"."data", '{}'::jsonb) || ${serializedPatch}::jsonb,
          "updatedAt" = NOW()
      `;

      // Notify Contractor so they see the new stage comment immediately
      try {
        const notifs = await readPortalStore<any[]>("notifications", []);
        notifs.unshift({
          id: `ntf-rep-cm-${Date.now()}`,
          recipientType: "contractor",
          projectId,
          title: `New Comment on ${stageTitle}`,
          message: `${rep.name} (Client Rep): "${text}"`,
          category: "Milestone",
          read: false,
          createdAt: new Date().toISOString(),
          href: `/contractor/projects/${projectId}/stages/${stageId}`,
        });
        await writePortalStore("notifications", notifs.slice(0, 200));
      } catch {
        // non-blocking
      }

      return NextResponse.json({ success: true, commentId });
    }

    // 2. Submit Change Request
    if (action === "submit_change_request") {
      if (!perms.changeRequests) {
        return NextResponse.json(
          {
            success: false,
            error: "Permission denied: Change Requests are turned OFF by the Owner.",
          },
          { status: 403 }
        );
      }

      const { projectId, projectTitle, title, description, estimatedImpactNaira } = body;
      if (!projectId || !title) {
        return NextResponse.json(
          { success: false, error: "projectId and title are required." },
          { status: 400 }
        );
      }

      const impactMillions = (Number(estimatedImpactNaira) || 0) / 1_000_000;
      if (
        perms.maxChangeLimit &&
        perms.maxChangeLimit > 0 &&
        impactMillions > perms.maxChangeLimit
      ) {
        return NextResponse.json(
          {
            success: false,
            error: `Change value exceeds your Owner-approved cap of ₦${perms.maxChangeLimit}M.`,
          },
          { status: 403 }
        );
      }

      const state = await readPortalStore<Record<string, any>>("project-state", {});
      const key = `vantaged_cr_${projectId}`;
      const cVarKey = `vantaged_cproj_variations_${projectId}`;
      const existing = Array.isArray(state[key]) ? state[key] : [];
      const existingCompanyVars = Array.isArray(state[cVarKey]) ? state[cVarKey] : [];
      const created = {
        id: `cr-${Date.now()}`,
        title: String(title).trim(),
        description: String(description || "").trim(),
        estimatedImpactNaira: Number(estimatedImpactNaira) || 0,
        costImpact: Number(estimatedImpactNaira) || 0,
        submittedBy: `${rep.name} (Client Rep)`,
        status: "Pending Owner & Contractor Review",
        createdAt: new Date().toISOString(),
      };
      const crPatch = JSON.stringify({
        [key]: [created, ...existing],
        [cVarKey]: [created, ...existingCompanyVars],
      });
      await prisma.$executeRaw`
        INSERT INTO "PortalStore" ("key", "data", "updatedAt")
        VALUES ('project-state', ${crPatch}::jsonb, NOW())
        ON CONFLICT ("key")
        DO UPDATE SET
          "data" = COALESCE("PortalStore"."data", '{}'::jsonb) || ${crPatch}::jsonb,
          "updatedAt" = NOW()
      `;

      // Notify Owner of new Rep change request
      try {
        const notifs = await readPortalStore<any[]>("notifications", []);
        notifs.unshift({
          id: `ntf-rep-cr-${Date.now()}`,
          recipientType: "owner",
          recipientId: rep.ownerId,
          recipientEmail: rep.ownerEmail,
          title: `Rep Submitted Variation: ${created.title}`,
          message: `${rep.name} submitted a change request on ${projectTitle || "your project"}.`,
          category: "Variation",
          read: false,
          createdAt: new Date().toISOString(),
          href: `/owner/projects/${projectId}/change-requests`,
        });
        await writePortalStore("notifications", notifs.slice(0, 200));
      } catch {}

      await appendRepAudit(allReps, idx, {
        action: `Submitted change request: ${created.title}`,
        projectTitle: projectTitle || "Assigned Project",
        module: "Variation Review",
        status: "Pending Review",
      });

      return NextResponse.json({ success: true, data: created });
    }

    // 3. Message Contractor
    if (action === "send_message") {
      if (!perms.messageContractor) {
        return NextResponse.json(
          {
            success: false,
            error: "Permission denied: Message Contractor is turned OFF by the Owner.",
          },
          { status: 403 }
        );
      }

      const { projectId, projectTitle, companyId, companyName, text } = body;
      const cleanText = String(text || "").trim();
      if (!projectId || !cleanText) {
        return NextResponse.json(
          { success: false, error: "projectId and text are required." },
          { status: 400 }
        );
      }

      const threads = await readPortalStore<any[]>("conversations", []);
      const newMsg = {
        id: `rep-msg-${Date.now()}`,
        sender: "owner",
        senderName: `${rep.name} (Client Rep)`,
        text: cleanText,
        timestamp: new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        }),
        status: "delivered",
      };

      const tIdx = threads.findIndex((t) => t.projectId === projectId);
      if (tIdx >= 0) {
        threads[tIdx] = {
          ...threads[tIdx],
          lastMessage: newMsg.text,
          lastMessageTime: newMsg.timestamp,
          contractorUnreadCount: (threads[tIdx].contractorUnreadCount || 0) + 1,
          messages: [...(threads[tIdx].messages || []), newMsg],
        };
      } else {
        threads.unshift({
          id: `conv-${projectId}`,
          projectId,
          projectTitle: projectTitle || "Building Project",
          ownerId: rep.ownerId,
          ownerName: rep.ownerName,
          companyId,
          contractorCompany: companyName || "Assigned Builder",
          contractorName: "Project Director",
          contractorRole: "Project Director",
          isOnline: true,
          lastMessage: newMsg.text,
          lastMessageTime: newMsg.timestamp,
          ownerUnreadCount: 0,
          contractorUnreadCount: 1,
          messages: [newMsg],
        });
      }

      await writePortalStore("conversations", threads);
      return NextResponse.json({ success: true, data: newMsg });
    }

    // 4. Generate Share Link
    if (action === "create_share_link") {
      if (!perms.manageShareLinks) {
        return NextResponse.json(
          {
            success: false,
            error: "Permission denied: Share Links are turned OFF by the Owner.",
          },
          { status: 403 }
        );
      }

      const { projectId, projectTitle, projectLocation, expiresInDays = 7 } = body;
      if (!projectId || !projectTitle) {
        return NextResponse.json(
          { success: false, error: "projectId and projectTitle are required." },
          { status: 400 }
        );
      }

      const now = new Date();
      const minutes = Math.max(15, Number(expiresInDays) * 24 * 60);
      const expiresAt = new Date(now.getTime() + minutes * 60 * 1000).toISOString();
      const slug = String(projectId).replace(/[^a-zA-Z0-9]/g, "").slice(0, 10).toLowerCase();
      const token = `vnt-${slug || "site"}-${Math.random().toString(36).slice(2, 8)}`;

      const created = {
        id: `sh-${Date.now()}`,
        token,
        url: `/s/${token}`,
        ownerId: rep.ownerId,
        projectId,
        projectTitle,
        projectLocation: projectLocation || "Nigeria",
        expiresInMinutes: minutes,
        expiresAt,
        expiryLabel: `Expires in ${expiresInDays} day${Number(expiresInDays) === 1 ? "" : "s"}`,
        viewsCount: 0,
        activeViewers: {},
        recentViewHits: {},
        isRevoked: false,
        isDemo: false,
        createdAt: now.toISOString(),
      };

      const links = await readPortalStore<any[]>("share-links", []);
      await writePortalStore("share-links", [created, ...links]);
      return NextResponse.json({ success: true, data: created });
    }

    // 5. Invite Observer (when invitePeople is enabled)
    if (action === "invite_observer") {
      if (!perms.invitePeople) {
        return NextResponse.json(
          {
            success: false,
            error: "Permission denied: Invite People is turned OFF by the Owner.",
          },
          { status: 403 }
        );
      }

      const { email, projectTitle } = body;
      if (!email) {
        return NextResponse.json(
          { success: false, error: "Observer email is required." },
          { status: 400 }
        );
      }

      await appendRepAudit(allReps, idx, {
        action: `Invited site observer (${email})`,
        projectTitle: projectTitle || "Assigned Project",
        module: "Site Inspection",
        status: "Pending Review",
      });

      return NextResponse.json({ success: true, invitedEmail: email });
    }

    return NextResponse.json(
      { success: false, error: "Unknown rep action." },
      { status: 400 }
    );
  } catch (err) {
    console.error("[api/rep/actions] POST error:", err);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}
