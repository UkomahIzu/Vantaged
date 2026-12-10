"use client";

/**
 * Vantaged Authentication Adapter — backed by Supabase Auth (HTTP-only cookies)
 * via /api/auth/owners and /api/auth/contractor.
 */

export const KEY_REGISTERED_OWNERS = "vantaged_registered_owners";
export const KEY_OWNER_SESSION = "vantaged_owner_session";
export const KEY_REGISTERED_CONTRACTORS = "vantaged_registered_contractors";
export const KEY_CONTRACTOR_SESSION = "vantaged_contractor_session";
export const AUTH_CHANGE_EVENT = "vantaged_auth_change";

export interface OwnerAccountRecord {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  countryCode: string;
  role: string;
  idMethod: "NIN" | "PASSPORT";
  idNumber: string;
  orgName?: string;
  rcNumber?: string;
  createdAt: string;
}

export interface OwnerSession {
  userId: string;
  fullName: string;
  email: string;
  phone: string;
  role: string;
  idMethod: "NIN" | "PASSPORT";
  idNumber: string;
  signedInAt: string;
}

export interface ContractorAccountRecord {
  id: string;
  companyId?: string;
  companyName: string;
  rcNumber: string;
  directorName: string;
  email: string;
  role: "Director" | "Site Manager" | "Office Coordinator" | "Crew Member";
  phone?: string;
  submissionId?: string;
  createdAt: string;
  issuedBy?: "Vantaged Admin" | "Company Director";
  status?: "ACTIVE" | "SUSPENDED";
  planId?: string;
  planName?: string;
  baseSlots?: number;
  extraSlots?: number;
  slotsUsed?: number;
}

export interface ContractorSession {
  userId: string;
  companyId?: string;
  fullName: string;
  email: string;
  role: string;
  companyName: string;
  rcNumber: string;
  signedInAt: string;
}

function broadcastAuthChange() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));
  window.dispatchEvent(new Event("storage"));
}

/* ─────────────────────────── OWNER AUTH ─────────────────────────── */

export function readRegisteredOwners(): OwnerAccountRecord[] {
  return [];
}

export function getOwnerSession(): OwnerSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(KEY_OWNER_SESSION);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as OwnerSession;
    if (!parsed?.email || !parsed?.userId) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function getOwnerScopedKey(baseKey: string): string {
  const session = getOwnerSession();
  if (!session?.userId) return baseKey;
  return `${baseKey}__${session.userId}`;
}

function persistOwnerSession(
  account: OwnerAccountRecord,
  broadcast = true
): OwnerSession {
  const session: OwnerSession = {
    userId: account.id,
    fullName: account.fullName,
    email: account.email,
    phone: account.phone || "",
    role: account.role || "Owner Admin",
    idMethod: account.idMethod === "PASSPORT" ? "PASSPORT" : "NIN",
    idNumber: account.idNumber || "",
    signedInAt: new Date().toISOString(),
  };
  localStorage.setItem(KEY_OWNER_SESSION, JSON.stringify(session));
  localStorage.setItem("vantaged_owner_demo_mode", "false");
  localStorage.setItem("vantaged_user_name", account.fullName);
  localStorage.setItem("vantaged_fullName", account.fullName);
  localStorage.setItem("vantaged_user_email", account.email);
  localStorage.setItem("vantaged_email", account.email);
  localStorage.setItem(
    "vantaged_user_phone",
    `${account.countryCode || "+234"} ${account.phone || ""}`.trim()
  );
  localStorage.setItem("vantaged_user_role", account.role || "Owner Admin");
  if (broadcast) broadcastAuthChange();
  return session;
}

export async function verifyOwnerSessionWithServer(): Promise<OwnerSession | null> {
  try {
    const res = await fetch("/api/auth/owners", {
      method: "GET",
      cache: "no-store",
      credentials: "same-origin",
    });
    if (res.status === 401 || res.status === 403) {
      if (typeof window !== "undefined") {
        localStorage.removeItem(KEY_OWNER_SESSION);
      }
      return null;
    }
    if (!res.ok) return getOwnerSession();
    const json = await res.json();
    if (!json?.success || !json?.data?.id) {
      if (typeof window !== "undefined") {
        localStorage.removeItem(KEY_OWNER_SESSION);
      }
      return null;
    }
    return persistOwnerSession(json.data as OwnerAccountRecord, false);
  } catch {
    return getOwnerSession();
  }
}

