import { NextResponse } from "next/server";
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
} from "../../../../lib/supabase/server";

export const dynamic = "force-dynamic";

const ALLOWED_BUCKETS = new Set([
  "proof",
  "receipts",
  "evidence",
  "chat",
  "verification",
  "public",
]);

function sanitizeSegment(input: string, maxLen = 60): string {
  return input
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .replace(/\.{2,}/g, ".")
    .slice(0, maxLen);
}

async function resolveOptionalAuthUser(request: Request) {
  const authHeader = request.headers.get("authorization") || "";
  if (authHeader.toLowerCase().startsWith("bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) {
      const admin = createSupabaseAdminClient();
      const { data, error } = await admin.auth.getUser(token);
      if (!error && data.user) return data.user;
    }
  }
  for (const portal of ["owner", "contractor"] as const) {
    const supabase = await createSupabaseServerClient(portal);
    const { data, error } = await supabase.auth.getUser();
    if (!error && data.user) return data.user;
  }
  return null;
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204 });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const bucket = String(body?.bucket || "").trim().toLowerCase();
    const fileName = String(body?.fileName || "upload.bin").trim();
    const projectId = body?.projectId ? sanitizeSegment(String(body.projectId), 48) : "";
    const stageId = body?.stageId ? sanitizeSegment(String(body.stageId), 48) : "";

    if (!ALLOWED_BUCKETS.has(bucket)) {
      return NextResponse.json(
        { success: false, error: "Invalid storage bucket." },
        { status: 400 }
      );
    }

    const authUser = await resolveOptionalAuthUser(request);

    // All buckets except pre-auth contractor `verification` require an authenticated session
    if (bucket !== "verification" && !authUser) {
      return NextResponse.json(
        { success: false, error: "Authentication required to upload media." },
        { status: 401 }
      );
    }

    const ownerScope = authUser ? authUser.id : "pending";
    const safeName = sanitizeSegment(fileName, 80) || "file.bin";
    const rand = Math.random().toString(36).slice(2, 8);
    const parts = [ownerScope];
    if (projectId) parts.push(projectId);
    if (stageId) parts.push(stageId);
    parts.push(`${Date.now()}-${rand}-${safeName}`);
    const objectPath = parts.join("/");

    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.storage
      .from(bucket)
      .createSignedUploadUrl(objectPath);

    if (error || !data?.signedUrl) {
      console.error("[api/media/upload-url] createSignedUploadUrl error:", error);
      return NextResponse.json(
        { success: false, error: error?.message || "Failed to generate upload URL." },
        { status: 500 }
      );
    }

    const viewUrl =
      bucket === "public"
        ? admin.storage.from("public").getPublicUrl(objectPath).data.publicUrl
        : `/api/media/view?bucket=${encodeURIComponent(bucket)}&path=${encodeURIComponent(
            objectPath
          )}`;

    return NextResponse.json({
      success: true,
      data: {
        bucket,
        path: objectPath,
        signedUrl: data.signedUrl,
        token: data.token,
        viewUrl,
      },
    });
  } catch (err: any) {
    console.error("[api/media/upload-url] POST error:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Internal server error" },
      { status: 500 }
    );
  }
}
