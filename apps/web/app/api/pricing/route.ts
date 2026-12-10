import { NextResponse } from "next/server";
import { DEFAULT_PLATFORM_PRICING, readPortalStore } from "@vantaged/db";

export const dynamic = "force-dynamic";

export async function OPTIONS() {
  return new NextResponse(null, { status: 204 });
}

export async function GET() {
  try {
    const data = await readPortalStore("platform-pricing", DEFAULT_PLATFORM_PRICING);
    return NextResponse.json(data);
  } catch (error) {
    console.error("Failed to load platform pricing:", error);
    return NextResponse.json(
      { error: "Failed to load pricing data" },
      { status: 500 }
    );
  }
}
