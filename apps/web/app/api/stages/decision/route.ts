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

export const dynamic = "force-dynamic";

/**
 * POST /api/stages/decision
 * Atomic server-side stage approval / fix-request handler for the Property Owner.
 * Updates BOTH Owner (`vantaged_stages_*`) and Company (`vantaged_cproj_stages_*`)
 * stage arrays in one atomic Postgres JSONB merge, advances the next Scheduled stage
 * to In Progress, updates project progressPercent, and notifies the Company.
 */
export async function POST(request: Request) {
  try {
    const supabase = await createSupabaseServerClient("owner");
    const { data: authData, error: authErr } = await supabase.auth.getUser();
    if (authErr || !authData?.user || authData.user.app_metadata?.portal !== "owner") {
      return NextResponse.json(
        { success: false, error: "Owner authentication required." },
        { status: 401 }
      );
    }

    const body = await request.json();
    const projectId = String(body?.projectId || "").trim();
    const stageId = String(body?.stageId || "").trim();
    const stageNumber =
      typeof body?.stageNumber === "number" ? body.stageNumber : undefined;
    const decision = String(body?.decision || "").toUpperCase() as
      | "APPROVED"
      | "FIX_REQUESTED";
    const fixNote = String(body?.fixNote || "").trim();
    const failedChecklistIds: string[] = Array.isArray(body?.failedChecklistIds)
      ? body.failedChecklistIds.map(String)
      : [];
    const ownerName =
      String(body?.ownerName || "").trim() ||
      (authData.user.user_metadata?.fullName as string) ||
      authData.user.email ||
      "Property Owner";

    if (!projectId || !stageId || (decision !== "APPROVED" && decision !== "FIX_REQUESTED")) {
      return NextResponse.json(
        { success: false, error: "projectId, stageId, and valid decision are required." },
        { status: 400 }
      );
    }

    const state = await readPortalStore<Record<string, any>>("project-state", {});
    const ownerKey = `vantaged_stages_${projectId}`;
    const companyKey = `vantaged_cproj_stages_${projectId}`;

    const ownerStages: any[] = Array.isArray(state[ownerKey]) ? state[ownerKey] : [];
    const companyStages: any[] = Array.isArray(state[companyKey]) ? state[companyKey] : [];

    const matchStage = (s: any) =>
      String(s.id) === stageId ||
      (stageNumber !== undefined &&
        (Number(s.stageNumber) === stageNumber || Number(s.order) === stageNumber));

    const targetOwnerIdx = ownerStages.findIndex(matchStage);
    const targetCompanyIdx = companyStages.findIndex(matchStage);

    if (targetOwnerIdx === -1 && targetCompanyIdx === -1) {
      return NextResponse.json(
        { success: false, error: "Stage not found for this project." },
        { status: 404 }
      );
    }

    const currentStatus = String(
      (targetOwnerIdx >= 0 ? ownerStages[targetOwnerIdx]?.status : null) ||
        (targetCompanyIdx >= 0 ? companyStages[targetCompanyIdx]?.status : null) ||
        ""
    )
      .trim()
      .toLowerCase();

    if (currentStatus !== "ready for review") {
      return NextResponse.json(
        {
          success: false,
          error:
            "Only stages marked 'Ready for Review' by the builder can be approved or flagged for fixes.",
        },
        { status: 409 }
      );
    }

    const ownerNextStatus = decision === "APPROVED" ? "Approved" : "In Progress";
    const companyNextStatus = decision === "APPROVED" ? "Approved" : "Fix Requested";
    const stageTitle =
      ownerStages[targetOwnerIdx]?.title ||
      companyStages[targetCompanyIdx]?.title ||
      "Stage";

    // STRICT WALLET ENFORCEMENT: Project escrow account MUST have enough funded cash to cover the stage payout
    const requiredStageAmount = Math.round(
      Number(ownerStages[targetOwnerIdx]?.trancheAmount) ||
        Number(companyStages[targetCompanyIdx]?.trancheAmount) ||
        0
    );
    let remainingProjectBalanceNaira: number | undefined;
    if (decision === "APPROVED" && requiredStageAmount > 0) {
      const allProjectsLookup = await readPortalStore<any[]>("projects", []);
      const matchedProj = allProjectsLookup.find((p) => String(p.id) === projectId);
      const debitRes = await debitProjectEscrowForStage({
        ownerId: authData.user.id,
        projectId,
        projectTitle: matchedProj?.title || "Building Project",
        stageId,
        stageTitle,
        amountNaira: requiredStageAmount,
        reference: `VTG-STG-${Date.now()}`,
      });
      if (!debitRes.ok) {
        return NextResponse.json(
          {
            success: false,
            code: "INSUFFICIENT_PROJECT_FUNDS",
            availableBalanceNaira: debitRes.availableBalanceNaira,
            requiredAmountNaira: debitRes.requiredAmountNaira,
            error: debitRes.error,
          },
          { status: 402 }
        );
      }
      remainingProjectBalanceNaira = debitRes.remainingProjectBalanceNaira;
    }

    let unlockedNextId: string | null = null;

    // 1. Update Owner stages + advance next Scheduled stage to In Progress
    const nextOwnerStages = ownerStages.map((s: any, idx: number) => {
      if (idx === targetOwnerIdx) {
        const nextComments = fixNote
          ? [
              ...(Array.isArray(s.comments) ? s.comments : []),
              {
                id: `cm-own-${Date.now()}`,
                authorName: ownerName,
                authorRole: "Property Owner",
                text: fixNote,
                timestamp: "Just now",
                isClient: true,
              },
            ]
          : s.comments || [];
        return {
          ...s,
          status: ownerNextStatus,
          ballInCourt:
            decision === "APPROVED" ? "Completed" : "Contractor (Fixing Issues)",
          ...(decision === "APPROVED"
            ? { completedDate: "Today", verifiedBy: `${ownerName} (Owner)` }
            : {}),
          checklist: Array.isArray(s.checklist)
            ? s.checklist.map((c: any) =>
                failedChecklistIds.includes(String(c.id))
                  ? { ...c, isPassed: false, notes: fixNote || c.notes }
                  : c
              )
            : s.checklist,
          comments: nextComments,
        };
      }
      if (
        decision === "APPROVED" &&
        idx === targetOwnerIdx + 1 &&
        String(s.status || "").trim().toLowerCase() === "scheduled"
      ) {
        unlockedNextId = String(s.id);
        return { ...s, status: "In Progress", ballInCourt: "Contractor" };
      }
      return s;
    });

    // 2. Update Company stages + advance next Scheduled stage to In Progress
    const nextCompanyStages = companyStages.map((s: any, idx: number) => {
      if (idx === targetCompanyIdx) {
        const nextComments = fixNote
          ? [
              ...(Array.isArray(s.comments) ? s.comments : []),
              {
                id: `cm-own-${Date.now()}`,
                authorName: ownerName,
                authorRole: "Property Owner",
                text: fixNote,
                timestamp: "Just now",
                isCompany: false,
              },
            ]
          : s.comments || [];
        return {
          ...s,
          status: companyNextStatus,
          checklist: Array.isArray(s.checklist)
            ? s.checklist.map((c: any) =>
                failedChecklistIds.includes(String(c.id))
                  ? { ...c, isCompleted: false, ownerFlagged: true, ownerNote: fixNote }
                  : c
              )
            : s.checklist,
          comments: nextComments,
        };
      }
      if (
        decision === "APPROVED" &&
        ((unlockedNextId && String(s.id) === unlockedNextId) ||
          idx === targetCompanyIdx + 1) &&
        String(s.status || "").trim().toLowerCase() === "scheduled"
      ) {
        return { ...s, status: "In Progress" };
      }
      return s;
    });

    // Atomic JSONB merge for Owner + Company stage arrays AND released payout tranches
    const patchEntries: Record<string, any> = {};
    if (nextOwnerStages.length > 0) patchEntries[ownerKey] = nextOwnerStages;
    if (nextCompanyStages.length > 0) patchEntries[companyKey] = nextCompanyStages;

    let payoutMeta: ReturnType<typeof buildStagePayoutTranchePatch> | null = null;
    if (decision === "APPROVED" && requiredStageAmount > 0) {
      const allProjectsForPayout = await readPortalStore<any[]>("projects", []);
      const projForPayout = allProjectsForPayout.find((p) => String(p.id) === projectId);
      const contractVal =
        Number(projForPayout?.contractValue) ||
        Number(projForPayout?.budgetNaira) ||
        requiredStageAmount;
      payoutMeta = buildStagePayoutTranchePatch({
        projectId,
        projectTitle: projForPayout?.title || "Building Project",
        stageId,
        stageNumber,
        stageTitle,
        grossAmountNaira: requiredStageAmount,
        contractValueNaira: contractVal,
        companyId: projForPayout?.companyId,
        companyName: projForPayout?.companyName,
        approvedByLabel: `${ownerName} (Owner)`,
        projectState: state,
      });
      Object.assign(patchEntries, payoutMeta.patch);
    }

    const serialized = JSON.stringify(patchEntries);
    await prisma.$executeRaw`
      INSERT INTO "PortalStore" ("key", "data", "updatedAt")
      VALUES ('project-state', ${serialized}::jsonb, NOW())
      ON CONFLICT ("key")
      DO UPDATE SET
        "data" = COALESCE("PortalStore"."data", '{}'::jsonb) || ${serialized}::jsonb,
        "updatedAt" = NOW()
    `;

    // Record authoritative stage_payout in Postgres `payments` & trigger Paystack payout
    if (payoutMeta && decision === "APPROVED" && requiredStageAmount > 0) {
      const allProjectsForPayout = await readPortalStore<any[]>("projects", []);
      const projForPayout = allProjectsForPayout.find((p) => String(p.id) === projectId);
      await recordAndDispatchStagePayout({
        projectId,
        projectTitle: projForPayout?.title || "Building Project",
        stageTitle,
        companyId: projForPayout?.companyId,
        companyName: projForPayout?.companyName,
        grossAmountNaira: requiredStageAmount,
        contractValueNaira:
          Number(projForPayout?.contractValue) ||
          Number(projForPayout?.budgetNaira) ||
          requiredStageAmount,
        reference: payoutMeta.reference,
        split: payoutMeta.split,
        contractorNetPayout: payoutMeta.contractorNetPayout,
      });
    }

    // 3. Update project progressPercent & completion status in `projects`
    let companyId: string | undefined;
    let companyName: string | undefined;
    let projectTitle = "Building Project";
    let refundedSurplusNaira = 0;
    try {
      const allProjects = await readPortalStore<any[]>("projects", []);
      const pIdx = allProjects.findIndex((p) => String(p.id) === projectId);
      if (pIdx >= 0 && nextOwnerStages.length > 0) {
        projectTitle = allProjects[pIdx].title || projectTitle;
        companyId = allProjects[pIdx].companyId;
        companyName = allProjects[pIdx].companyName;

        const totalW = nextOwnerStages.reduce(
          (acc: number, s: any) => acc + (Number(s.weightPercent) || 0),
          0
        );
        const approvedW = nextOwnerStages
          .filter((s: any) => String(s.status || "").toLowerCase() === "approved")
          .reduce((acc: number, s: any) => acc + (Number(s.weightPercent) || 0), 0);
        const allDone = nextOwnerStages.every(
          (s: any) => String(s.status || "").toLowerCase() === "approved"
        );
        const nextPct = allDone
          ? 100
          : totalW > 0
          ? Math.round((approvedW / totalW) * 100)
          : Math.round(
              (nextOwnerStages.filter(
                (s: any) => String(s.status || "").toLowerCase() === "approved"
              ).length /
                nextOwnerStages.length) *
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

        // Auto-return any unused project escrow balance back to the Owner's Main Vantaged Account on 100% completion
        if (decision === "APPROVED" && allDone) {
          const refundRes = await refundRemainingProjectEscrowToMain({
            ownerId: authData.user.id,
            projectId,
            projectTitle,
          });
          refundedSurplusNaira = refundRes.refundedAmountNaira;
          if (refundedSurplusNaira > 0) {
            remainingProjectBalanceNaira = 0;
          }
        }
      }
    } catch {
      // non-blocking
    }

    // 4. Push live notification to the Company (and to Owner if surplus was auto-refunded)
    try {
      const notifs = await readPortalStore<any[]>("notifications", []);
      const nowIso = new Date().toISOString();
      notifs.unshift({
        id: `ntf-own-${Date.now()}`,
        recipientType: "company",
        recipientId: companyId,
        recipientCompanyName: companyName,
        title:
          decision === "APPROVED"
            ? `${stageTitle} Approved by Client`
            : `Fix Requested on ${stageTitle}`,
        message:
          decision === "APPROVED"
            ? `${ownerName} approved ${stageTitle} on ${projectTitle}. The next build stage is now unlocked.`
            : `${ownerName} requested fixes on ${stageTitle} (${projectTitle})${
                fixNote ? `: "${fixNote}"` : "."
              }`,
        category: "Milestone",
        read: false,
        createdAt: nowIso,
        href: `/contractor/projects/${projectId}/stages`,
      });
      if (refundedSurplusNaira > 0) {
        notifs.unshift({
          id: `ntf-ref-${Date.now() + 1}`,
          recipientType: "owner",
          recipientId: authData.user.id,
          recipientEmail: authData.user.email,
          title: `Unused Escrow Returned: ₦${refundedSurplusNaira.toLocaleString("en-NG")}`,
          message: `${projectTitle} is 100% completed. Your remaining ₦${refundedSurplusNaira.toLocaleString(
            "en-NG"
          )} project escrow balance has been automatically returned to your Main Vantaged Account.`,
          category: "Escrow",
          read: false,
          createdAt: nowIso,
          href: "/owner/transactions",
        });
      }
      await writePortalStore("notifications", notifs.slice(0, 200));
    } catch {
      // non-blocking
    }

    return NextResponse.json({
      success: true,
      data: {
        ownerStages: nextOwnerStages,
        companyStages: nextCompanyStages,
        remainingProjectBalanceNaira,
        refundedSurplusNaira,
      },
    });
  } catch (err) {
    console.error("[api/stages/decision] POST error:", err);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}
