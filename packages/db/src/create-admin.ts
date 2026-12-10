import path from "node:path";
import dotenv from "dotenv";
import { createClient } from "@supabase/supabase-js";
import { prisma } from "./client";

dotenv.config({ path: path.resolve(__dirname, "../../../.env") });
dotenv.config({ path: path.resolve(__dirname, "../../../.env.local") });

async function main() {
  const [email, password, fullName = "Vantaged Super Admin", role = "SUPER_ADMIN"] =
    process.argv.slice(2);

  if (!email || !password) {
    console.error(
      "Usage (in PowerShell use SINGLE quotes around passwords containing $):\n" +
        "  npx tsx packages/db/src/create-admin.ts <email> '<password>' \"Full Name\" [SUPER_ADMIN]"
    );
    process.exit(1);
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
    process.exit(1);
  }

  const admin = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const normalizedEmail = email.trim().toLowerCase();
  const isRootAdmin = role === "SUPER_ADMIN";

  // Check if user already exists so re-running safely updates their password/metadata
  const { data: listData } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
  const existing = (listData?.users || []).find(
    (u) => u.email?.toLowerCase() === normalizedEmail
  );

  let userId: string;
  if (existing) {
    const { data, error } = await admin.auth.admin.updateUserById(existing.id, {
      password,
      email_confirm: true,
      user_metadata: { fullName },
      app_metadata: { portal: "admin", role, fullName, isRootAdmin },
    });
    if (error || !data.user) {
      console.error("Failed to update admin user:", error?.message);
      process.exit(1);
    }
    userId = data.user.id;
    console.log(`Updated Admin user: ${normalizedEmail} (${role}, id=${userId})`);
  } else {
    const { data, error } = await admin.auth.admin.createUser({
      email: normalizedEmail,
      password,
      email_confirm: true,
      user_metadata: { fullName },
      app_metadata: { portal: "admin", role, fullName, isRootAdmin },
    });
    if (error || !data.user) {
      console.error("Failed to create admin user:", error?.message);
      process.exit(1);
    }
    userId = data.user.id;
    console.log(`Created Admin user: ${normalizedEmail} (${role}, id=${userId})`);
  }

  await prisma.user.upsert({
    where: { id: userId },
    create: {
      id: userId,
      fullName,
      email: normalizedEmail,
      phone: `+999${userId.replace(/-/g, "").slice(0, 12)}`,
      isPlatformAdmin: true,
    },
    update: {
      fullName,
      email: normalizedEmail,
      isPlatformAdmin: true,
    },
  });

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