export async function signUpOwner(input: {
  fullName: string;
  email: string;
  password: string;
  phone: string;
  countryCode: string;
  role: string;
  idMethod: "NIN" | "PASSPORT";
  idNumber: string;
  orgName?: string;
  rcNumber?: string;
}): Promise<{ ok: true; session: OwnerSession } | { ok: false; error: string }> {
  try {
    const res = await fetch("/api/auth/owners", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ action: "signup", ...input }),
    });
    const json = await res.json();
    if (!res.ok || !json.success || !json.data) {
      return { ok: false, error: json.error || "Failed to create account." };
    }

    const created = json.data as OwnerAccountRecord;
    localStorage.setItem("vantaged_owner_demo_mode", "false");
    const session = persistOwnerSession(created);
    return { ok: true, session };
  } catch {
    return { ok: false, error: "Could not reach Vantaged server. Please try again." };
  }
}

export async function signInOwner(
  email: string,
  password: string
): Promise<{ ok: true; session: OwnerSession } | { ok: false; error: string }> {
  try {
    const res = await fetch("/api/auth/owners", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ action: "signin", email, password }),
    });
    const json = await res.json();
    if (!res.ok || !json.success || !json.data) {
      return {
        ok: false,
        error: json.error || "Invalid email or password.",
      };
    }

    const session = persistOwnerSession(json.data as OwnerAccountRecord);
    return { ok: true, session };
  } catch {
    return { ok: false, error: "Could not reach Vantaged server. Please try again." };
  }
}

export async function signInOwnerWithGoogle(
  _email: string
): Promise<{ ok: true; session: OwnerSession } | { ok: false; error: string }> {
  return {
    ok: false,
    error:
      "Google sign-in requires OAuth configuration in Supabase. Please sign in with your email and password.",
  };
}

export function signOutOwner(): void {
  if (typeof window === "undefined") return;
  localStorage.removeItem(KEY_OWNER_SESSION);
  fetch("/api/auth/owners", {
    method: "DELETE",
    credentials: "same-origin",
  }).catch(() => {});
  broadcastAuthChange();
}

/* ─────────────────────────── CONTRACTOR AUTH ─────────────────────────── */

export function readLocalContractorAccounts(): ContractorAccountRecord[] {
  return [];
}

export function getContractorSession(): ContractorSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(KEY_CONTRACTOR_SESSION);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ContractorSession;
    if (!parsed?.email || !parsed?.userId) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function getContractorScopedKey(baseKey: string): string {
  const session = getContractorSession();
  if (!session?.userId) return baseKey;
  return `${baseKey}__${session.userId}`;
}

export function readScopedCompanyAcceptedProjects<T = any>(): T[] {
  if (typeof window === "undefined") return [];
  const session = getContractorSession();
  try {
    const raw = localStorage.getItem("vantaged_company_accepted_projects");
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    if (!session?.userId && !session?.companyName) {
      return parsed;
    }
    const myCompanyName = session.companyName?.trim().toLowerCase() || "";
    return parsed.filter((p: any) => {
      if (session.userId && p?.companyId && p.companyId === session.userId) {
        return true;
      }
      if (myCompanyName && p?.companyName) {
        return String(p.companyName).trim().toLowerCase() === myCompanyName;
      }
      return !p?.companyId && !p?.companyName;
    });
  } catch {
    return [];
  }
}

