import { NextResponse } from "next/server";
import { readPortalStore, writePortalStore } from "@vantaged/db";

export const dynamic = "force-dynamic";

const LEGAL_KEY = "legal-update-requests";

export async function GET() {
  const requests = await readPortalStore<any[]>(LEGAL_KEY, []);
  return NextResponse.json({ success: true, data: requests });
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const { id, status, adminNotes } = body;
    if (!id || !["APPROVED", "DECLINED"].includes(status)) {
      return NextResponse.json(
        {
          success: false,
          error: "Valid id and status (APPROVED | DECLINED) are required",
        },
        { status: 400 }
      );
    }

    const requests = await readPortalStore<any[]>(LEGAL_KEY, []);
    const index = requests.findIndex((r) => r.id === id);
    if (index === -1) {
      return NextResponse.json(
        { success: false, error: "Request not found" },
        { status: 404 }
      );
    }

    const updated = {
      ...requests[index],
      status,
      adminNotes: adminNotes || "",
      reviewedAt: new Date().toISOString(),
    };
    requests[index] = updated;
    await writePortalStore(LEGAL_KEY, requests);

    return NextResponse.json({ success: true, data: updated });
  } catch (err) {
    console.error("[admin/api/legal-updates] PATCH error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to update request" },
      { status: 500 }
    );
  }
}
