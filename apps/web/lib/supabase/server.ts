import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";

export type WebPortalKind = "owner" | "contractor" | "rep";

export function getPortalCookieName(portal: WebPortalKind): string {
  if (portal === "contractor") return "sb-vantaged-contractor-auth";
  if (portal === "rep") return "sb-vantaged-rep-auth";
  return "sb-vantaged-owner-auth";
}

/**
 * Request-scoped Supabase client using portal-isolated HTTP-only session cookies
 * so Owner, Company, and Admin can all stay signed in simultaneously in one browser.
 */
export async function createSupabaseServerClient(
  portal: WebPortalKind = "owner"
) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY in environment."
    );
  }

  const cookieStore = await cookies();

  return createServerClient(url, anonKey, {
    cookieOptions: {
      name: getPortalCookieName(portal),
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    },
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          );
        } catch {
          // Called from a Server Component where mutating cookies is not allowed;
          // middleware handles session refresh.
        }
      },
    },
  });
}

/**
 * Privileged server-only Supabase admin client (uses SUPABASE_SERVICE_ROLE_KEY).
 * NEVER import this file into client components.
 */
export function createSupabaseAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment."
    );
  }

  return createClient(url, serviceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
