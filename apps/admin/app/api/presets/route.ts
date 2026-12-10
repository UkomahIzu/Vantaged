import { NextResponse } from "next/server";
import { readPortalStore, writePortalStore } from "@vantaged/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const [customPresets, overrides] = await Promise.all([
    readPortalStore<any[]>("custom-presets", []),
    readPortalStore<Record<string, any>>("preset-overrides", {}),
  ]);
  return NextResponse.json({
    success: true,
    data: customPresets,
    overrides,
  });
}

export async function POST(request: Request) {
  try {
    const newPreset = await request.json();
    if (!newPreset.name) {
      return NextResponse.json(
        { success: false, error: "Preset name required" },
        { status: 400 }
      );
    }

    const customPresets = await readPortalStore<any[]>("custom-presets", []);
    const updated = [
      newPreset,
      ...customPresets.filter((p) => p.id !== newPreset.id),
    ];
    await writePortalStore("custom-presets", updated);

    return NextResponse.json({ success: true, data: newPreset });
  } catch {
    return NextResponse.json(
      { success: false, error: "Failed to save preset" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const { id, resetBuiltIn, preset } = body;
    const targetId = id || preset?.id;

    if (!targetId) {
      return NextResponse.json(
        { success: false, error: "Preset ID required" },
        { status: 400 }
      );
    }

    if (resetBuiltIn) {
      const overrides = await readPortalStore<Record<string, any>>(
        "preset-overrides",
        {}
      );
      delete overrides[targetId];
      await writePortalStore("preset-overrides", overrides);
      return NextResponse.json({ success: true, id: targetId, reset: true });
    }

    const updatedPreset = preset || body;
    if (!updatedPreset.name) {
      return NextResponse.json(
        { success: false, error: "Preset name required" },
        { status: 400 }
      );
    }

    const customPresets = await readPortalStore<any[]>("custom-presets", []);
    const customIdx = customPresets.findIndex((p) => p.id === targetId);
    if (customIdx !== -1) {
      customPresets[customIdx] = updatedPreset;
      await writePortalStore("custom-presets", customPresets);
    } else {
      const overrides = await readPortalStore<Record<string, any>>(
        "preset-overrides",
        {}
      );
      overrides[targetId] = updatedPreset;
      await writePortalStore("preset-overrides", overrides);
    }

    return NextResponse.json({ success: true, data: updatedPreset });
  } catch {
    return NextResponse.json(
      { success: false, error: "Failed to update preset" },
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

    const customPresets = await readPortalStore<any[]>("custom-presets", []);
    const updated = customPresets.filter((p) => p.id !== id);
    await writePortalStore("custom-presets", updated);

    return NextResponse.json({ success: true, id });
  } catch {
    return NextResponse.json(
      { success: false, error: "Failed to delete preset" },
      { status: 500 }
    );
  }
}
