import path from "node:path";
import dotenv from "dotenv";
import pg from "pg";

dotenv.config({ path: path.resolve(process.cwd(), ".env") });
dotenv.config({ path: path.resolve(__dirname, "../../../.env") });

/**
 * Enables Row-Level Security (RLS) on every table in the `public` schema
 * and revokes direct `anon` / `authenticated` PostgREST table grants.
 *
 * Per SRD §2.2 & Supabase Security Checklist:
 * - Prisma connects with privileged DB credentials through Next.js API routes.
 * - Direct browser Data API (`anon`/`authenticated`) access to `public` tables is denied by default.
 */
async function main() {
  const connectionString = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("Missing DIRECT_URL or DATABASE_URL in environment.");
  }

  const pool = new pg.Pool({ connectionString });
  try {
    const tablesRes = await pool.query<{ tablename: string; rowsecurity: boolean }>(
      `SELECT tablename, rowsecurity
       FROM pg_tables
       WHERE schemaname = 'public'
       ORDER BY tablename`
    );

    const tables = tablesRes.rows;
    console.log(`Found ${tables.length} tables in public schema.`);

    let enabledNow = 0;
    for (const t of tables) {
      const safeName = `"${t.tablename.replace(/"/g, '""')}"`;
      if (!t.rowsecurity) {
        await pool.query(`ALTER TABLE public.${safeName} ENABLE ROW LEVEL SECURITY;`);
        enabledNow++;
      }
      await pool.query(
        `REVOKE ALL ON TABLE public.${safeName} FROM anon, authenticated;`
      );
    }

    // Keep Supabase auth.users -> public."User" trigger safe (unique phone fallback + locked search_path)
    await pool.query(`
      CREATE OR REPLACE FUNCTION public.handle_new_user()
      RETURNS trigger
      LANGUAGE plpgsql
      SECURITY DEFINER
      SET search_path = ''
      AS $function$
      BEGIN
        INSERT INTO public."User" (id, email, "fullName", phone)
        VALUES (
          new.id,
          coalesce(new.email, ''),
          coalesce(new.raw_user_meta_data->>'fullName', new.raw_user_meta_data->>'full_name', ''),
          coalesce(nullif(new.phone, ''), '+000' || substr(replace(new.id::text, '-', ''), 1, 12))
        )
        ON CONFLICT (id) DO UPDATE SET
          email = EXCLUDED.email,
          "fullName" = CASE WHEN EXCLUDED."fullName" <> '' THEN EXCLUDED."fullName" ELSE public."User"."fullName" END;
        RETURN new;
      END;
      $function$;
    `);

    // Verify final state
    const verifyRes = await pool.query<{ tablename: string; rowsecurity: boolean }>(
      `SELECT tablename, rowsecurity
       FROM pg_tables
       WHERE schemaname = 'public'
       ORDER BY tablename`
    );
    const stillDisabled = verifyRes.rows.filter((r) => !r.rowsecurity);

    console.log(
      `RLS enforcement complete: ${verifyRes.rows.length} tables protected (${enabledNow} newly enabled, ${stillDisabled.length} unprotected).`
    );
    if (stillDisabled.length > 0) {
      console.error("Unprotected tables:", stillDisabled.map((r) => r.tablename));
      process.exit(1);
    }
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error("Failed to enforce RLS:", err);
  process.exit(1);
});
