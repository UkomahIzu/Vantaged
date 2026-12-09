import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { getStoredItem, removeStoredItem, setStoredItem } from './mobileStorage';

export const KEY_API_BASE_URL = 'vantaged_mobile_api_base_url';
export const KEY_OWNER_SESSION = 'vantaged_owner_session';

let runtimeApiUrlOverride: string | null = null;

function isIpv4(host: string): boolean {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(host);
}

function normalizeUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

/**
 * Resolves the Vantaged Next.js backend URL (port 3000) automatically:
 * 1. Runtime override saved by user in Settings
 * 2. EXPO_PUBLIC_API_URL env var
 * 3. Expo Go LAN host IP (from Constants.expoConfig.hostUri) -> http://<LAN_IP>:3000
 * 4. Web hostname -> http://<hostname>:3000
 * 5. Android emulator -> http://10.0.2.2:3000, iOS simulator -> http://localhost:3000
 */
export function getApiBaseUrl(): string {
  if (runtimeApiUrlOverride) {
    return normalizeUrl(runtimeApiUrlOverride);
  }

  const envUrl = process.env.EXPO_PUBLIC_API_URL;
  if (envUrl && envUrl.trim()) {
    return normalizeUrl(envUrl);
  }

  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.hostname) {
    const proto = window.location.protocol === 'https:' ? 'https:' : 'http:';
    return `${proto}//${window.location.hostname}:3000`;
  }

  const expoAny = Constants as unknown as Record<string, any>;
  const hostUri: string | undefined =
    Constants.expoConfig?.hostUri ||
    expoAny?.manifest2?.extra?.expoGo?.debuggerHost ||
    expoAny?.manifest?.debuggerHost;

  if (hostUri) {
    const rawHost = hostUri.split(':')[0]?.trim();
    if (rawHost) {
      if (isIpv4(rawHost)) {
        return `http://${rawHost}:3000`;
      }
      if (rawHost === 'localhost' || rawHost === '127.0.0.1') {
        return Platform.OS === 'android' ? 'http://10.0.2.2:3000' : 'http://localhost:3000';
      }
    }
  }

  return Platform.OS === 'android' ? 'http://10.0.2.2:3000' : 'http://localhost:3000';
}

export async function hydrateApiBaseUrlOverride(): Promise<string> {
  const saved = await getStoredItem(KEY_API_BASE_URL);
  runtimeApiUrlOverride = saved && saved.trim() ? normalizeUrl(saved) : null;
  return getApiBaseUrl();
}

export async function saveApiBaseUrlOverride(url: string | null): Promise<string> {
  if (!url || !url.trim()) {
    runtimeApiUrlOverride = null;
    await removeStoredItem(KEY_API_BASE_URL);
  } else {
    const cleaned = normalizeUrl(url);
    runtimeApiUrlOverride = cleaned;
    await setStoredItem(KEY_API_BASE_URL, cleaned);
  }
  return getApiBaseUrl();
}

export function getApiBaseUrlOverride(): string | null {
  return runtimeApiUrlOverride;
}

/* ─────────────────────────── SHARED BACKEND TYPES ─────────────────────────── */

