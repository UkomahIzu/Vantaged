import { NextResponse } from "next/server";
import {
  DEFAULT_PLATFORM_PRICING,
  readPortalStore,
  writePortalStore,
} from "@vantaged/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const data = await readPortalStore("platform-pricing", DEFAULT_PLATFORM_PRICING);
    return NextResponse.json(data);
  } catch (error) {
    console.error("[admin/api/pricing] GET error:", error);
    return NextResponse.json(
      { error: "Failed to load pricing data" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const currentData: any = await readPortalStore(
      "platform-pricing",
      structuredClone(DEFAULT_PLATFORM_PRICING)
    );

    if (body.roles) {
      currentData.roles = body.roles;
    } else if (body.roleKey && body.tierId && body.updates) {
      const role = currentData.roles?.[body.roleKey];
      if (role) {
        const tierIndex = role.tiers.findIndex((t: any) => t.id === body.tierId);
        if (tierIndex !== -1) {
          role.tiers[tierIndex] = { ...role.tiers[tierIndex], ...body.updates };
        }
      }
    } else if (body.roleKey && body.extraSlotNotice) {
      if (currentData.roles?.[body.roleKey]) {
        currentData.roles[body.roleKey].extraSlotNotice = body.extraSlotNotice;
      }
    }

    currentData.updatedAt = new Date().toISOString();
    await writePortalStore("platform-pricing", currentData);

    return NextResponse.json({ success: true, data: currentData });
  } catch (error) {
    console.error("[admin/api/pricing] PATCH error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 500 }
    );
  }
}
