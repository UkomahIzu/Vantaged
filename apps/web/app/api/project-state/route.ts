import { NextResponse } from "next/server";
import { prisma } from "@vantaged/db";
import { readDbJson } from "../../../lib/localDb";
import { autoVerifyExpiredBuilderConfirmations } from "../../../lib/stagePayoutSync";

export const dynamic = "force-dynamic";

const FILE = "project-state.json";
const STORE_KEY = "project-state";

export async function OPTIONS() {
  return new NextResponse(null, { status: 204 });
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const key = searchParams.get("key");
  const prefix = searchParams.get("prefix");
  const store = await readDbJson<Record<string, any>>(FILE, {});

  // Automatically verify any disbursed payments whose 3-day builder confirmation SLA has elapsed
  const autoVerify = autoVerifyExpiredBuilderConfirmations(store);
  if (autoVerify.mutated) {
    try {
      const serialized = JSON.stringify(autoVerify.patch);
      await prisma.$executeRaw`
        INSERT INTO "PortalStore" ("key", "data", "updatedAt")
        VALUES (${STORE_KEY}, ${serialized}::jsonb, NOW())
        ON CONFLICT ("key")
        DO UPDATE SET
          "data" = COALESCE("PortalStore"."data", '{}'::jsonb) || ${serialized}::jsonb,
          "updatedAt" = NOW()
      `;
    } catch {
      // non-blocking
    }
  }

  if (key) {
    return NextResponse.json({ success: true, data: store[key] ?? null });
  }
  if (prefix) {
    const matched: Record<string, any> = {};
    for (const [k, v] of Object.entries(store)) {
      if (k.startsWith(prefix)) matched[k] = v;
    }
    return NextResponse.json({ success: true, data: matched });
  }

  return NextResponse.json({ success: true, data: store });
}

export async function PUT(request: Request) {
  try {
    const body = await request.json();
    let patchEntries: Record<string, any>;

    if (body?.entries && typeof body.entries === "object") {
      patchEntries = body.entries;
    } else if (body?.key) {
      patchEntries = { [String(body.key)]: body.value };
    } else {
      return NextResponse.json(
        { success: false, error: "Provide { key, value } or { entries }." },
        { status: 400 }
      );
    }

    // Atomic Postgres JSONB merge (`||`) so concurrent PUTs for different keys
    // (e.g. contractor stages + owner stages) NEVER clobber each other!
    const serialized = JSON.stringify(patchEntries);
    await prisma.$executeRaw`
      INSERT INTO "PortalStore" ("key", "data", "updatedAt")
      VALUES (${STORE_KEY}, ${serialized}::jsonb, NOW())
      ON CONFLICT ("key")
      DO UPDATE SET
        "data" = COALESCE("PortalStore"."data", '{}'::jsonb) || ${serialized}::jsonb,
        "updatedAt" = NOW()
    `;

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[api/project-state] PUT error:", err);
    return NextResponse.json({ success: false, error: "Internal server error" }, { status: 500 });
  }
}
