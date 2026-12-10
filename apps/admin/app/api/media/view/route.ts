import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "../../../../lib/supabase/server";

export const dynamic = "force-dynamic";

const ALLOWED_BUCKETS = new Set([
  "proof",
  "receipts",
  "evidence",
  "chat",
  "verification",
  "public",
]);

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const bucket = String(searchParams.get("bucket") || "").trim().toLowerCase();
    const objectPath = String(searchParams.get("path") || "").trim();

    if (
      !ALLOWED_BUCKETS.has(bucket) ||
      !objectPath ||
      objectPath.includes("..") ||
      objectPath.startsWith("/")
    ) {
      return NextResponse.json(
        { success: false, error: "Invalid bucket or media path." },
        { status: 400 }
      );
    }

    const admin = createSupabaseAdminClient();

    if (bucket === "public") {
      const { data } = admin.storage.from("public").getPublicUrl(objectPath);
      return NextResponse.redirect(data.publicUrl, {
        status: 302,
        headers: { "Cache-Control": "public, max-age=3600" },
      });
    }

    const { data, error } = await admin.storage
      .from(bucket)
      .createSignedUrl(objectPath, 3600);

    if (error || !data?.signedUrl) {
      return NextResponse.json(
        { success: false, error: "Media file not found in Supabase Storage." },
        { status: 404 }
      );
    }

    return NextResponse.redirect(data.signedUrl, {
      status: 302,
      headers: { "Cache-Control": "private, max-age=300" },
    });
  } catch (err) {
    console.error("[admin/api/media/view] GET error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to load media." },
      { status: 500 }
    );
  }
}
