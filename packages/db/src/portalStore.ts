import { prisma } from "./client";

function normalizeStoreKey(key: string): string {
  return key.trim().replace(/\.json$/i, "");
}

/**
 * Reads a typed collection or document from Supabase Postgres (`PortalStore` table).
 * Normalizes keys (e.g., `"payments.json"` -> `"payments"`) so Web and Admin always
 * hit the exact same row in Postgres.
 */
export async function readPortalStore<T>(key: string, fallback: T): Promise<T> {
  const normalized = normalizeStoreKey(key);
  try {
    const row = await prisma.portalStore.findUnique({
      where: { key: normalized },
    });
    if (!row || row.data === null || row.data === undefined) {
      return fallback;
    }
    return row.data as unknown as T;
  } catch (err) {
    console.error(`[portalStore] Failed to read key "${normalized}":`, err);
    return fallback;
  }
}

/**
 * Upserts a typed collection or document into Supabase Postgres (`PortalStore` table).
 */
export async function writePortalStore<T>(key: string, data: T): Promise<void> {
  const normalized = normalizeStoreKey(key);
  await prisma.portalStore.upsert({
    where: { key: normalized },
    create: {
      key: normalized,
      data: data as unknown as object,
    },
    update: {
      data: data as unknown as object,
    },
  });
}

/**
 * Lists all `PortalStore` rows matching a key prefix (e.g. `"contractor_account:"`).
 */
export async function listPortalStoreByPrefix<T>(
  prefix: string
): Promise<Array<{ key: string; data: T }>> {
  const rows = await prisma.portalStore.findMany({
    where: { key: { startsWith: prefix } },
    orderBy: { updatedAt: "desc" },
  });
  return rows.map((row) => ({
    key: row.key,
    data: row.data as unknown as T,
  }));
}
