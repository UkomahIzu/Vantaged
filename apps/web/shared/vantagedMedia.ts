"use client";

export type VantagedMediaBucket =
  | "proof"
  | "receipts"
  | "evidence"
  | "chat"
  | "verification"
  | "public";

export interface VantagedUploadResult {
  ok: true;
  bucket: VantagedMediaBucket;
  path: string;
  viewUrl: string;
}

export interface VantagedUploadError {
  ok: false;
  error: string;
}

/**
 * Requests a short-lived signed upload URL from /api/media/upload-url and
 * uploads the File directly to Supabase Storage (zero base64 JSON bloat).
 */
export async function uploadFileToVantagedStorage(
  file: File,
  options: {
    bucket: VantagedMediaBucket;
    projectId?: string;
    stageId?: string;
  }
): Promise<VantagedUploadResult | VantagedUploadError> {
  try {
    const res = await fetch("/api/media/upload-url", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({
        bucket: options.bucket,
        fileName: file.name,
        contentType: file.type || "application/octet-stream",
        projectId: options.projectId,
        stageId: options.stageId,
      }),
    });

    const json = await res.json();
    if (!res.ok || !json?.success || !json?.data?.signedUrl) {
      return {
        ok: false,
        error: json?.error || "Could not prepare secure file upload.",
      };
    }

    const { signedUrl, path, viewUrl, bucket } = json.data;

    const putRes = await fetch(signedUrl, {
      method: "PUT",
      headers: {
        "Content-Type": file.type || "application/octet-stream",
        "x-upsert": "true",
      },
      body: file,
    });

    if (!putRes.ok) {
      return {
        ok: false,
        error: `Upload to storage failed (${putRes.status}).`,
      };
    }

    return {
      ok: true,
      bucket,
      path,
      viewUrl,
    };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || "Network error during file upload.",
    };
  }
}
