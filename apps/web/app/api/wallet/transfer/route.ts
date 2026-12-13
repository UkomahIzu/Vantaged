import { NextResponse } from "next/server";
import { prisma, readPortalStore, writePortalStore } from "@vantaged/db";
import { createSupabaseServerClient } from "../../../../lib/supabase/server";
import { transferMainToProject } from "../../../../lib/ownerWallet";

export const dynamic = "force-dynamic";

/**
 * POST /api/wallet/transfer
 * Transfers funds from the Owner's Main Vantaged Account into a specific Project's Escrow Account.
 * Updates Postgres wallet balances, records a verified tranche entry in `project-state`,
 * and notifies the Contractor company.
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
    const projectTitle = String(body?.projectTitle || "Building Project").trim();
    const amountNaira = Math.round(Number(body?.amountNaira) || 0);

    if (!projectId || amountNaira < 100) {
      return NextResponse.json(
        { success: false, error: "Valid projectId and amountNaira (>= ₦100) are required." },
        { status: 400 }
      );
    }

    const result = await transferMainToProject({
      ownerId: authData.user.id,
      ownerEmail: authData.user.email || undefined,
      projectId,
      projectTitle,
      amountNaira,
    });

    if (!result.ok) {
      return NextResponse.json(
        {
          success: false,
          code: "INSUFFICIENT_MAIN_WALLET",
          availableMainBalanceNaira: result.availableMainBalanceNaira,
          error: result.error,
        },
        { status: 402 }
      );
    }

    // Record the verified transfer inside `project-state` (owner tranches + escrow ledger + contractor tranches)
    try {
      const state = await readPortalStore<Record<string, any>>("project-state", {});
      const ownerTranchesKey = `vantaged_tranches_${projectId}`;
      const compTranchesKey = `vantaged_cproj_tranches_${projectId}`;
      const escrowLedgerKey = `vantaged_escrow_ledger_${projectId}`;

      const existingOwnerTranches: any[] = Array.isArray(state[ownerTranchesKey])
        ? state[ownerTranchesKey]
        : [];
      const newOwnerTranche = {
        id: `tx-trf-${result.reference}`,
        trancheNumber: existingOwnerTranches.length + 1,
        title: `Project Account Funding: ${projectTitle}`,
        stageLinked: "Project Escrow Account Transfer",
        amount: amountNaira,
        status: "Held on Vantaged",
        dueDate: "Main Account → Project Escrow",
        paidDate: "Today, Just now",
        bankSessionId: result.reference,
        paymentMethod: "Vantaged Main Account Transfer",
        notes: `₦${amountNaira.toLocaleString(
          "en-NG"
        )} transferred from your Main Vantaged Account into ${projectTitle}'s dedicated Escrow Account.`,
      };

      const existingLedger: any[] = Array.isArray(state[escrowLedgerKey])
        ? state[escrowLedgerKey]
        : [];
      const newLedgerEntry = {
        id: `esc-${Date.now()}`,
        reference: result.reference,
        amountNaira,
        channel: "vantaged_wallet",
        fundedAt: new Date().toISOString(),
        status: "Locked in Escrow",
      };

      const patch: Record<string, any> = {
        [ownerTranchesKey]: [newOwnerTranche, ...existingOwnerTranches],
        [escrowLedgerKey]: [newLedgerEntry, ...existingLedger],
      };

      // Also mark next upcoming Contractor tranche as "Held in Escrow" when funded
      if (Array.isArray(state[compTranchesKey])) {
        let marked = false;
        patch[compTranchesKey] = state[compTranchesKey].map((t: any) => {
          if (!marked && t.status === "Upcoming") {
            marked = true;
            return { ...t, status: "Held in Escrow" };
          }
          return t;
        });
      }

      const serialized = JSON.stringify(patch);
      await prisma.$executeRaw`
        INSERT INTO "PortalStore" ("key", "data", "updatedAt")
        VALUES ('project-state', ${serialized}::jsonb, NOW())
        ON CONFLICT ("key")
        DO UPDATE SET
          "data" = COALESCE("PortalStore"."data", '{}'::jsonb) || ${serialized}::jsonb,
          "updatedAt" = NOW()
      `;
    } catch (syncErr) {
      console.error("[api/wallet/transfer] project-state sync warning:", syncErr);
    }

    // Notify Contractor company that project escrow has been funded
    try {
      const allProjects = await readPortalStore<any[]>("projects", []);
      const matchedProject = allProjects.find((p) => String(p.id) === projectId);
      const notifs = await readPortalStore<any[]>("notifications", []);
      notifs.unshift({
        id: `ntf-trf-${Date.now()}`,
        recipientType: "company",
        recipientId: matchedProject?.companyId,
        recipientCompanyName: matchedProject?.companyName,
        projectId,
        category: "receipt",
        projectTitle,
        title: `Client Funded ₦${amountNaira.toLocaleString("en-NG")} to Project Escrow`,
        description: `Verified Vantaged Account transfer (${result.reference}) is now locked in project escrow for upcoming stage payouts.`,
        timestamp: "Just now",
        isUnread: true,
        read: false,
        href: `/contractor/projects/${projectId}/transactions`,
        createdAt: new Date().toISOString(),
      });
      await writePortalStore("notifications", notifs.slice(0, 200));
    } catch {
      // non-blocking
    }

    return NextResponse.json({
      success: true,
      data: {
        reference: result.reference,
        amountNaira,
        mainBalanceNaira: result.wallet.mainBalanceNaira,
        projectBalanceNaira: result.projectBalanceNaira,
        wallet: result.wallet,
      },
    });
  } catch (err: any) {
    console.error("[api/wallet/transfer] POST error:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to transfer funds to project." },
      { status: 500 }
    );
  }
}
