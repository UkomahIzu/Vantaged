import { readPortalStore, writePortalStore } from "@vantaged/db";

/**
 * Supabase Postgres-backed store helper (replaces legacy flat JSON files in packages/db/data).
 */
export async function readDbJson<T>(fileName: string, fallback: T): Promise<T> {
  return readPortalStore<T>(fileName, fallback);
}

export async function writeDbJson<T>(fileName: string, data: T): Promise<void> {
  await writePortalStore<T>(fileName, data);
}
