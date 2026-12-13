import { NextResponse } from "next/server";
import { prisma, readPortalStore, writePortalStore } from "@vantaged/db";
import { createSupabaseServerClient } from "../../../../lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * POST /api/tranches/confirm-receipt
 * Authenticated Contractor endpoint that atomically confirms bank receipt on BOTH
 * `vantaged_cproj_tranches_<projectId>` and `vantaged_tranches_<projectId>` in Postgres,
 * so the Owner's "Waiting on Builder" card clears immediately across all devices.
 */
export async function POST(request: Request) {
  try {
    const supabase = await createSupabaseServerClient("contractor");
    const { data: authData, error: authErr } = await supabase.auth.getUser();
    if (
      authErr ||
      !authData?.user ||
      authData.user.app_metadata?.portal !== "contractor"
    ) {
      return NextResponse.json(
        { success: false, error: "Contractor authentication required." },
        { status: 401 }
      );
    }

    const body = await request.json();
    const projectId = String(body?.projectId || "").trim();
    const trancheId = String(body?.trancheId || "").trim();
    const reference = String(body?.reference || "").trim();
    const bankSessionId = String(body?.bankSessionId || reference || "").trim();
    const stageTitle = String(body?.stageTitle || "").trim();

    if (!projectId) {
      return NextResponse.json(
        { success: false, error: "projectId is required." },
        { status: 400 }
      );
    }

    const state = await readPortalStore<Record<string, any>>("project-state", {});
    const compKey = `vantaged_cproj_tranches_${projectId}`;
    const ownerKey = `vantaged_tranches_${projectId}`;
    const compTranches: any[] = Array.isArray(state[compKey]) ? state[compKey] : [];
    const ownerTranches: any[] = Array.isArray(state[ownerKey]) ? state[ownerKey] : [];

    const normStage = stageTitle.toLowerCase();
    let matchedStageNum: number | undefined;
    let matchedRef = reference;
    let matchedNetPayout = 0;

    const patch: Record<string, any> = {};

    if (compTranches.length > 0) {
      patch[compKey] = compTranches.map((t: any) => {
        const isMatch =
          (trancheId && String(t.id) === trancheId) ||
          (reference && (String(t.reference) === reference || String(t.bankSessionId) === reference)) ||
          (normStage && String(t.stageTitle || "").toLowerCase().includes(normStage));
        if (isMatch) {
          matchedStageNum = Number(t.trancheNumber) || matchedStageNum;
          matchedRef = bankSessionId || t.bankSessionId || t.reference || matchedRef;
          matchedNetPayout = Number(t.netPayout || t.grossAmount || 0);
          return {
            ...t,
            status: "Receipt Confirmed",
            bankSessionId: matchedRef,
            confirmedAt: "Today",
          };
        }
        return t;
      });
    }

    if (ownerTranches.length > 0) {
      patch[ownerKey] = ownerTranches.map((t: any) => {
        const isMatch =
          (matchedRef &&
            (String(t.bankSessionId) === matchedRef || String(t.reference) === matchedRef)) ||
          (reference &&
            (String(t.bankSessionId) === reference || String(t.reference) === reference)) ||
          (matchedStageNum !== undefined &&
            !String(t.id || "").startsWith("tx-trf-") &&
            Number(t.trancheNumber) === matchedStageNum) ||
          (normStage &&
            (String(t.stageLinked || "").toLowerCase().includes(normStage) ||
              String(t.title || "").toLowerCase().includes(normStage)));
        if (isMatch) {
          return {
            ...t,
            contractorConfirmed: true,
            contractorConfirmedDate: "Today",
            bankSessionId: matchedRef || t.bankSessionId,
          };
        }
        return t;
      });
    }

    if (Object.keys(patch).length > 0) {
      const serialized = JSON.stringify(patch);
      await prisma.$executeRaw`
        INSERT INTO "PortalStore" ("key", "data", "updatedAt")
        VALUES ('project-state', ${serialized}::jsonb, NOW())
        ON CONFLICT ("key")
        DO UPDATE SET
          "data" = COALESCE("PortalStore"."data", '{}'::jsonb) || ${serialized}::jsonb,
          "updatedAt" = NOW()
      `;
    }

    // Push live notification to Owner so they know builder confirmed receipt
    try {
      const allProjects = await readPortalStore<any[]>("projects", []);
      const matchedProject = allProjects.find((p) => String(p.id) === projectId);
      const notifs = await readPortalStore<any[]>("notifications", []);
      notifs.unshift({
        id: `ntf-rcpt-${Date.now()}`,
        recipientType: "owner",
        recipientId: matchedProject?.ownerId,
        recipientEmail: matchedProject?.ownerEmail,
        title: `Builder Confirmed Receipt${stageTitle ? `: ${stageTitle}` : ""}`,
        message: `${matchedProject?.companyName || "Your contractor"} confirmed bank receipt${
          matchedNetPayout > 0 ? ` of ₦${matchedNetPayout.toLocaleString("en-NG")}` : ""
        }${matchedRef ? ` (Ref: ${matchedRef})` : ""} on ${matchedProject?.title || "your project"}.`,
        category: "Escrow",
        read: false,
        createdAt: new Date().toISOString(),
        href: "/owner/transactions",
      });
      await writePortalStore("notifications", notifs.slice(0, 200));
    } catch {
      // non-blocking
    }

    return NextResponse.json({
      success: true,
      data: {
        projectId,
        reference: matchedRef,
        companyTranches: patch[compKey],
        ownerTranches: patch[ownerKey],
      },
    });
  } catch (err: any) {
    console.error("[api/tranches/confirm-receipt] POST error:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to confirm receipt." },
      { status: 500 }
    );
  }
}
