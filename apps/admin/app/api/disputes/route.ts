import { NextResponse } from "next/server";
import { readPortalStore, writePortalStore } from "@vantaged/db";

export const dynamic = "force-dynamic";

const DISPUTES_KEY = "disputes";

export async function GET() {
  const disputes = await readPortalStore<any[]>(DISPUTES_KEY, []);
  return NextResponse.json({
    success: true,
    count: disputes.length,
    data: disputes,
  });
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const { id, action, note } = body;

    if (!id) {
      return NextResponse.json(
        { success: false, error: "Dispute ID required" },
        { status: 400 }
      );
    }

    const disputes = await readPortalStore<any[]>(DISPUTES_KEY, []);
    const index = disputes.findIndex((d) => d.id === id);

    if (index === -1) {
      return NextResponse.json(
        { success: false, error: "Dispute record not found" },
        { status: 404 }
      );
    }

    const current = disputes[index];
    const newHistoryItem = {
      date: new Date().toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      }),
      actor: "Platform Admin",
      event: note || `Admin executed action: ${action}`,
    };

    const updated = {
      ...current,
      status:
        action === "RESOLVE_DISPUTE" || action === "RELEASE_ESCROW"
          ? "RESOLVED"
          : "IN_MEDIATION",
      history: [...(current.history || []), newHistoryItem],
      resolvedAt:
        action === "RESOLVE_DISPUTE" || action === "RELEASE_ESCROW"
          ? new Date().toISOString()
          : undefined,
    };

    disputes[index] = updated;
    await writePortalStore(DISPUTES_KEY, disputes);

    return NextResponse.json({ success: true, data: updated });
  } catch (err) {
    console.error("[admin/api/disputes] PATCH error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to update dispute" },
      { status: 500 }
    );
  }
}
