import { NextResponse } from "next/server";
import { readPortalStore, writePortalStore } from "@vantaged/db";

export const dynamic = "force-dynamic";

const LEGAL_KEY = "legal-update-requests";

export async function GET() {
  const requests = await readPortalStore<any[]>(LEGAL_KEY, []);
  return NextResponse.json({ success: true, data: requests });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { companyName, directorName, field, currentValue, requestedValue, reason } = body;
    if (!companyName || !field || !requestedValue) {
      return NextResponse.json(
        { success: false, error: "companyName, field, and requestedValue are required" },
        { status: 400 }
      );
    }

    const requests = await readPortalStore<any[]>(LEGAL_KEY, []);
    const newRequest = {
      id: `LUR-${Date.now().toString().slice(-6)}`,
      companyName,
      directorName: directorName || "Company Director",
      field,
      currentValue: currentValue || "",
      requestedValue,
      reason: reason || "",
      status: "PENDING",
      submittedAt: new Date().toISOString(),
    };
    await writePortalStore(LEGAL_KEY, [newRequest, ...requests]);
    return NextResponse.json({ success: true, data: newRequest });
  } catch (err) {
    console.error("Failed to create legal update request:", err);
    return NextResponse.json({ success: false, error: "Failed to save request" }, { status: 500 });
  }
}
