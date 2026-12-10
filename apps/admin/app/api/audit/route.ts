import { NextResponse } from "next/server";
import { readPortalStore, writePortalStore } from "@vantaged/db";

export const dynamic = "force-dynamic";

const AUDIT_KEY = "audit-trail";

export async function GET() {
  const logs = await readPortalStore<any[]>(AUDIT_KEY, []);
  return NextResponse.json({
    success: true,
    count: logs.length,
    data: logs,
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const logs = await readPortalStore<any[]>(AUDIT_KEY, []);

    const newLog = {
      id: `AUD-${Date.now().toString().slice(-6)}`,
      timestamp: new Date().toLocaleString("en-GB", {
        timeZone: "Africa/Lagos",
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      }) + " WAT",
      actor: body.actor || "Platform Admin",
      action: body.action || "ADMIN_ACTION",
      actionLabel: body.actionLabel || "Platform Action",
      target: body.target || "Platform Entity",
      details: body.details || "",
      ipAddress: body.ipAddress || "Internal Console",
      level: body.level || "INFO",
    };

    await writePortalStore(AUDIT_KEY, [newLog, ...logs].slice(0, 500));
    return NextResponse.json({ success: true, data: newLog });
  } catch (err) {
    console.error("[admin/api/audit] POST error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to record audit log" },
      { status: 500 }
    );
  }
}