export interface BackendOwnerAccount {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  countryCode: string;
  role: string;
  idMethod: 'NIN' | 'PASSPORT';
  idNumber: string;
  orgName?: string;
  rcNumber?: string;
  stateRegion?: string;
  currency?: 'NGN' | 'USD';
  bankName?: string;
  accountNumber?: string;
  accountName?: string;
  tierId?: string;
  extraSlots?: number;
  is2FAEnabled?: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface BackendOwnerSession {
  userId: string;
  fullName: string;
  email: string;
  phone: string;
  countryCode?: string;
  role: string;
  idMethod: 'NIN' | 'PASSPORT';
  idNumber: string;
  orgName?: string;
  stateRegion?: string;
  currency?: 'NGN' | 'USD';
  bankName?: string;
  accountNumber?: string;
  accountName?: string;
  tierId?: string;
  extraSlots?: number;
  is2FAEnabled?: boolean;
  signedInAt: string;
}

export interface BackendContractorAccount {
  id: string;
  companyName: string;
  rcNumber: string;
  directorName: string;
  email: string;
  role: 'Director' | 'Site Manager' | 'Office Coordinator' | 'Crew Member';
  phone?: string;
  status?: 'ACTIVE' | 'SUSPENDED';
  planId?: string;
  planName?: string;
}

export interface BackendProposedPlanStage {
  order: number;
  title: string;
  evidence: string;
  weightPercent?: number;
}

export interface BackendProposedPlanPayload {
  planId: string;
  presetName: string;
  category: string;
  typicalDuration: string;
  description: string;
  proposedBudget: string;
  companyName: string;
  directorName?: string;
  sentAt?: string;
  stages: BackendProposedPlanStage[];
}

export interface BackendNegotiationMessage {
  id: string;
  sender: 'owner' | 'company';
  senderName: string;
  text: string;
  timestamp: string;
}

export interface BackendProjectRequest {
  id: string;
  direction: 'company_to_owner' | 'owner_to_company';
  companyId?: string;
  companyName: string;
  directorName?: string;
  ownerId?: string;
  ownerName?: string;
  ownerEmail?: string;
  ownerIdentifier?: string;
  identifierType?: 'email' | 'phone';
  title: string;
  category: string;
  location: string;
  budget?: string;
  estimatedBudget?: string;
  proposedBudget?: string;
  notes?: string;
  description?: string;
  status: string;
  sentAt?: string;
  dateSubmitted?: string;
  contractorNotes?: string;
  contractorResponseDate?: string;
  planId?: string;
  projectId?: string;
  milestonesCount?: number;
  proposedPlan?: BackendProposedPlanPayload;
  negotiationMessages?: BackendNegotiationMessage[];
  createdAt?: string;
  updatedAt?: string;
}

export interface BackendProject {
  id: string;
  jobId: string;
  title: string;
  category: 'Residential' | 'Commercial' | 'Waterfront' | 'Hospitality';
  location: string;
  specs: string;
  status: 'In progress' | 'Inspection pending' | 'Final sign-off' | 'Substructure' | 'Completed';
  milestonesCount: number;
  milestonesTotal: number;
  progressPercent: number;
  escrowAmount: string;
  contractor: {
    name: string;
    rating: string;
    assignedRep: string;
  };
  currentScope: string;
  stageSubtitle: string;
  snippetLines: string[];
  lastUpdated: string;
  ownerId?: string;
  ownerName?: string;
  companyId?: string;
  companyName?: string;
  requestId?: string;
  planId?: string;
  proposedStages?: BackendProposedPlanStage[];
  createdAt?: string;
  updatedAt?: string;
}

export interface BackendNotification {
  id: string;
  recipientType?: 'owner' | 'company';
  recipientId?: string;
  recipientEmail?: string;
  recipientCompanyName?: string;
  category: 'inspection' | 'escrow' | 'site' | 'receipt' | 'stage' | 'request';
  projectTitle: string;
  title: string;
  description: string;
  timestamp: string;
  isUnread: boolean;
  linkUrl?: string;
  href?: string;
  createdAt?: string;
}

export interface BackendChatMessage {
  id: string;
  sender: 'owner' | 'contractor';
  senderName: string;
  text: string;
  timestamp: string;
  status?: 'sent' | 'delivered' | 'read';
}

export interface BackendConversationThread {
  id: string;
  projectId: string;
  projectTitle: string;
  ownerId?: string;
  companyId?: string;
  ownerName: string;
  ownerPhone?: string;
  contractorName: string;
  contractorRole?: string;
  contractorCompany: string;
  contractorPhone?: string;
  avatar?: string;
  isOnline?: boolean;
  lastMessage: string;
  lastMessageTime: string;
  ownerUnreadCount: number;
  contractorUnreadCount: number;
  messages: BackendChatMessage[];
}

export interface BackendOwnerStage {
  id: string;
  stageNumber: number;
  title: string;
  category?: string;
  description: string;
  weightPercent: number;
  trancheAmount: number;
  status: 'Scheduled' | 'In Progress' | 'Ready for Review' | 'Approved' | 'Fix Requested';
  ballInCourt?: string;
  startDate?: string;
  targetEndDate?: string;
  checklist: Array<{
    id: string;
    label: string;
    isPassed: boolean;
    notes?: string;
  }>;
  proofMedia: Array<{
    id: string;
    type: 'photo' | 'video';
    title: string;
    url: string;
    gpsLocation?: string;
    gpsCoordinates?: string;
    withinSite?: boolean;
    timestamp: string;
    uploadedBy?: string;
  }>;
  comments: Array<{
    id: string;
    authorName: string;
    authorRole: string;
    text: string;
    timestamp: string;
    isClient?: boolean;
  }>;
  issues?: any[];
}

export interface BackendOwnerTranche {
  id: string;
  trancheNumber: number;
  title: string;
  stageLinked: string;
  amount: number;
  status: string;
  dueDate?: string;
  paidDate?: string;
  bankSessionId?: string;
  paymentMethod?: string;
  contractorConfirmed?: boolean;
  contractorConfirmedDate?: string;
  notes?: string;
}

export interface BackendPaymentRecord {
  id: string;
  reference: string;
  purpose:
    | 'owner_plan'
    | 'owner_extra_slots'
    | 'company_plan'
    | 'company_extra_slots'
    | 'escrow_deposit'
    | 'stage_payout';
  email: string;
  amountNaira: number;
  status: 'PENDING' | 'SUCCESS' | 'FAILED' | 'TRANSFERRED';
  channel?: string;
  metadata: Record<string, any>;
  createdAt: string;
  verifiedAt?: string;
}

/* ─────────────────────────── HTTP CORE ─────────────────────────── */

async function apiFetch<T = any>(
  path: string,
  options?: RequestInit & { timeoutMs?: number }
): Promise<{ ok: boolean; status: number; data: T | null; error?: string }> {
  const baseUrl = getApiBaseUrl();
  const url = `${baseUrl}${path.startsWith('/') ? path : `/${path}`}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options?.timeoutMs ?? 8000);

  try {
    const res = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(options?.headers || {}),
      },
    });
    const text = await res.text();
    let json: any = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }

    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        data: json,
        error: json?.error || `Server responded with status ${res.status}`,
      };
    }

    return { ok: true, status: res.status, data: json };
  } catch (err: any) {
    const aborted = err?.name === 'AbortError';
    return {
      ok: false,
      status: 0,
      data: null,
      error: aborted
        ? `Connection timed out reaching ${baseUrl}. Ensure the web server is running on port 3000.`
        : `Could not reach Vantaged server (${baseUrl}). Make sure apps/web is running and your phone is on the same network.`,
    };
  } finally {
    clearTimeout(timeout);
  }
}

export function parseBudgetToNaira(raw?: string): number {
  if (!raw) return 150000000;
  const firstSegment = String(raw).split('-')[0] || raw;
  const upper = firstSegment.toUpperCase();
  const numMatch = upper.replace(/,/g, '').match(/(\d+(?:\.\d+)?)/);
  if (!numMatch) return 150000000;
  const base = parseFloat(numMatch[1]);
  if (Number.isNaN(base) || base <= 0) return 150000000;
  if (upper.includes('B')) return Math.round(base * 1_000_000_000);
  if (upper.includes('M')) return Math.round(base * 1_000_000);
  if (upper.includes('K')) return Math.round(base * 1_000);
  return Math.round(base);
}

export function accountToSession(account: BackendOwnerAccount): BackendOwnerSession {
  return {
    userId: account.id,
    fullName: account.fullName,
    email: account.email,
    phone: account.phone || '',
    countryCode: account.countryCode || '+234',
    role: account.role || 'Owner Admin',
    idMethod: account.idMethod || 'NIN',
    idNumber: account.idNumber || '',
    orgName: account.orgName,
    stateRegion: account.stateRegion,
    currency: account.currency,
    bankName: account.bankName,
    accountNumber: account.accountNumber,
    accountName: account.accountName,
    tierId: account.tierId || 'owner-private',
    extraSlots: typeof account.extraSlots === 'number' ? account.extraSlots : 0,
    is2FAEnabled: account.is2FAEnabled ?? true,
    signedInAt: new Date().toISOString(),
  };
}

/* ─────────────────────────── OWNER AUTH API ─────────────────────────── */

export async function signUpOwnerApi(input: {
  fullName: string;
  email: string;
  password: string;
  phone?: string;
  countryCode?: string;
  role?: string;
  idMethod?: 'NIN' | 'PASSPORT';
  idNumber?: string;
}): Promise<{ ok: true; account: BackendOwnerAccount } | { ok: false; error: string }> {
  const res = await apiFetch<{ success: boolean; data?: BackendOwnerAccount; error?: string }>(
    '/api/auth/owners',
    {
      method: 'POST',
      body: JSON.stringify({
        action: 'signup',
        fullName: input.fullName,
        email: input.email,
        password: input.password,
        phone: input.phone || '',
        countryCode: input.countryCode || '+234',
        role: input.role || 'Owner Admin',
        idMethod: input.idMethod || 'NIN',
        idNumber: input.idNumber || '',
      }),
    }
  );
  if (!res.ok || !res.data?.success || !res.data.data) {
    return { ok: false, error: res.error || res.data?.error || 'Failed to create account.' };
  }
  return { ok: true, account: res.data.data };
}

export async function signInOwnerApi(
  email: string,
  password: string
): Promise<{ ok: true; account: BackendOwnerAccount } | { ok: false; error: string }> {
  const res = await apiFetch<{ success: boolean; data?: BackendOwnerAccount; error?: string }>(
    '/api/auth/owners',
    {
      method: 'POST',
      body: JSON.stringify({ action: 'signin', email, password }),
    }
  );
  if (!res.ok || !res.data?.success || !res.data.data) {
    return { ok: false, error: res.error || res.data?.error || 'Invalid email or password.' };
  }
  return { ok: true, account: res.data.data };
}

export async function signInOwnerGoogleApi(
  email: string
): Promise<{ ok: true; account: BackendOwnerAccount } | { ok: false; error: string }> {
  const res = await apiFetch<{ success: boolean; data?: BackendOwnerAccount; error?: string }>(
    '/api/auth/owners',
    {
      method: 'POST',
      body: JSON.stringify({ action: 'google', email }),
    }
  );
  if (!res.ok || !res.data?.success || !res.data.data) {
    return {
      ok: false,
      error:
        res.error ||
        res.data?.error ||
        `No registered Vantaged Owner account found for ${email}. Please sign up first.`,
    };
  }
  return { ok: true, account: res.data.data };
}

export async function fetchOwnerAccountApi(
  identifier: string
): Promise<BackendOwnerAccount | null> {
  const res = await apiFetch<{ success: boolean; data?: BackendOwnerAccount | null }>(
    `/api/auth/owners?identifier=${encodeURIComponent(identifier)}`
  );
  return res.ok && res.data?.success ? res.data.data ?? null : null;
}

export async function updateOwnerAccountApi(payload: {
  id?: string;
  email?: string;
  fullName?: string;
  newEmail?: string;
  phone?: string;
  countryCode?: string;
  role?: string;
  orgName?: string;
  stateRegion?: string;
  currency?: 'NGN' | 'USD';
  bankName?: string;
  accountNumber?: string;
  accountName?: string;
  tierId?: string;
  extraSlots?: number;
  addExtraSlots?: number;
  is2FAEnabled?: boolean;
  currentPassword?: string;
  newPassword?: string;
}): Promise<{ ok: true; account: BackendOwnerAccount } | { ok: false; error: string }> {
  const res = await apiFetch<{ success: boolean; data?: BackendOwnerAccount; error?: string }>(
    '/api/auth/owners',
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }
  );
  if (!res.ok || !res.data?.success || !res.data.data) {
    return { ok: false, error: res.error || res.data?.error || 'Failed to update account.' };
  }
  return { ok: true, account: res.data.data };
}

/* ─────────────────────────── DATA FETCH & MUTATIONS ─────────────────────────── */

export async function checkBackendHealthApi(): Promise<boolean> {
  const res = await apiFetch('/api/contractor-accounts', { timeoutMs: 4000 });
  return res.ok;
}

export async function fetchVerifiedCompaniesApi(): Promise<BackendContractorAccount[]> {
  const res = await apiFetch<{ success: boolean; data?: BackendContractorAccount[] }>(
    '/api/contractor-accounts'
  );
  if (!res.ok || !res.data?.success || !Array.isArray(res.data.data)) return [];
  return res.data.data.filter(
    (acc) => acc.role === 'Director' && acc.status !== 'SUSPENDED'
  );
}

export async function fetchOwnerProjectsApi(ownerId: string): Promise<BackendProject[]> {
  const res = await apiFetch<{ success: boolean; data?: BackendProject[] }>(
    `/api/projects?ownerId=${encodeURIComponent(ownerId)}`
  );
  return res.ok && res.data?.success && Array.isArray(res.data.data) ? res.data.data : [];
}

export async function upsertProjectApi(project: BackendProject): Promise<boolean> {
  const res = await apiFetch('/api/projects', {
    method: 'POST',
    body: JSON.stringify(project),
  });
  return res.ok;
}

export async function patchProjectApi(
  id: string,
  updates: Partial<BackendProject>
): Promise<boolean> {
  const res = await apiFetch('/api/projects', {
    method: 'PATCH',
    body: JSON.stringify({ id, ...updates }),
  });
  return res.ok;
}

export async function fetchProjectRequestsApi(params: {
  direction: 'company_to_owner' | 'owner_to_company';
  ownerId?: string;
  ownerIdentifier?: string;
}): Promise<BackendProjectRequest[]> {
  const qs = new URLSearchParams({ direction: params.direction });
  if (params.ownerId) qs.set('ownerId', params.ownerId);
  if (params.ownerIdentifier) qs.set('ownerIdentifier', params.ownerIdentifier);
  const res = await apiFetch<{ success: boolean; data?: BackendProjectRequest[] }>(
    `/api/project-requests?${qs.toString()}`
  );
  return res.ok && res.data?.success && Array.isArray(res.data.data) ? res.data.data : [];
}

export async function createProjectRequestApi(
  payload: Partial<BackendProjectRequest>
): Promise<BackendProjectRequest | null> {
  const res = await apiFetch<{ success: boolean; data?: BackendProjectRequest }>(
    '/api/project-requests',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
  return res.ok && res.data?.success ? res.data.data ?? null : null;
}

export async function patchProjectRequestApi(payload: {
  id?: string;
  planId?: string;
  upsert?: boolean;
  status?: string;
  projectId?: string;
  appendMessage?: {
    id?: string;
    sender: 'owner' | 'company';
    senderName: string;
    text: string;
    timestamp?: string;
  };
  [key: string]: any;
}): Promise<BackendProjectRequest | null> {
  const res = await apiFetch<{ success: boolean; data?: BackendProjectRequest }>(
    '/api/project-requests',
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }
  );
  return res.ok && res.data?.success ? res.data.data ?? null : null;
}

export async function fetchProjectStateApi(): Promise<Record<string, any>> {
  const res = await apiFetch<{ success: boolean; data?: Record<string, any> }>(
    '/api/project-state'
  );
  return res.ok && res.data?.success && res.data.data ? res.data.data : {};
}

export async function putProjectStateApi(entries: Record<string, any>): Promise<boolean> {
  const res = await apiFetch('/api/project-state', {
    method: 'PUT',
    body: JSON.stringify({ entries }),
  });
  return res.ok;
}

export async function fetchOwnerNotificationsApi(params: {
  ownerId: string;
  email: string;
}): Promise<BackendNotification[]> {
  const qs = new URLSearchParams({
    recipientType: 'owner',
    recipientId: params.ownerId,
    recipientEmail: params.email,
  });
  const res = await apiFetch<{ success: boolean; data?: BackendNotification[] }>(
    `/api/notifications?${qs.toString()}`
  );
  return res.ok && res.data?.success && Array.isArray(res.data.data) ? res.data.data : [];
}

export async function pushNotificationApi(
  payload: Omit<BackendNotification, 'id' | 'timestamp' | 'isUnread'> & {
    id?: string;
    timestamp?: string;
    isUnread?: boolean;
  }
): Promise<boolean> {
  const res = await apiFetch('/api/notifications', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.ok;
}

export async function markOwnerNotificationsReadApi(params: {
  ownerId: string;
  email: string;
  ids?: string[];
}): Promise<boolean> {
  const res = await apiFetch('/api/notifications', {
    method: 'PATCH',
    body: JSON.stringify({
      recipientType: 'owner',
      recipientId: params.ownerId,
      recipientEmail: params.email,
      ...(params.ids && params.ids.length > 0 ? { ids: params.ids } : { markAllRead: true }),
    }),
  });
  return res.ok;
}

export async function deleteNotificationApi(id: string): Promise<boolean> {
  const res = await apiFetch(`/api/notifications?id=${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  return res.ok;
}

export async function fetchOwnerConversationsApi(
  ownerId: string
): Promise<BackendConversationThread[]> {
  const res = await apiFetch<{ success: boolean; data?: BackendConversationThread[] }>(
    `/api/conversations?ownerId=${encodeURIComponent(ownerId)}`
  );
  return res.ok && res.data?.success && Array.isArray(res.data.data) ? res.data.data : [];
}

export async function ensureConversationApi(
  thread: BackendConversationThread
): Promise<BackendConversationThread | null> {
  const res = await apiFetch<{ success: boolean; data?: BackendConversationThread }>(
    '/api/conversations',
    {
      method: 'POST',
      body: JSON.stringify(thread),
    }
  );
  return res.ok && res.data?.success ? res.data.data ?? null : null;
}

export async function sendConversationMessageApi(params: {
  conversationId: string;
  sender: 'owner' | 'contractor';
  senderName: string;
  text: string;
  companyId?: string;
  companyName?: string;
  projectId?: string;
  projectTitle?: string;
}): Promise<BackendConversationThread | null> {
  const res = await apiFetch<{ success: boolean; data?: BackendConversationThread }>(
    '/api/conversations',
    {
      method: 'POST',
      body: JSON.stringify({
        action: 'append_message',
        conversationId: params.conversationId,
        sender: params.sender,
        senderName: params.senderName,
        text: params.text.trim(),
      }),
    }
  );

  if (params.sender === 'owner') {
    await pushNotificationApi({
      recipientType: 'company',
      recipientId: params.companyId,
      recipientCompanyName: params.companyName,
      category: 'site',
      projectTitle: params.projectTitle || 'Project Chat',
      title: `New message from ${params.senderName}`,
      description: params.text.trim().slice(0, 120),
      href: params.projectId ? `/contractor/projects/${params.projectId}` : '/contractor/projects',
    });
  }

  return res.ok && res.data?.success ? res.data.data ?? null : null;
}

export async function markConversationReadApi(
  conversationId: string,
  viewer: 'owner' | 'contractor' = 'owner'
): Promise<boolean> {
  const res = await apiFetch('/api/conversations', {
    method: 'PATCH',
    body: JSON.stringify({ conversationId, viewer }),
  });
  return res.ok;
}

export async function fetchOwnerPaymentsApi(params: {
  ownerId: string;
  email: string;
}): Promise<BackendPaymentRecord[]> {
  const qs = new URLSearchParams({
    ownerId: params.ownerId,
    email: params.email,
  });
  const res = await apiFetch<{ success: boolean; data?: BackendPaymentRecord[] }>(
    `/api/payments?${qs.toString()}`
  );
  return res.ok && res.data?.success && Array.isArray(res.data.data) ? res.data.data : [];
}

export async function recordPaymentApi(payload: {
  reference?: string;
  purpose: BackendPaymentRecord['purpose'];
  email: string;
  amountNaira: number;
  channel?: string;
  metadata?: Record<string, any>;
}): Promise<BackendPaymentRecord | null> {
  const res = await apiFetch<{ success: boolean; data?: BackendPaymentRecord }>(
    '/api/payments',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
  return res.ok && res.data?.success ? res.data.data ?? null : null;
}

export async function triggerStagePayoutApi(payload: {
  projectId: string;
  stageTitle: string;
  amountNaira: number;
}): Promise<boolean> {
  const res = await apiFetch('/api/paystack/payout', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.ok;
}

export interface BackendShareLink {
  id: string;
  token: string;
  url: string;
  ownerId?: string;
  projectId: string;
  projectTitle: string;
  projectLocation: string;
  expiresInMinutes: number | null;
  expiresAt: string | null;
  expiryLabel: string;
  recipientEmail?: string;
  viewsCount: number;
  activeViewersCount: number;
  lastViewedAt?: string | null;
  isRevoked: boolean;
  isExpired: boolean;
  status: 'active' | 'revoked' | 'expired';
  isDemo?: boolean;
  createdAt: string;
}

export async function fetchShareLinksApi(ownerId?: string): Promise<BackendShareLink[]> {
  const qs = ownerId ? `?ownerId=${encodeURIComponent(ownerId)}` : '';
  const res = await apiFetch<{ success: boolean; data?: BackendShareLink[] }>(
    `/api/share-links${qs}`
  );
  return res.ok && res.data?.success && Array.isArray(res.data.data) ? res.data.data : [];
}

export async function createShareLinkApi(payload: {
  ownerId?: string;
  projectId: string;
  projectTitle: string;
  projectLocation?: string;
  expiresInMinutes: number | null;
  recipientEmail?: string;
  isDemo?: boolean;
}): Promise<BackendShareLink | null> {
  const res = await apiFetch<{ success: boolean; data?: BackendShareLink }>('/api/share-links', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.ok && res.data?.success && res.data.data ? res.data.data : null;
}

export async function revokeShareLinkApi(id: string): Promise<boolean> {
  const res = await apiFetch('/api/share-links', {
    method: 'PATCH',
    body: JSON.stringify({ id, isRevoked: true }),
  });
  return res.ok;
}

/* ─────────────────────────── CROSS-PORTAL WORKSPACE BUILDERS ─────────────────────────── */

/**
 * Mirrors apps/web/shared/vantagedSyncBridge.ts -> initializeFreshProjectWorkspace
 * so projects activated from Mobile initialize identically on Web Owner & Company Dashboards.
 */
export async function initializeFreshProjectWorkspaceApi(params: {
  projectId: string;
  title: string;
  location: string;
  category: string;
  contractValue: number;
  ownerName: string;
  ownerEmail?: string;
  ownerPhone?: string;
  ownerId?: string;
  companyId?: string;
  companyName: string;
  directorName: string;
  directorEmail?: string;
  typicalDuration?: string;
  stages?: BackendProposedPlanStage[];
}): Promise<Record<string, any>> {
  const canonicalId = params.projectId;
  const rawStages =
    params.stages && params.stages.length > 0
      ? params.stages
      : [
          {
            order: 1,
            title: 'Site Mobilization & Substructure',
            evidence: 'Survey setting-out pegs, excavation log, blinding & rebar photos',
          },
          {
            order: 2,
            title: 'Superstructure Frame & Blockwork',
            evidence: 'Column formwork, lintels, concrete cube strength test certificates',
          },
          {
            order: 3,
            title: 'Roofing, MEP Rough-in & Plastering',
            evidence: 'Roof watertightness check, plumbing pressure test, wall screeding',
          },
          {
            order: 4,
            title: 'Architectural Finishes & Handover',
            evidence: 'Tiling inspection, fixtures check, client snagging sign-off',
          },
        ];

  const count = rawStages.length;
  const baseWeight = Math.floor(100 / count);
  const remainder = 100 - baseWeight * count;
  const baseBps = Math.floor(10000 / count);
  const remainderBps = 10000 - baseBps * count;

  const ownerStages: BackendOwnerStage[] = rawStages.map((stg, idx) => {
    const order = stg.order || idx + 1;
    const weightPercent =
      typeof stg.weightPercent === 'number' && stg.weightPercent > 0
        ? stg.weightPercent
        : idx === count - 1
        ? baseWeight + remainder
        : baseWeight;
    const trancheAmount = Math.round((params.contractValue * weightPercent) / 100);
    const cleanTitle = stg.title.replace(/^Stage\s+\d+:\s*/i, '');
    return {
      id: `stg-${order}`,
      stageNumber: order,
      title: cleanTitle,
      category: params.category || 'Construction',
      description: stg.evidence || 'Geofenced site photos and inspection checklist.',
      weightPercent,
      trancheAmount,
      status: idx === 0 ? 'In Progress' : 'Scheduled',
      ballInCourt: idx === 0 ? 'Contractor' : 'Scheduled',
      startDate: idx === 0 ? 'Ready to begin' : `Stage ${order}`,
      targetEndDate: params.typicalDuration || 'Per Schedule',
      checklist: [
        {
          id: `chk-${order}-1`,
          label: stg.evidence || `Complete ${cleanTitle} and upload verified site proof`,
          isPassed: false,
        },
      ],
      proofMedia: [],
      comments: [],
      issues: [],
    };
  });

  const contractorStages = ownerStages.map((os, idx) => {
    const weightBps = idx === count - 1 ? baseBps + remainderBps : baseBps;
    return {
      id: os.id,
      order: os.stageNumber,
      title: `Stage ${os.stageNumber}: ${os.title}`,
      summary: os.description,
      weightBps,
      trancheAmount: os.trancheAmount,
      status: idx === 0 ? 'In Progress' : 'Scheduled',
      dueDate: os.targetEndDate,
      checklist: os.checklist.map((c) => ({
        id: c.id,
        label: c.label,
        requiredProof: 'Min 3 GPS Photos',
        isCompleted: false,
      })),
      proofItems: [],
      comments: [],
    };
  });

  const ownerTranches: BackendOwnerTranche[] = [
    ...ownerStages.map((os) => ({
      id: `trx-${os.stageNumber}`,
      trancheNumber: os.stageNumber,
      title: `Stage ${os.stageNumber}: ${os.title}`,
      stageLinked: `Stage ${os.stageNumber}: ${os.title}`,
      amount: os.trancheAmount,
      status: 'Scheduled',
      dueDate: `Due upon approval of Stage ${os.stageNumber}`,
      paymentMethod: 'Vantaged Secure Escrow',
      contractorConfirmed: false,
      notes: 'Scheduled milestone payment — released only after you inspect and approve this stage.',
    })),
    {
      id: 'trx-retention',
      trancheNumber: ownerStages.length + 1,
      title: '5% Final Quality Guarantee Hold',
      stageLinked: 'Final Handover',
      amount: Math.round(params.contractValue * 0.05),
      status: 'Scheduled',
      dueDate: 'Held until final handover warranty passes',
      paymentMethod: 'Vantaged Secure Escrow',
      contractorConfirmed: false,
      notes: '5% retention protection held safely until handover defects check.',
    },
  ];

  const contractorTranches = contractorStages.map((cs) => {
    const retainageAmount = Math.round(cs.trancheAmount * 0.05);
    return {
      id: `ctr-${cs.order}`,
      reference: `ESC-${canonicalId.slice(-4).toUpperCase()}-0${cs.order}`,
      stageTitle: cs.title,
      grossAmount: cs.trancheAmount,
      retainageAmount,
      netPayout: cs.trancheAmount - retainageAmount,
      status: 'Upcoming',
    };
  });

  const initialTeam = [
    {
      id: `crew-dir-${Date.now()}`,
      name: params.directorName || 'Project Director',
      role: 'Director',
      phone: 'Verified Company Director',
      email: params.directorEmail || 'director@vantaged.ng',
      location: params.location || 'Lagos, Nigeria',
      assigned: true,
      points: 0,
    },
  ];

  const entries: Record<string, any> = {
    [`vantaged_stages_${canonicalId}`]: ownerStages,
    [`vantaged_cproj_stages_${canonicalId}`]: contractorStages,
    [`vantaged_tranches_${canonicalId}`]: ownerTranches,
    [`vantaged_cproj_tranches_${canonicalId}`]: contractorTranches,
    [`vantaged_disputes_${canonicalId}`]: [],
    [`vantaged_cproj_issues_${canonicalId}`]: [],
    [`vantaged_cr_${canonicalId}`]: [],
    [`vantaged_cproj_variations_${canonicalId}`]: [],
    [`vantaged_cproj_team_${canonicalId}`]: initialTeam,
    [`vantaged_team_${canonicalId}`]: initialTeam,
  };

  await putProjectStateApi(entries);
  return entries;
}
