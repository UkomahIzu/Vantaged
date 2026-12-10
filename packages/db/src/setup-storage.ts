import path from "node:path";
import dotenv from "dotenv";
import { createClient } from "@supabase/supabase-js";

dotenv.config({ path: path.resolve(process.cwd(), ".env") });
dotenv.config({ path: path.resolve(__dirname, "../../../.env") });

interface BucketSpec {
  id: string;
  public: boolean;
  fileSizeLimit: number;
  allowedMimeTypes: string[];
}

const BUCKETS: BucketSpec[] = [
  {
    id: "proof",
    public: false,
    fileSizeLimit: 50 * 1024 * 1024, // 50 MB (site photos & videos)
    allowedMimeTypes: [
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/heic",
      "video/mp4",
      "video/quicktime",
      "video/webm",
    ],
  },
  {
    id: "receipts",
    public: false,
    fileSizeLimit: 15 * 1024 * 1024,
    allowedMimeTypes: [
      "image/jpeg",
      "image/png",
      "image/webp",
      "application/pdf",
    ],
  },
  {
    id: "evidence",
    public: false,
    fileSizeLimit: 25 * 1024 * 1024,
    allowedMimeTypes: [
      "image/jpeg",
      "image/png",
      "image/webp",
      "application/pdf",
      "video/mp4",
      "video/quicktime",
    ],
  },
  {
    id: "chat",
    public: false,
    fileSizeLimit: 15 * 1024 * 1024,
    allowedMimeTypes: [
      "image/jpeg",
      "image/png",
      "image/webp",
      "application/pdf",
    ],
  },
  {
    id: "verification",
    public: false,
    fileSizeLimit: 15 * 1024 * 1024,
    allowedMimeTypes: [
      "image/jpeg",
      "image/png",
      "image/webp",
      "application/pdf",
    ],
  },
  {
    id: "public",
    public: true,
    fileSizeLimit: 5 * 1024 * 1024,
    allowedMimeTypes: [
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/svg+xml",
    ],
  },
];

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  }

  const admin = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: existing, error: listErr } = await admin.storage.listBuckets();
  if (listErr) throw listErr;

  const existingMap = new Map((existing || []).map((b) => [b.id, b]));

  for (const spec of BUCKETS) {
    if (existingMap.has(spec.id)) {
      const { error: updErr } = await admin.storage.updateBucket(spec.id, {
        public: spec.public,
        fileSizeLimit: spec.fileSizeLimit,
        allowedMimeTypes: spec.allowedMimeTypes,
      });
      if (updErr) throw new Error(`Failed to update bucket ${spec.id}: ${updErr.message}`);
      console.log(`UPDATED bucket "${spec.id}" (public=${spec.public})`);
    } else {
      const { error: createErr } = await admin.storage.createBucket(spec.id, {
        public: spec.public,
        fileSizeLimit: spec.fileSizeLimit,
        allowedMimeTypes: spec.allowedMimeTypes,
      });
      if (createErr) throw new Error(`Failed to create bucket ${spec.id}: ${createErr.message}`);
      console.log(`CREATED bucket "${spec.id}" (public=${spec.public})`);
    }
  }

  const { data: finalBuckets } = await admin.storage.listBuckets();
  console.log(
    "STORAGE_BUCKETS_READY:",
    (finalBuckets || [])
      .filter((b) => BUCKETS.some((s) => s.id === b.id))
      .map((b) => `${b.id}(public=${b.public})`)
      .sort()
      .join(", ")
  );
}

main().catch((err) => {
  console.error("STORAGE_SETUP_FAIL:", err);
  process.exit(1);
});
