import { NextResponse } from "next/server";
import { readPortalStore, writePortalStore } from "@vantaged/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const [adminCustomPresets, adminOverrides, companyPresets] = await Promise.all([
    readPortalStore<any[]>("custom-presets", []),
    readPortalStore<Record<string, any>>("preset-overrides", {}),
    readPortalStore<any[]>("company-presets", []),
  ]);

  return NextResponse.json({
    success: true,
    adminCustomPresets,
    adminOverrides,
    companyPresets,
  });
}

export async function POST(request: Request) {
  try {
    const newPreset = await request.json();
    if (!newPreset?.name) {
      return NextResponse.json(
        { success: false, error: "Preset name required" },
        { status: 400 }
      );
    }

    const companyPresets = await readPortalStore<any[]>("company-presets", []);
    const updated = [newPreset, ...companyPresets.filter((p) => p.id !== newPreset.id)];
    await writePortalStore("company-presets", updated);

    return NextResponse.json({ success: true, data: newPreset });
  } catch {
    return NextResponse.json(
      { success: false, error: "Failed to save company preset" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const updatedPreset = body?.preset || body;
    const targetId = body?.id || updatedPreset?.id;

    if (!targetId) {
      return NextResponse.json(
        { success: false, error: "Preset ID required" },
        { status: 400 }
      );
    }

    const companyPresets = await readPortalStore<any[]>("company-presets", []);
    const exists = companyPresets.some((p) => p.id === targetId);
    const updated = exists
      ? companyPresets.map((p) => (p.id === targetId ? updatedPreset : p))
      : [updatedPreset, ...companyPresets];

    await writePortalStore("company-presets", updated);
    return NextResponse.json({ success: true, data: updatedPreset });
  } catch {
    return NextResponse.json(
      { success: false, error: "Failed to update company preset" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json(
        { success: false, error: "Preset ID required" },
        { status: 400 }
      );
    }

    const companyPresets = await readPortalStore<any[]>("company-presets", []);
    const updated = companyPresets.filter((p) => p.id !== id);
    await writePortalStore("company-presets", updated);

    return NextResponse.json({ success: true, id });
  } catch {
    return NextResponse.json(
      { success: false, error: "Failed to delete company preset" },
      { status: 500 }
    );
  }
}