function persistContractorSession(
  account: ContractorAccountRecord,
  broadcast = true
): ContractorSession {
  const session: ContractorSession = {
    userId: account.id,
    companyId: account.companyId,
    fullName: account.directorName,
    email: account.email,
    role: account.role,
    companyName: account.companyName,
    rcNumber: account.rcNumber,
    signedInAt: new Date().toISOString(),
  };
  localStorage.setItem(KEY_CONTRACTOR_SESSION, JSON.stringify(session));
  localStorage.setItem("vantaged_director_demo_mode", "false");
  localStorage.setItem("vantaged_contractor_user_email", account.email);
  localStorage.setItem("vantaged_contractor_user_role", account.role);
  localStorage.setItem("vantaged_contractor_user_name", account.directorName);
  localStorage.setItem("vantaged_contractor_company_name", account.companyName);
  localStorage.setItem("vantaged_contractor_rc_number", account.rcNumber);
  if (broadcast) broadcastAuthChange();
  return session;
}

export async function verifyContractorSessionWithServer(): Promise<{
  session: ContractorSession | null;
  status: "ACTIVE" | "SUSPENDED";
}> {
  try {
    const res = await fetch("/api/auth/contractor", {
      method: "GET",
      cache: "no-store",
      credentials: "same-origin",
    });
    if (res.status === 401 || res.status === 403) {
      if (typeof window !== "undefined") {
        localStorage.removeItem(KEY_CONTRACTOR_SESSION);
      }
      return { session: null, status: "ACTIVE" };
    }
    if (!res.ok) return { session: getContractorSession(), status: "ACTIVE" };
    const json = await res.json();
    if (!json?.success || !json?.data?.id) {
      if (typeof window !== "undefined") {
        localStorage.removeItem(KEY_CONTRACTOR_SESSION);
      }
      return { session: null, status: "ACTIVE" };
    }
    const account = json.data as ContractorAccountRecord;
    if (account.status === "SUSPENDED") {
      signOutContractor();
      return { session: null, status: "SUSPENDED" };
    }
    const session = persistContractorSession(account, false);
    return { session, status: "ACTIVE" };
  } catch {
    return { session: getContractorSession(), status: "ACTIVE" };
  }
}

export async function signInContractor(
  email: string,
  password: string,
  selectedRoleLabel?: string
): Promise<{ ok: true; session: ContractorSession } | { ok: false; error: string }> {
  try {
    const res = await fetch("/api/auth/contractor", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({
        action: "signin",
        email: email.trim().toLowerCase(),
        password,
        selectedRoleLabel,
      }),
    });
    const json = await res.json();
    if (!res.ok || !json.success || !json.data) {
      return {
        ok: false,
        error:
          json.error ||
          "Invalid credentials or role selection. Please check your details and try again.",
      };
    }

    const session = persistContractorSession(json.data as ContractorAccountRecord);
    return { ok: true, session };
  } catch {
    return {
      ok: false,
      error: "Could not reach Vantaged server. Please try again.",
    };
  }
}

export function signOutContractor(): void {
  if (typeof window === "undefined") return;
  localStorage.removeItem(KEY_CONTRACTOR_SESSION);
  localStorage.removeItem("vantaged_contractor_user");
  fetch("/api/auth/contractor", {
    method: "DELETE",
    credentials: "same-origin",
  }).catch(() => {});
  broadcastAuthChange();
}

export async function checkContractorAccountStatus(): Promise<"ACTIVE" | "SUSPENDED"> {
  try {
    const res = await fetch("/api/auth/contractor", {
      cache: "no-store",
      credentials: "same-origin",
    });
    if (!res.ok) return "ACTIVE";
    const json = await res.json();
    if (json?.data?.status === "SUSPENDED") return "SUSPENDED";
  } catch {
    // ignore transient network errors
  }
  return "ACTIVE";
}

export async function syncContractorCompanyMetaToAdmin(updates: {
  planId?: string;
  planName?: string;
  baseSlots?: number;
  extraSlots?: number;
  slotsUsed?: number;
}): Promise<void> {
  const session = getContractorSession();
  if (!session?.email && !session?.companyName) return;
  try {
    await fetch("/api/contractor-accounts", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({
        id: session.userId,
        email: session.email,
        companyName: session.companyName,
        ...updates,
      }),
    });
  } catch {
    // ignore
  }
}
