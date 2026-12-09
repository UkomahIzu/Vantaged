import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, Platform, useColorScheme } from 'react-native';

import {
  getStoredItem,
  getStoredJSON,
  removeStoredItem,
  setStoredItem,
  setStoredJSON,
} from '@/lib/mobileStorage';
import {
  KEY_OWNER_SESSION,
  accountToSession,
  checkBackendHealthApi,
  createProjectRequestApi,
  createShareLinkApi,
  deleteNotificationApi,
  ensureConversationApi,
  fetchOwnerAccountApi,
  fetchOwnerConversationsApi,
  fetchOwnerNotificationsApi,
  fetchOwnerPaymentsApi,
  fetchOwnerProjectsApi,
  fetchProjectRequestsApi,
  fetchProjectStateApi,
  fetchShareLinksApi,
  fetchVerifiedCompaniesApi,
  getApiBaseUrl,
  hydrateApiBaseUrlOverride,
  initializeFreshProjectWorkspaceApi,
  markConversationReadApi,
  markOwnerNotificationsReadApi,
  parseBudgetToNaira,
  patchProjectApi,
  patchProjectRequestApi,
  pushNotificationApi,
  putProjectStateApi,
  recordPaymentApi,
  revokeShareLinkApi,
  saveApiBaseUrlOverride,
  sendConversationMessageApi,
  signInOwnerApi,
  signInOwnerGoogleApi,
  signUpOwnerApi,
  triggerStagePayoutApi,
  updateOwnerAccountApi,
  upsertProjectApi,
  type BackendConversationThread,
  type BackendNotification,
  type BackendOwnerSession,
  type BackendOwnerStage,
  type BackendPaymentRecord,
  type BackendProject,
  type BackendProjectRequest,
  type BackendShareLink,
} from '@/lib/vantagedApi';
import type {
  OwnerFolderProjectItem,
  OwnerMobileClientRepItem,
  OwnerMobileCompanyItem,
  OwnerMobileInspectionTicket,
} from '../data/ownerDashboardData';

export type OwnerThemeMode = 'light' | 'dark';

export interface OwnerMobileUser {
  userId?: string;
  fullName: string;
  firstName: string;
  email: string;
  phone: string;
  role: string;
  idMethod: 'NIN' | 'PASSPORT';
  idNumber: string;
  orgName: string;
  stateRegion: string;
  currency: 'NGN' | 'USD';
  bankName: string;
  accountNumber: string;
  accountName: string;
  tierId: 'owner-private' | 'owner-portfolio' | 'owner-estate';
  extraSlots: number;
  is2FAEnabled: boolean;
}

export interface MobileShareLinkRecord {
  id: string;
  token?: string;
  projectId: string;
  projectTitle: string;
  projectLocation?: string;
  url: string;
  expiresAt?: string | null;
  expiryLabel: string;
  recipientEmail?: string;
  views: number;
  activeViewersCount?: number;
  revoked: boolean;
  isExpired?: boolean;
  createdAt?: string;
}

export interface OwnerNotificationPrefs {
  pushMilestones: boolean;
  emailMilestones: boolean;
  pushEscrow: boolean;
  emailEscrow: boolean;
  smsEscrow: boolean;
  dailyDigest: boolean;
  quietHours: boolean;
}

export interface OwnerCapacityInfo {
  tierId: 'owner-private' | 'owner-portfolio' | 'owner-estate';
  tierName: string;
  baseSlots: number;
  extraSlots: number;
  totalSlots: number;
  usedSlots: number;
  remainingSlots: number;
  canAddProject: boolean;
}

export interface OwnerThemePalette {
  mode: OwnerThemeMode;
  canvasBg: string;
  surface: string;
  surfaceSubtle: string;
  border: string;
  borderSubtle: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  brandOrange: string;
  brandPrimaryBtn: string;
  brandSoftBg: string;
  brandSoftBorder: string;
  brandSoftText: string;
  greenBg: string;
  greenBorder: string;
  greenText: string;
  greenAccent: string;
  indigoSoftBg: string;
  indigoSoftBorder: string;
  indigoSoftText: string;
  drawerBackdrop: string;
}

export const LIGHT_PALETTE: OwnerThemePalette = {
  mode: 'light',
  canvasBg: '#F7F7FA',
  surface: '#FFFFFF',
  surfaceSubtle: '#F7F7FA',
  border: '#E2E0EC',
  borderSubtle: '#EFEEF5',
  textPrimary: '#261A66',
  textSecondary: '#5E5A7D',
  textMuted: '#7C7894',
  brandOrange: '#EF5F18',
  brandPrimaryBtn: '#B33C08',
  brandSoftBg: '#FFF4EE',
  brandSoftBorder: '#FDCAA9',
  brandSoftText: '#B33C08',
  greenBg: '#E9F6EC',
  greenBorder: '#A3D9B1',
  greenText: '#1F6B3E',
  greenAccent: '#2E9E57',
  indigoSoftBg: '#F4F3FC',
  indigoSoftBorder: '#D7D3F3',
  indigoSoftText: '#43379A',
  drawerBackdrop: 'rgba(20, 11, 59, 0.50)',
};

export const DARK_PALETTE: OwnerThemePalette = {
  mode: 'dark',
  canvasBg: '#12101F',
  surface: '#18123F',
  surfaceSubtle: '#211A4D',
  border: '#2C2460',
  borderSubtle: '#261E56',
  textPrimary: '#F4F3FC',
  textSecondary: '#B8B1E9',
  textMuted: '#918ADA',
  brandOrange: '#EF5F18',
  brandPrimaryBtn: '#D84C0B',
  brandSoftBg: 'rgba(239, 95, 24, 0.16)',
  brandSoftBorder: 'rgba(239, 95, 24, 0.38)',
  brandSoftText: '#F6803F',
  greenBg: 'rgba(46, 158, 87, 0.16)',
  greenBorder: 'rgba(82, 184, 116, 0.35)',
  greenText: '#6ED494',
  greenAccent: '#2E9E57',
  indigoSoftBg: 'rgba(145, 138, 218, 0.15)',
  indigoSoftBorder: 'rgba(145, 138, 218, 0.35)',
  indigoSoftText: '#C9C4F5',
  drawerBackdrop: 'rgba(8, 5, 24, 0.70)',
};

export function fontStyle(
  weight: 'regular' | 'medium' | 'semibold' | 'bold' | 'extrabold' = 'regular'
) {
  const familyMap = {
    regular: Platform.select({
      ios: 'Outfit-Regular',
      android: 'Outfit-Regular',
      default: 'Outfit, sans-serif',
    }),
    medium: Platform.select({
      ios: 'Outfit-Medium',
      android: 'Outfit-Medium',
      default: 'Outfit, sans-serif',
    }),
    semibold: Platform.select({
      ios: 'Outfit-SemiBold',
      android: 'Outfit-SemiBold',
      default: 'Outfit, sans-serif',
    }),
    bold: Platform.select({
      ios: 'Outfit-Bold',
      android: 'Outfit-Bold',
      default: 'Outfit, sans-serif',
    }),
    extrabold: Platform.select({
      ios: 'Outfit-ExtraBold',
      android: 'Outfit-ExtraBold',
      default: 'Outfit, sans-serif',
    }),
  } as const;

  const webWeightMap = {
    regular: '400',
    medium: '500',
    semibold: '600',
    bold: '700',
    extrabold: '800',
  } as const;

  return {
    fontFamily: familyMap[weight],
    ...(Platform.OS === 'web' ? { fontWeight: webWeightMap[weight] } : {}),
    includeFontPadding: false,
  };
}

const DEFAULT_NOTIFICATION_PREFS: OwnerNotificationPrefs = {
  pushMilestones: true,
  emailMilestones: true,
  pushEscrow: true,
  emailEscrow: true,
  smsEscrow: true,
  dailyDigest: true,
  quietHours: true,
};

const DEFAULT_USER: OwnerMobileUser = {
  fullName: 'Property Owner',
  firstName: 'Owner',
  email: '',
  phone: '',
  role: 'Owner Admin',
  idMethod: 'NIN',
  idNumber: '',
  orgName: '',
  stateRegion: 'Lagos State, Nigeria',
  currency: 'NGN',
  bankName: 'Guaranty Trust Bank (GTBank)',
  accountNumber: '',
  accountName: '',
  tierId: 'owner-private',
  extraSlots: 0,
  is2FAEnabled: true,
};

function sessionToUser(session: BackendOwnerSession): OwnerMobileUser {
  const fullName = session.fullName?.trim() || 'Property Owner';
  const firstName = fullName.split(/\s+/)[0] || 'Owner';
  const tierId: OwnerMobileUser['tierId'] =
    session.tierId === 'owner-estate'
      ? 'owner-estate'
      : session.tierId === 'owner-portfolio'
      ? 'owner-portfolio'
      : 'owner-private';
  return {
    userId: session.userId,
    fullName,
    firstName,
    email: session.email || '',
    phone: session.phone || '',
    role: session.role || 'Owner Admin',
    idMethod: session.idMethod || 'NIN',
    idNumber: session.idNumber || '',
    orgName: session.orgName || '',
    stateRegion: session.stateRegion || 'Lagos State, Nigeria',
    currency: session.currency === 'USD' ? 'USD' : 'NGN',
    bankName: session.bankName || 'Guaranty Trust Bank (GTBank)',
    accountNumber: session.accountNumber || '',
    accountName: session.accountName || session.orgName || fullName,
    tierId,
    extraSlots: typeof session.extraSlots === 'number' ? session.extraSlots : 0,
    is2FAEnabled: session.is2FAEnabled ?? true,
  };
}

function getTierMeta(tierId: OwnerMobileUser['tierId']): { name: string; baseSlots: number } {
  if (tierId === 'owner-estate') return { name: 'Estate Developer', baseSlots: 10 };
  if (tierId === 'owner-portfolio') return { name: 'Portfolio Investor', baseSlots: 3 };
  return { name: 'Private Owner', baseSlots: 1 };
}

function normalizeProjectCategory(
  raw?: string
): OwnerFolderProjectItem['category'] {
  if (raw === 'Commercial' || raw === 'Industrial') return 'Commercial';
  if (raw === 'Waterfront' || raw === 'Marine & Waterfront') return 'Waterfront';
  if (raw === 'Hospitality') return 'Hospitality';
  return 'Residential';
}

function buildFolderItemFromBackendProject(
  p: BackendProject,
  stages?: BackendOwnerStage[]
): OwnerFolderProjectItem {
  const companyDisplay = p.companyName || p.contractor?.name || 'Verified Builder';
  const directorDisplay = p.contractor?.assignedRep || 'Project Director';

  let milestonesTotal = p.milestonesTotal || p.proposedStages?.length || 4;
  let milestonesCount = p.milestonesCount || 0;
  let progressPercent = p.progressPercent || 0;
  let currentScope = p.currentScope || 'Stage 1: Site Mobilization & Setting Out';
  let stageSubtitle = p.stageSubtitle || 'Stage 1: Ready to begin';
  let status = p.status || 'In progress';

  if (Array.isArray(stages) && stages.length > 0) {
    milestonesTotal = stages.length;
    milestonesCount = stages.filter((s) => s.status === 'Approved').length;
    progressPercent = Math.round((milestonesCount / milestonesTotal) * 100);
    const activeStage =
      stages.find((s) => s.status === 'Ready for Review') ||
      stages.find((s) => s.status === 'In Progress') ||
      stages.find((s) => s.status === 'Fix Requested') ||
      stages.find((s) => s.status === 'Scheduled') ||
      stages[stages.length - 1];
    if (activeStage) {
      currentScope = `Stage ${activeStage.stageNumber}: ${activeStage.title}`;
      stageSubtitle =
        activeStage.status === 'Ready for Review'
          ? `Stage ${activeStage.stageNumber}: Awaiting your approval`
          : activeStage.status === 'Approved' && milestonesCount === milestonesTotal
          ? 'Completed & handed over'
          : `Stage ${activeStage.stageNumber}: ${activeStage.status}`;
    }
    if (milestonesCount === milestonesTotal && milestonesTotal > 0) {
      status = 'Final sign-off';
    } else if (stages.some((s) => s.status === 'Ready for Review')) {
      status = 'Inspection pending';
    } else {
      status = 'In progress';
    }
  }

  return {
    id: p.id,
    jobId: p.jobId || `JOB-${p.id.slice(-4).toUpperCase()}`,
    title: p.title,
    category: normalizeProjectCategory(p.category),
    location: p.location || 'Lagos, Nigeria',
    specs: p.specs || `${milestonesTotal}-Stage Escrow Protected`,
    status,
    milestonesCount,
    milestonesTotal,
    progressPercent,
    escrowAmount: p.escrowAmount || '₦150.0M',
    contractor: {
      name: companyDisplay,
      rating: '4.9 ★ Verified',
      assignedRep: directorDisplay,
    },
    currentScope,
    stageSubtitle,
    snippetLines: [
      `Builder: ${companyDisplay}`,
      `${milestonesCount} of ${milestonesTotal} stages approved`,
      `${p.location || 'Nigeria'}`,
    ],
    lastUpdated: p.lastUpdated || 'Live synced',
  };
}

function buildProposedPlanFolderItem(req: BackendProjectRequest): OwnerFolderProjectItem {
  const planId = req.planId || `prop-${req.id}`;
  const stages = req.proposedPlan?.stages || [];
  const stagesCount = stages.length || req.milestonesCount || 6;
  const budgetLabel =
    req.proposedBudget || req.proposedPlan?.proposedBudget || req.estimatedBudget || '₦150.0M';

  return {
    id: planId,
    jobId: `PROP-${String(req.id).replace(/[^0-9A-Za-z]/g, '').slice(-4).toUpperCase()}`,
    title: req.title,
    category: normalizeProjectCategory(req.category),
    location: req.location || 'Lagos, Nigeria',
    specs: req.proposedPlan?.presetName || `${stagesCount}-Stage Turnkey Plan`,
    status: 'Inspection pending',
    milestonesCount: 0,
    milestonesTotal: stagesCount,
    progressPercent: 100,
    escrowAmount: budgetLabel.includes('Proposed') ? budgetLabel : `${budgetLabel} Proposed`,
    contractor: {
      name: req.companyName || req.proposedPlan?.companyName || 'Verified Builder',
      rating: '4.9 ★',
      assignedRep: req.proposedPlan?.directorName || req.directorName || 'Project Director',
    },
    currentScope:
      req.status === 'Revisions Requested'
        ? 'Revisions requested — discussing terms with builder'
        : 'Proposed building plan ready for your review & agreement',
    stageSubtitle: `${stagesCount} Stages · ${req.proposedPlan?.typicalDuration || '10% Mobilization'}`,
    snippetLines: [
      req.status === 'Revisions Requested' ? 'Revisions Requested' : 'Awaiting Owner Agreement',
      `${stagesCount} milestone stages proposed`,
      req.proposedPlan?.presetName || '5% defect retention included',
    ],
    lastUpdated: req.contractorResponseDate || req.dateSubmitted || 'Just now',
  };
}

/* ─────────────────────────── CONTEXT INTERFACE ─────────────────────────── */

interface OwnerMobileContextValue {
  // User & Auth
  user: OwnerMobileUser;
  session: BackendOwnerSession | null;
  isAuthenticated: boolean;
  isAuthHydrated: boolean;
  setUserProfile: (partial: Partial<OwnerMobileUser>) => void;
  signIn: (
    email: string,
    password: string
  ) => Promise<{ ok: true; session: BackendOwnerSession } | { ok: false; error: string }>;
  signUp: (input: {
    fullName: string;
    email: string;
    password: string;
    phone?: string;
    countryCode?: string;
    idMethod?: 'NIN' | 'PASSPORT';
    idNumber?: string;
  }) => Promise<{ ok: true; session: BackendOwnerSession } | { ok: false; error: string }>;
  signInWithGoogle: (
    email: string
  ) => Promise<{ ok: true; session: BackendOwnerSession } | { ok: false; error: string }>;
  signOut: () => Promise<void>;
  updateOwnerProfile: (updates: {
    fullName?: string;
    newEmail?: string;
    phone?: string;
    orgName?: string;
    stateRegion?: string;
    currency?: 'NGN' | 'USD';
    bankName?: string;
    accountNumber?: string;
    accountName?: string;
    tierId?: 'owner-private' | 'owner-portfolio' | 'owner-estate';
    extraSlots?: number;
    addExtraSlots?: number;
    is2FAEnabled?: boolean;
    currentPassword?: string;
    newPassword?: string;
  }) => Promise<{ ok: true } | { ok: false; error: string }>;

  // Theme & Demo Mode
  isDemoMode: boolean;
  toggleDemoMode: () => void;
  setDemoMode: (val: boolean) => void;
  theme: OwnerThemeMode;
  palette: OwnerThemePalette;
  toggleTheme: () => void;

  // Backend Connection & Sync
  apiBaseUrl: string;
  backendOnline: boolean;
  isSyncing: boolean;
  lastSyncedAt: string | null;
  refreshAllData: () => Promise<void>;
  updateApiBaseUrl: (url: string | null) => Promise<string>;

  // Live Synced Collections
  rawProjects: BackendProject[];
  liveActiveProjects: OwnerFolderProjectItem[];
  liveProposedPlans: OwnerFolderProjectItem[];
  liveContractHistory: OwnerFolderProjectItem[];
  liveBriefs: BackendProjectRequest[];
  liveIncomingRequests: BackendProjectRequest[];
  verifiedCompanies: OwnerMobileCompanyItem[];
  liveNotifications: BackendNotification[];
  liveConversations: BackendConversationThread[];
  projectState: Record<string, any>;
  livePayments: BackendPaymentRecord[];
  liveClientReps: OwnerMobileClientRepItem[];
  liveInspectionTickets: OwnerMobileInspectionTicket[];
  liveShareLinks: MobileShareLinkRecord[];
  notificationPrefs: OwnerNotificationPrefs;
  favoriteCompanyIds: string[];
  capacity: OwnerCapacityInfo;
  unreadNotificationsCount: number;
  stagesAwaitingApprovalCount: number;

  // Cross-Portal Interactive Actions (Owner <-> Company)
  sendProjectBrief: (input: {
    companyId: string;
    companyName: string;
    title: string;
    category: string;
    estimatedBudget: string;
    location: string;
    description: string;
  }) => Promise<{ ok: boolean; brief?: BackendProjectRequest; error?: string }>;
  respondToIncomingRequest: (
    req: BackendProjectRequest,
    decision: 'Accepted' | 'Declined'
  ) => Promise<{ ok: boolean; projectId?: string; error?: string }>;
  acceptProposedPlan: (
    planId: string
  ) => Promise<{ ok: boolean; projectId?: string; error?: string }>;
  sendPlanNegotiationMessage: (params: {
    requestId: string;
    planId?: string;
    text: string;
    markRevisionsRequested?: boolean;
    companyId?: string;
    companyName?: string;
    projectTitle?: string;
  }) => Promise<boolean>;
  approveProjectStage: (
    projectId: string,
    stageId: string
  ) => Promise<{ ok: boolean; error?: string }>;
  requestProjectStageFix: (
    projectId: string,
    stageId: string,
    fixNote: string,
    failedChecklistIds?: string[]
  ) => Promise<{ ok: boolean; error?: string }>;
  addProjectStageComment: (
    projectId: string,
    stageId: string,
    text: string
  ) => Promise<boolean>;
  respondToChangeRequest: (
    projectId: string,
    crId: string,
    decision: 'Approved' | 'Declined',
    note?: string
  ) => Promise<boolean>;
  depositProjectEscrow: (params: {
    projectId: string;
    amountNaira: number;
    method: 'bank_transfer' | 'card';
  }) => Promise<{ ok: boolean; reference?: string; error?: string }>;
  sendChatMessage: (params: {
    projectId: string;
    text: string;
  }) => Promise<boolean>;
  markConversationRead: (conversationId: string) => Promise<void>;
  markNotificationsRead: (ids?: string[]) => Promise<void>;
  deleteNotification: (id: string) => Promise<void>;
  issueStopWorkNotice: (params: {
    projectId: string;
    reason: string;
    notes: string;
  }) => Promise<boolean>;
  saveClientReps: (nextReps: OwnerMobileClientRepItem[]) => Promise<void>;
  saveInspectionTickets: (nextTickets: OwnerMobileInspectionTicket[]) => Promise<void>;
  saveShareLinks: (nextLinks: MobileShareLinkRecord[]) => Promise<void>;
  createLiveShareLink: (input: {
    projectId: string;
    projectTitle: string;
    projectLocation?: string;
    expiresInMinutes: number | null;
    recipientEmail?: string;
  }) => Promise<MobileShareLinkRecord | null>;
  revokeLiveShareLink: (id: string) => Promise<void>;
  saveNotificationPrefs: (prefs: OwnerNotificationPrefs) => Promise<void>;
  toggleFavoriteCompany: (companyId: string) => Promise<void>;
}

const OwnerMobileContext = createContext<OwnerMobileContextValue | null>(null);

const KEY_THEME_MODE = 'vantaged_mobile_theme';
const KEY_DEMO_MODE = 'vantaged_mobile_demo_mode';

export function OwnerMobileProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [session, setSession] = useState<BackendOwnerSession | null>(null);
  const [isAuthHydrated, setIsAuthHydrated] = useState(false);
  const [user, setUser] = useState<OwnerMobileUser>(DEFAULT_USER);
  const [isDemoMode, setIsDemoModeState] = useState<boolean>(false);
  const [themeOverride, setThemeOverride] = useState<OwnerThemeMode | null>('light');

  const [apiBaseUrl, setApiBaseUrl] = useState<string>(getApiBaseUrl());
  const [backendOnline, setBackendOnline] = useState<boolean>(true);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  // Live backend collections
  const [rawProjects, setRawProjects] = useState<BackendProject[]>([]);
  const [liveBriefs, setLiveBriefs] = useState<BackendProjectRequest[]>([]);
  const [liveIncomingRequests, setLiveIncomingRequests] = useState<BackendProjectRequest[]>([]);
  const [rawCompanies, setRawCompanies] = useState<OwnerMobileCompanyItem[]>([]);
  const [liveNotifications, setLiveNotifications] = useState<BackendNotification[]>([]);
  const [liveConversations, setLiveConversations] = useState<BackendConversationThread[]>([]);
  const [projectState, setProjectState] = useState<Record<string, any>>({});
  const [livePayments, setLivePayments] = useState<BackendPaymentRecord[]>([]);
  const [backendShareLinks, setBackendShareLinks] = useState<BackendShareLink[]>([]);

  const sessionRef = useRef<BackendOwnerSession | null>(null);
  sessionRef.current = session;
  const authGenerationRef = useRef<number>(0);

  const theme: OwnerThemeMode =
    themeOverride ?? (systemScheme === 'dark' ? 'dark' : 'light');
  const palette = theme === 'dark' ? DARK_PALETTE : LIGHT_PALETTE;

  // Hydrate persisted session, theme, demo mode & API URL override on startup
  useEffect(() => {
    let active = true;
    (async () => {
      const resolvedUrl = await hydrateApiBaseUrlOverride();
      const [savedSession, savedTheme, savedDemo] = await Promise.all([
        getStoredJSON<BackendOwnerSession | null>(KEY_OWNER_SESSION, null),
        getStoredItem(KEY_THEME_MODE),
        getStoredItem(KEY_DEMO_MODE),
      ]);
      if (!active) return;
      setApiBaseUrl(resolvedUrl);
      if (savedTheme === 'light' || savedTheme === 'dark') {
        setThemeOverride(savedTheme);
      }
      if (savedDemo === 'true') {
        setIsDemoModeState(true);
      }
      if (savedSession?.userId && savedSession?.email) {
        setSession(savedSession);
        setUser(sessionToUser(savedSession));
      }
      setIsAuthHydrated(true);
    })();
    return () => {
      active = false;
    };
  }, []);

  const refreshAllData = useCallback(async (explicitSession?: BackendOwnerSession | null) => {
    const startGen = authGenerationRef.current;
    const activeSession = explicitSession !== undefined ? explicitSession : sessionRef.current;
    setIsSyncing(true);
    try {
      const online = await checkBackendHealthApi();
      setBackendOnline(online);
      if (!online) {
        return;
      }

      // Always fetch verified companies directory
      const contractorAccounts = await fetchVerifiedCompaniesApi();
      const mappedCompanies: OwnerMobileCompanyItem[] = contractorAccounts.map((acc) => {
        const initials = String(acc.companyName || 'VB')
          .split(/\s+/)
          .slice(0, 2)
          .map((w) => w[0]?.toUpperCase() || '')
          .join('');
        return {
          id: acc.id,
          name: acc.companyName,
          tagline: 'Admin-verified construction company active on Vantaged',
          category: 'General Contractor',
          location: 'Nigeria',
          state: 'Lagos',
          rating: 5.0,
          reviewsCount: 0,
          completedProjectsCount: 0,
          escrowDelivered: '₦0',
          reliabilityRate: 100,
          licenseNumber: `CAC ${acc.rcNumber || 'Verified'}`,
          isVerified: true,
          isFavorite: false,
          isFeatured: true,
          logoBgHex: '#261A66',
          logoInitials: initials || 'VB',
          leadDirector: {
            name: acc.directorName,
            role: 'Managing Director',
            avatar:
              'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=120&h=120&fit=crop&crop=face',
          },
          specialties: ['Turnkey Construction', 'Verified Milestones', 'Stage Reporting'],
          recentProjects: [],
        };
      });
      setRawCompanies(mappedCompanies);

      if (
        !activeSession?.userId ||
        authGenerationRef.current !== startGen ||
        sessionRef.current?.userId !== activeSession.userId
      ) {
        setLastSyncedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
        return;
      }

      const [
        freshAccount,
        projects,
        briefs,
        incoming,
        notifs,
        convs,
        stateMap,
        payments,
        shareLinksList,
      ] = await Promise.all([
        fetchOwnerAccountApi(activeSession.email),
        fetchOwnerProjectsApi(activeSession.userId),
        fetchProjectRequestsApi({
          direction: 'owner_to_company',
          ownerId: activeSession.userId,
          ownerIdentifier: activeSession.email,
        }),
        fetchProjectRequestsApi({
          direction: 'company_to_owner',
          ownerId: activeSession.userId,
          ownerIdentifier: activeSession.email,
        }),
        fetchOwnerNotificationsApi({
          ownerId: activeSession.userId,
          email: activeSession.email,
        }),
        fetchOwnerConversationsApi(activeSession.userId),
        fetchProjectStateApi(),
        fetchOwnerPaymentsApi({
          ownerId: activeSession.userId,
          email: activeSession.email,
        }),
        fetchShareLinksApi(activeSession.userId),
      ]);

      // Discard stale response if user logged out or switched accounts while request was in flight
      if (
        authGenerationRef.current !== startGen ||
        !sessionRef.current?.userId ||
        sessionRef.current.userId !== activeSession.userId
      ) {
        return;
      }

      if (freshAccount) {
        const nextSess = accountToSession(freshAccount);
        setSession(nextSess);
        sessionRef.current = nextSess;
        setUser(sessionToUser(nextSess));
        setStoredJSON(KEY_OWNER_SESSION, nextSess).catch(() => {});
      }

      setRawProjects(projects);
      setLiveBriefs(briefs);
      setLiveIncomingRequests(incoming);
      setLiveNotifications(notifs);
      setLiveConversations(convs);
      setProjectState(stateMap);
      setLivePayments(payments);
      setBackendShareLinks(shareLinksList);
      setLastSyncedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    } catch {
      setBackendOnline(false);
    } finally {
      setIsSyncing(false);
    }
  }, []);

  // Auto-sync when authenticated + periodic polling every 8 seconds + AppState foreground resume
  useEffect(() => {
    if (!isAuthHydrated) return;
    refreshAllData(session);

    const interval = setInterval(() => {
      if (sessionRef.current?.userId) {
        refreshAllData(sessionRef.current);
      }
    }, 8000);

    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && sessionRef.current?.userId) {
        refreshAllData(sessionRef.current);
      }
    });

    return () => {
      clearInterval(interval);
      sub.remove();
    };
  }, [isAuthHydrated, session?.userId, refreshAllData]);

  /* ── Derived Live Collections ── */

  const ownerPrefs = useMemo(() => {
    if (!session?.userId) return null;
    return projectState[`vantaged_owner_prefs__${session.userId}`] || null;
  }, [projectState, session?.userId]);

  const notificationPrefs: OwnerNotificationPrefs = useMemo(
    () => ({
      ...DEFAULT_NOTIFICATION_PREFS,
      ...(ownerPrefs?.notifications || {}),
    }),
    [ownerPrefs]
  );

  const favoriteCompanyIds: string[] = useMemo(
    () => (Array.isArray(ownerPrefs?.favoriteCompanyIds) ? ownerPrefs.favoriteCompanyIds : []),
    [ownerPrefs]
  );

  const verifiedCompanies: OwnerMobileCompanyItem[] = useMemo(() => {
    const favSet = new Set(favoriteCompanyIds);
    return rawCompanies.map((c) => ({
      ...c,
      isFavorite: favSet.has(c.id),
    }));
  }, [rawCompanies, favoriteCompanyIds]);

  const { liveActiveProjects, liveContractHistory } = useMemo(() => {
    const active: OwnerFolderProjectItem[] = [];
    const history: OwnerFolderProjectItem[] = [];
    for (const p of rawProjects) {
      const stages = projectState[`vantaged_stages_${p.id}`] as BackendOwnerStage[] | undefined;
      const folder = buildFolderItemFromBackendProject(p, stages);
      if (
        folder.progressPercent >= 100 ||
        folder.status === 'Final sign-off' ||
        folder.status === 'Completed'
      ) {
        history.push({ ...folder, progressPercent: 100, status: 'Final sign-off' });
      } else {
        active.push(folder);
      }
    }
    return { liveActiveProjects: active, liveContractHistory: history };
  }, [rawProjects, projectState]);

  const liveProposedPlans: OwnerFolderProjectItem[] = useMemo(() => {
    return liveBriefs
      .filter((b) => b.status === 'Proposal Ready' || b.status === 'Revisions Requested')
      .map(buildProposedPlanFolderItem);
  }, [liveBriefs]);

  const liveClientReps: OwnerMobileClientRepItem[] = useMemo(() => {
    if (!session?.userId) return [];
    const raw = projectState[`vantaged_client_reps__${session.userId}`];
    return Array.isArray(raw) ? raw : [];
  }, [projectState, session?.userId]);

  const liveInspectionTickets: OwnerMobileInspectionTicket[] = useMemo(() => {
    if (!session?.userId) return [];
    const raw = projectState[`vantaged_inspection_tickets__${session.userId}`];
    return Array.isArray(raw) ? raw : [];
  }, [projectState, session?.userId]);

  const liveShareLinks: MobileShareLinkRecord[] = useMemo(() => {
    const base = apiBaseUrl.replace(/\/+$/, '');
    return backendShareLinks.map((l) => ({
      id: l.id,
      token: l.token,
      projectId: l.projectId,
      projectTitle: l.projectTitle,
      projectLocation: l.projectLocation,
      url: `${base}${l.url}`,
      expiresAt: l.expiresAt,
      expiryLabel: l.isExpired ? 'Expired' : l.expiryLabel,
      recipientEmail: l.recipientEmail,
      views: l.viewsCount,
      activeViewersCount: l.activeViewersCount,
      revoked: l.isRevoked,
      isExpired: l.isExpired,
      createdAt: l.createdAt,
    }));
  }, [backendShareLinks, apiBaseUrl]);

  const capacity: OwnerCapacityInfo = useMemo(() => {
    const tierId = isDemoMode ? 'owner-portfolio' : user.tierId || 'owner-private';
    const meta = getTierMeta(tierId);
    const extraSlots = isDemoMode ? 0 : user.extraSlots || 0;
    const totalSlots = meta.baseSlots + extraSlots;
    const usedSlots = isDemoMode ? 3 : liveActiveProjects.length;
    const remainingSlots = Math.max(0, totalSlots - usedSlots);
    return {
      tierId,
      tierName: meta.name,
      baseSlots: meta.baseSlots,
      extraSlots,
      totalSlots,
      usedSlots,
      remainingSlots,
      canAddProject: usedSlots < totalSlots,
    };
  }, [isDemoMode, user.tierId, user.extraSlots, liveActiveProjects.length]);

  const unreadNotificationsCount = useMemo(
    () => (isDemoMode ? 3 : liveNotifications.filter((n) => n.isUnread).length),
    [isDemoMode, liveNotifications]
  );

  const stagesAwaitingApprovalCount = useMemo(() => {
    if (isDemoMode) return 1;
    let count = 0;
    for (const p of rawProjects) {
      const stages = projectState[`vantaged_stages_${p.id}`];
      if (Array.isArray(stages)) {
        count += stages.filter((s: any) => s.status === 'Ready for Review').length;
      }
    }
    return count;
  }, [isDemoMode, rawProjects, projectState]);

  /* ── Auth Actions ── */

  const setUserProfile = useCallback((partial: Partial<OwnerMobileUser>) => {
    setUser((prev) => {
      const nextName = partial.fullName?.trim() || prev.fullName;
      const firstName =
        partial.firstName?.trim() || nextName.split(/\s+/)[0] || prev.firstName;
      return {
        ...prev,
        ...partial,
        fullName: nextName,
        firstName,
      };
    });
  }, []);

  const signIn = useCallback(
    async (email: string, password: string) => {
      const res = await signInOwnerApi(email, password);
      if (!res.ok) return res;
      authGenerationRef.current += 1;
      const nextSession = accountToSession(res.account);
      setSession(nextSession);
      sessionRef.current = nextSession;
      setUser(sessionToUser(nextSession));
      setIsDemoModeState(false);
      await Promise.all([
        setStoredJSON(KEY_OWNER_SESSION, nextSession),
        setStoredItem(KEY_DEMO_MODE, 'false'),
      ]);
      await refreshAllData(nextSession);
      return { ok: true as const, session: nextSession };
    },
    [refreshAllData]
  );

  const signUp = useCallback(
    async (input: {
      fullName: string;
      email: string;
      password: string;
      phone?: string;
      countryCode?: string;
      idMethod?: 'NIN' | 'PASSPORT';
      idNumber?: string;
    }) => {
      const res = await signUpOwnerApi(input);
      if (!res.ok) return res;
      authGenerationRef.current += 1;
      const nextSession = accountToSession(res.account);
      setSession(nextSession);
      sessionRef.current = nextSession;
      setUser(sessionToUser(nextSession));
      setIsDemoModeState(false);
      await Promise.all([
        setStoredJSON(KEY_OWNER_SESSION, nextSession),
        setStoredItem(KEY_DEMO_MODE, 'false'),
      ]);
      await refreshAllData(nextSession);
      return { ok: true as const, session: nextSession };
    },
    [refreshAllData]
  );

  const signInWithGoogle = useCallback(
    async (email: string) => {
      const res = await signInOwnerGoogleApi(email);
      if (!res.ok) return res;
      authGenerationRef.current += 1;
      const nextSession = accountToSession(res.account);
      setSession(nextSession);
      sessionRef.current = nextSession;
      setUser(sessionToUser(nextSession));
      setIsDemoModeState(false);
      await Promise.all([
        setStoredJSON(KEY_OWNER_SESSION, nextSession),
        setStoredItem(KEY_DEMO_MODE, 'false'),
      ]);
      await refreshAllData(nextSession);
      return { ok: true as const, session: nextSession };
    },
    [refreshAllData]
  );

  const signOut = useCallback(async () => {
    authGenerationRef.current += 1;
    sessionRef.current = null;
    setSession(null);
    setIsDemoModeState(false);
    setUser(DEFAULT_USER);
    setRawProjects([]);
    setLiveBriefs([]);
    setLiveIncomingRequests([]);
    setLiveNotifications([]);
    setLiveConversations([]);
    setLivePayments([]);
    setProjectState({});
    await Promise.all([
      removeStoredItem(KEY_OWNER_SESSION),
      setStoredItem(KEY_DEMO_MODE, 'false'),
    ]);
  }, []);

  const updateOwnerProfile = useCallback(
    async (updates: Parameters<OwnerMobileContextValue['updateOwnerProfile']>[0]) => {
      if (!sessionRef.current?.userId) {
        return { ok: false as const, error: 'Please sign in first.' };
      }
      const res = await updateOwnerAccountApi({
        id: sessionRef.current.userId,
        email: sessionRef.current.email,
        ...updates,
      });
      if (!res.ok) return { ok: false as const, error: res.error };
      const nextSession = accountToSession(res.account);
      setSession(nextSession);
      sessionRef.current = nextSession;
      setUser(sessionToUser(nextSession));
      await setStoredJSON(KEY_OWNER_SESSION, nextSession);
      return { ok: true as const };
    },
    []
  );

  const setDemoMode = useCallback((val: boolean) => {
    setIsDemoModeState(val);
    setStoredItem(KEY_DEMO_MODE, val ? 'true' : 'false').catch(() => {});
  }, []);

  const toggleDemoMode = useCallback(() => {
    setIsDemoModeState((prev) => {
      const next = !prev;
      setStoredItem(KEY_DEMO_MODE, next ? 'true' : 'false').catch(() => {});
      return next;
    });
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeOverride((prev) => {
      const current = prev ?? (systemScheme === 'dark' ? 'dark' : 'light');
      const next: OwnerThemeMode = current === 'light' ? 'dark' : 'light';
      setStoredItem(KEY_THEME_MODE, next).catch(() => {});
      return next;
    });
  }, [systemScheme]);

  const updateApiBaseUrl = useCallback(
    async (url: string | null) => {
      const next = await saveApiBaseUrlOverride(url);
      setApiBaseUrl(next);
      await refreshAllData(sessionRef.current);
      return next;
    },
    [refreshAllData]
  );

  /* ── Cross-Portal Interactive Actions (Owner <-> Company) ── */

  const sendProjectBrief: OwnerMobileContextValue['sendProjectBrief'] = useCallback(
    async (input) => {
      const s = sessionRef.current;
      if (!s?.userId) {
        return { ok: false, error: 'Please sign in to send a project brief.' };
      }
      const briefId = `brf-${Date.now()}`;
      const planId = `prop-${Date.now()}`;
      const payload: Partial<BackendProjectRequest> = {
        id: briefId,
        direction: 'owner_to_company',
        companyId: input.companyId,
        companyName: input.companyName,
        ownerId: s.userId,
        ownerName: s.fullName,
        ownerEmail: s.email,
        ownerIdentifier: s.email,
        title: input.title.trim(),
        category: input.category,
        estimatedBudget: input.estimatedBudget,
        location: input.location.trim(),
        description: input.description.trim() || 'Project specifications submitted for milestone scoping.',
        status: 'Under Contractor Review',
        dateSubmitted: 'Just now',
        planId,
      };
      const created = await createProjectRequestApi(payload);
      if (!created) {
        return { ok: false, error: 'Could not reach server to send project brief.' };
      }
      await pushNotificationApi({
        recipientType: 'company',
        recipientId: input.companyId,
        recipientCompanyName: input.companyName,
        category: 'request',
        projectTitle: input.title.trim(),
        title: `New Project Brief from ${s.fullName}`,
        description: `${s.fullName} requested a milestone proposal for "${input.title.trim()}" (${input.estimatedBudget}) in ${input.location.trim()}.`,
        href: '/contractor/requests',
      });
      await refreshAllData(s);
      return { ok: true, brief: created };
    },
    [refreshAllData]
  );

  const respondToIncomingRequest: OwnerMobileContextValue['respondToIncomingRequest'] =
    useCallback(
      async (req, decision) => {
        const s = sessionRef.current;
        if (!s?.userId) return { ok: false, error: 'Please sign in first.' };

        if (decision === 'Accepted' && !capacity.canAddProject) {
          return {
            ok: false,
            error: `Project Capacity Reached (${capacity.usedSlots}/${capacity.totalSlots} slots on ${capacity.tierName}). Upgrade in Settings to add more active projects.`,
          };
        }

        const newProjId = `proj-${Date.now().toString().slice(-6)}`;
        await patchProjectRequestApi({
          id: req.id,
          status: decision,
          ...(decision === 'Accepted' ? { projectId: newProjId } : {}),
        });

        if (decision === 'Accepted') {
          const folderCategory = normalizeProjectCategory(req.category);
          const budgetLabel = req.budget || req.estimatedBudget || '₦150.0M';
          const directorName = req.directorName || 'Project Director';

          const projectPayload: BackendProject = {
            id: newProjId,
            jobId: req.id.replace('REQ-', 'JOB-'),
            title: req.title,
            category: folderCategory,
            location: req.location || 'Lagos, Nigeria',
            specs: req.notes || `${req.category} construction project`,
            status: 'In progress',
            milestonesCount: 0,
            milestonesTotal: 4,
            progressPercent: 0,
            escrowAmount: budgetLabel,
            companyId: req.companyId,
            companyName: req.companyName,
            ownerId: s.userId,
            ownerName: s.fullName,
            requestId: req.id,
            contractor: {
              name: s.fullName,
              rating: 'Client · Verified NIN',
              assignedRep: directorName,
            },
            currentScope: 'Stage 1: Site Mobilization & Substructure',
            stageSubtitle: 'Stage 1: Ready to begin',
            snippetLines: [
              `Client: ${s.fullName}`,
              `${req.location || 'Nigeria'}`,
              `Agreed Budget: ${budgetLabel}`,
            ],
            lastUpdated: 'Just now',
          };

          await upsertProjectApi(projectPayload);
          await initializeFreshProjectWorkspaceApi({
            projectId: newProjId,
            title: req.title,
            location: req.location || 'Lagos, Nigeria',
            category: folderCategory,
            contractValue: parseBudgetToNaira(budgetLabel),
            ownerName: s.fullName,
            ownerEmail: s.email,
            ownerPhone: s.phone,
            ownerId: s.userId,
            companyId: req.companyId,
            companyName: req.companyName,
            directorName,
          });
          await ensureConversationApi({
            id: `conv-${newProjId}`,
            projectId: newProjId,
            projectTitle: req.title,
            ownerId: s.userId,
            companyId: req.companyId,
            ownerName: s.fullName,
            ownerPhone: s.phone || 'Verified Owner',
            contractorName: directorName,
            contractorRole: 'Project Director',
            contractorCompany: req.companyName,
            contractorPhone: 'Verified Builder',
            avatar:
              'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=120&h=120&fit=crop&crop=face',
            isOnline: true,
            lastMessage: 'Project conversation opened. Send your first message.',
            lastMessageTime: 'Just now',
            ownerUnreadCount: 0,
            contractorUnreadCount: 0,
            messages: [],
          });
          await pushNotificationApi({
            recipientType: 'company',
            recipientId: req.companyId,
            recipientCompanyName: req.companyName,
            category: 'request',
            projectTitle: req.title,
            title: `Owner Accepted Project Request: ${req.title}`,
            description: `${s.fullName} accepted your project request (${budgetLabel}). You can now start Stage 1 and message the owner.`,
            href: `/contractor/projects/${newProjId}`,
          });
        } else {
          await pushNotificationApi({
            recipientType: 'company',
            recipientId: req.companyId,
            recipientCompanyName: req.companyName,
            category: 'request',
            projectTitle: req.title,
            title: `Project Request Declined: ${req.title}`,
            description: `${s.fullName} declined the project request for "${req.title}".`,
            href: '/contractor/projects',
          });
        }

        await refreshAllData(s);
        return { ok: true, projectId: decision === 'Accepted' ? newProjId : undefined };
      },
      [capacity, refreshAllData]
    );

  const acceptProposedPlan: OwnerMobileContextValue['acceptProposedPlan'] = useCallback(
    async (planId) => {
      const s = sessionRef.current;
      if (!s?.userId) return { ok: false, error: 'Please sign in first.' };

      if (!capacity.canAddProject) {
        return {
          ok: false,
          error: `Project Capacity Reached (${capacity.usedSlots}/${capacity.totalSlots} slots on ${capacity.tierName}). Upgrade in Settings to activate more projects.`,
        };
      }

      const linkedBrief = liveBriefs.find(
        (b) => b.planId === planId || `prop-${b.id}` === planId || b.id === planId
      );
      if (!linkedBrief) {
        return { ok: false, error: 'Proposed plan record not found.' };
      }

      const targetId = planId.startsWith('prop-')
        ? planId.replace('prop-', 'proj-').replace('-plan', '')
        : `proj-${Date.now().toString().slice(-6)}`;

      const stages = linkedBrief.proposedPlan?.stages || [];
      const stagesTotal = stages.length || linkedBrief.milestonesCount || 4;
      const cleanBudget = (
        linkedBrief.proposedBudget ||
        linkedBrief.proposedPlan?.proposedBudget ||
        linkedBrief.estimatedBudget ||
        '₦150.0M'
      ).replace(' Proposed', '');
      const companyName =
        linkedBrief.companyName || linkedBrief.proposedPlan?.companyName || 'Verified Builder';
      const directorName =
        linkedBrief.proposedPlan?.directorName || linkedBrief.directorName || 'Project Director';

      const projectPayload: BackendProject = {
        id: targetId,
        jobId: `JOB-${String(linkedBrief.id).replace(/[^0-9A-Za-z]/g, '').slice(-4).toUpperCase()}`,
        title: linkedBrief.title,
        category: normalizeProjectCategory(linkedBrief.category),
        location: linkedBrief.location || 'Lagos, Nigeria',
        specs: linkedBrief.proposedPlan?.presetName || `${stagesTotal}-Stage Turnkey Plan`,
        status: 'In progress',
        milestonesCount: 0,
        milestonesTotal: stagesTotal,
        progressPercent: 0,
        escrowAmount: cleanBudget,
        companyId: linkedBrief.companyId,
        companyName,
        ownerId: s.userId,
        ownerName: s.fullName,
        requestId: linkedBrief.id,
        planId,
        proposedStages: stages,
        contractor: {
          name: s.fullName,
          rating: 'Client · Verified NIN',
          assignedRep: directorName,
        },
        currentScope: stages[0]?.title
          ? `Stage 1: ${stages[0].title}`
          : 'Stage 1: Site Mobilization & Setting Out',
        stageSubtitle: 'Stage 1: Ready to begin (0% completed)',
        snippetLines: [
          `Client: ${s.fullName}`,
          `${linkedBrief.location || 'Nigeria'} · ${stagesTotal} Stages`,
          'Agreement locked · 10% Mobilization due',
        ],
        lastUpdated: 'Today, Just now',
      };

      await upsertProjectApi(projectPayload);
      await initializeFreshProjectWorkspaceApi({
        projectId: targetId,
        title: linkedBrief.title,
        location: linkedBrief.location || 'Lagos, Nigeria',
        category: projectPayload.category,
        contractValue: parseBudgetToNaira(cleanBudget),
        ownerName: s.fullName,
        ownerEmail: s.email,
        ownerPhone: s.phone,
        ownerId: s.userId,
        companyId: linkedBrief.companyId,
        companyName,
        directorName,
        typicalDuration: linkedBrief.proposedPlan?.typicalDuration,
        stages,
      });
      await ensureConversationApi({
        id: `conv-${targetId}`,
        projectId: targetId,
        projectTitle: linkedBrief.title,
        ownerId: s.userId,
        companyId: linkedBrief.companyId,
        ownerName: s.fullName,
        ownerPhone: s.phone || 'Verified Owner',
        contractorName: directorName,
        contractorRole: 'Project Director',
        contractorCompany: companyName,
        contractorPhone: 'Verified Builder',
        avatar:
          'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=120&h=120&fit=crop&crop=face',
        isOnline: true,
        lastMessage: 'Project conversation opened. Send your first message.',
        lastMessageTime: 'Just now',
        ownerUnreadCount: 0,
        contractorUnreadCount: 0,
        messages: [],
      });
      await patchProjectRequestApi({
        id: linkedBrief.id,
        planId,
        upsert: true,
        status: 'Plan Accepted & Active',
        projectId: targetId,
        appendMessage: {
          sender: 'owner',
          senderName: s.fullName,
          text: `[Plan Accepted & Locked] I have accepted the ${stagesTotal}-stage building plan (${cleanBudget}). The project is now active!`,
        },
      });
      await pushNotificationApi({
        recipientType: 'company',
        recipientId: linkedBrief.companyId,
        recipientCompanyName: companyName,
        category: 'stage',
        projectTitle: linkedBrief.title,
        title: `Plan Accepted & Contract Locked by ${s.fullName}`,
        description: `${s.fullName} accepted your ${stagesTotal}-stage building plan (${cleanBudget}) for "${linkedBrief.title}". The project is now live in Active Projects.`,
        href: `/contractor/projects/${targetId}`,
      });

      await refreshAllData(s);
      return { ok: true, projectId: targetId };
    },
    [capacity, liveBriefs, refreshAllData]
  );

  const sendPlanNegotiationMessage: OwnerMobileContextValue['sendPlanNegotiationMessage'] =
    useCallback(
      async ({ requestId, planId, text, markRevisionsRequested, companyId, companyName, projectTitle }) => {
        const s = sessionRef.current;
        if (!s?.userId || !text.trim()) return false;
        const res = await patchProjectRequestApi({
          id: requestId,
          planId,
          ...(markRevisionsRequested ? { status: 'Revisions Requested' } : {}),
          appendMessage: {
            sender: 'owner',
            senderName: s.fullName,
            text: text.trim(),
          },
        });
        if (res) {
          await pushNotificationApi({
            recipientType: 'company',
            recipientId: companyId,
            recipientCompanyName: companyName,
            category: 'request',
            projectTitle: projectTitle || 'Plan Negotiation',
            title: markRevisionsRequested
              ? `Owner Requested Plan Revisions: ${projectTitle || ''}`
              : `New Plan Note from ${s.fullName}`,
            description: text.trim().slice(0, 120),
            href: planId ? `/contractor/plans/${planId}` : '/contractor/requests',
          });
          await refreshAllData(s);
          return true;
        }
        return false;
      },
      [refreshAllData]
    );

  const approveProjectStage: OwnerMobileContextValue['approveProjectStage'] = useCallback(
    async (projectId, stageId) => {
      const s = sessionRef.current;
      if (!s?.userId) return { ok: false, error: 'Please sign in first.' };

      const project = rawProjects.find((p) => p.id === projectId);
      const ownerStagesKey = `vantaged_stages_${projectId}`;
      const companyStagesKey = `vantaged_cproj_stages_${projectId}`;
      const ownerTranchesKey = `vantaged_tranches_${projectId}`;
      const companyTranchesKey = `vantaged_cproj_tranches_${projectId}`;

      const oStages: BackendOwnerStage[] = Array.isArray(projectState[ownerStagesKey])
        ? [...projectState[ownerStagesKey]]
        : [];
      const cStages: any[] = Array.isArray(projectState[companyStagesKey])
        ? [...projectState[companyStagesKey]]
        : [];

      const targetStage = oStages.find((st) => st.id === stageId);
      if (!targetStage) return { ok: false, error: 'Stage not found.' };

      const advanceNextStage = (list: any[]) => {
        const hasActive = list.some(
          (st) =>
            st.status === 'In Progress' ||
            st.status === 'Ready for Review' ||
            st.status === 'Fix Requested'
        );
        if (hasActive) return list;
        let advanced = false;
        return list.map((st) => {
          if (!advanced && st.status === 'Scheduled') {
            advanced = true;
            return { ...st, status: 'In Progress', ballInCourt: 'Contractor' };
          }
          return st;
        });
      };

      const nextOwnerStages = advanceNextStage(
        oStages.map((st) =>
          st.id === stageId
            ? {
                ...st,
                status: 'Approved' as const,
                ballInCourt: 'Completed',
                checklist: st.checklist.map((c) => ({ ...c, isPassed: true })),
              }
            : st
        )
      );

      const nextCompanyStages = advanceNextStage(
        cStages.map((st) =>
          st.id === stageId || st.order === targetStage.stageNumber
            ? {
                ...st,
                status: 'Approved',
                approvedAt: 'Today',
                checklist: Array.isArray(st.checklist)
                  ? st.checklist.map((c: any) => ({
                      ...c,
                      isCompleted: true,
                      ownerFlagged: false,
                    }))
                  : st.checklist,
              }
            : st
        )
      );

      const nipRef = `NIP-${Date.now().toString().slice(-8)}`;
      const stageTitleFull = `Stage ${targetStage.stageNumber}: ${targetStage.title}`;

      const oTranches: any[] = Array.isArray(projectState[ownerTranchesKey])
        ? projectState[ownerTranchesKey]
        : [];
      const nextOwnerTranches = oTranches.map((t) => {
        const match =
          t.trancheNumber === targetStage.stageNumber ||
          String(t.stageLinked || '').toLowerCase().includes(targetStage.title.toLowerCase());
        return match
          ? {
              ...t,
              status: 'Paid to Builder',
              paidDate: 'Today',
              bankSessionId: nipRef,
              contractorConfirmed: false,
            }
          : t;
      });

      const cTranches: any[] = Array.isArray(projectState[companyTranchesKey])
        ? projectState[companyTranchesKey]
        : [];
      const nextCompanyTranches = cTranches.map((t, idx) => {
        const match =
          idx + 1 === targetStage.stageNumber ||
          String(t.stageTitle || '').toLowerCase().includes(targetStage.title.toLowerCase());
        return match && t.status !== 'Receipt Confirmed'
          ? {
              ...t,
              reference: nipRef,
              bankSessionId: nipRef,
              status: 'Awaiting Your Confirmation',
              disbursedDate: 'Today',
              confirmDeadline: 'Day 1 of 3 (72h left)',
            }
          : t;
      });

      const stateBatch: Record<string, any> = {
        [ownerStagesKey]: nextOwnerStages,
        ...(nextCompanyStages.length > 0 ? { [companyStagesKey]: nextCompanyStages } : {}),
        ...(nextOwnerTranches.length > 0 ? { [ownerTranchesKey]: nextOwnerTranches } : {}),
        ...(nextCompanyTranches.length > 0 ? { [companyTranchesKey]: nextCompanyTranches } : {}),
      };

      const saved = await putProjectStateApi(stateBatch);
      if (!saved) return { ok: false, error: 'Failed to save stage approval.' };

      const approvedCount = nextOwnerStages.filter((st: any) => st.status === 'Approved').length;
      const totalCount = nextOwnerStages.length;
      const nextPct = totalCount > 0 ? Math.round((approvedCount / totalCount) * 100) : 0;

      await patchProjectApi(projectId, {
        milestonesCount: approvedCount,
        milestonesTotal: totalCount,
        progressPercent: nextPct,
        ...(nextPct >= 100 ? { status: 'Final sign-off' } : {}),
      });

      await triggerStagePayoutApi({
        projectId,
        stageTitle: stageTitleFull,
        amountNaira: targetStage.trancheAmount || 15000000,
      });

      await pushNotificationApi({
        recipientType: 'company',
        recipientId: project?.companyId,
        recipientCompanyName: project?.companyName,
        category: 'receipt',
        projectTitle: project?.title || stageTitleFull,
        title: `Owner Approved ${stageTitleFull} — Confirm Payment Receipt (3d)`,
        description: `Payment transfer ${nipRef} has been released via Paystack Escrow. Confirm bank receipt within 3 days.`,
        href: `/contractor/projects/${projectId}/transactions`,
      });

      await refreshAllData(s);
      return { ok: true };
    },
    [rawProjects, projectState, refreshAllData]
  );

  const requestProjectStageFix: OwnerMobileContextValue['requestProjectStageFix'] = useCallback(
    async (projectId, stageId, fixNote, failedChecklistIds = []) => {
      const s = sessionRef.current;
      if (!s?.userId) return { ok: false, error: 'Please sign in first.' };

      const project = rawProjects.find((p) => p.id === projectId);
      const ownerStagesKey = `vantaged_stages_${projectId}`;
      const companyStagesKey = `vantaged_cproj_stages_${projectId}`;
      const ownerDisputesKey = `vantaged_disputes_${projectId}`;
      const companyIssuesKey = `vantaged_cproj_issues_${projectId}`;

      const oStages: BackendOwnerStage[] = Array.isArray(projectState[ownerStagesKey])
        ? [...projectState[ownerStagesKey]]
        : [];
      const cStages: any[] = Array.isArray(projectState[companyStagesKey])
        ? [...projectState[companyStagesKey]]
        : [];

      const targetStage = oStages.find((st) => st.id === stageId);
      if (!targetStage) return { ok: false, error: 'Stage not found.' };

      const failedSet = new Set(failedChecklistIds);
      const cleanNote = fixNote.trim() || 'Owner requested rectification before approval.';
      const stageTitleFull = `Stage ${targetStage.stageNumber}: ${targetStage.title}`;

      const nextOwnerStages = oStages.map((st) =>
        st.id === stageId
          ? {
              ...st,
              status: 'In Progress' as const,
              ballInCourt: 'Contractor (Fixing Issues)',
              checklist: st.checklist.map((c, idx) =>
                failedSet.has(c.id) || (failedSet.size === 0 && idx === 0)
                  ? { ...c, isPassed: false, notes: cleanNote }
                  : c
              ),
            }
          : st
      );

      const nextCompanyStages = cStages.map((st) =>
        st.id === stageId || st.order === targetStage.stageNumber
          ? {
              ...st,
              status: 'Fix Requested',
              checklist: Array.isArray(st.checklist)
                ? st.checklist.map((c: any, idx: number) =>
                    failedSet.has(c.id) || (failedSet.size === 0 && idx === 0)
                      ? { ...c, isCompleted: false, ownerFlagged: true, ownerNote: cleanNote }
                      : c
                  )
                : st.checklist,
            }
          : st
      );

      const fixId = `iss-${Date.now()}`;
      const fixCode = `FIX-${Date.now().toString().slice(-4)}`;
      const existingCompanyIssues: any[] = Array.isArray(projectState[companyIssuesKey])
        ? projectState[companyIssuesKey]
        : [];
      const existingOwnerDisputes: any[] = Array.isArray(projectState[ownerDisputesKey])
        ? projectState[ownerDisputesKey]
        : [];

      const newCompanyIssue = {
        id: fixId,
        code: fixCode,
        kind: 'Fix Request',
        title: cleanNote,
        stageTitle: stageTitleFull,
        severity: 'Moderate Defect',
        status: 'Action Required',
        escalationTier: 'Tier 1: Direct Fix',
        responseWindowHours: 48,
        severityMaxAllowedDays: 14,
        raisedBy: s.fullName,
        openedDate: 'Just now',
        deadlineLabel: '48 hours to send fix plan',
        heldAmount: targetStage.trancheAmount || 0,
        ownerDescription: cleanNote,
        counterEvidence: [],
        timeline: [
          {
            id: `tl-${Date.now()}`,
            actor: s.fullName,
            action: `Requested fix on ${stageTitleFull}`,
            time: 'Just now',
          },
        ],
      };

      const newOwnerDispute = {
        id: fixId,
        disputeCode: fixCode,
        title: cleanNote,
        category: 'Quality of Work',
        linkedStage: stageTitleFull,
        linkedTrancheAmount: targetStage.trancheAmount || 0,
        escrowQuarantineAmount: targetStage.trancheAmount || 0,
        status: 'Active Dispute',
        escalationTier: 'Tier 1: Direct Contractor Rectification',
        openedDate: 'Just now',
        daysRemaining: 2,
        cureNoticeDeadline: 'In 48 Hours',
        raisedBy: s.fullName,
        defectSeverity: 'Moderate Defect',
        cureStatus: 'Awaiting Builder Response',
        responseWindowHoursRemaining: 48,
        whatHappened: cleanNote,
        builderReply: 'Awaiting contractor fix plan.',
        timelineEvents: [
          {
            id: `tl-${Date.now()}`,
            timestamp: 'Just now',
            author: s.fullName,
            role: 'Owner',
            tier: 'Tier 1: Direct Contractor Rectification',
            action: `Fix Requested on ${stageTitleFull}`,
            notes: cleanNote,
          },
        ],
      };

      const saved = await putProjectStateApi({
        [ownerStagesKey]: nextOwnerStages,
        ...(nextCompanyStages.length > 0 ? { [companyStagesKey]: nextCompanyStages } : {}),
        [companyIssuesKey]: [newCompanyIssue, ...existingCompanyIssues],
        [ownerDisputesKey]: [newOwnerDispute, ...existingOwnerDisputes],
      });
      if (!saved) return { ok: false, error: 'Failed to submit fix request.' };

      await pushNotificationApi({
        recipientType: 'company',
        recipientId: project?.companyId,
        recipientCompanyName: project?.companyName,
        category: 'stage',
        projectTitle: project?.title || stageTitleFull,
        title: `Fix Requested on ${stageTitleFull}`,
        description: cleanNote,
        href: `/contractor/projects/${projectId}/disputes`,
      });

      await refreshAllData(s);
      return { ok: true };
    },
    [rawProjects, projectState, refreshAllData]
  );

  const addProjectStageComment: OwnerMobileContextValue['addProjectStageComment'] = useCallback(
    async (projectId, stageId, text) => {
      const s = sessionRef.current;
      if (!s?.userId || !text.trim()) return false;
      const project = rawProjects.find((p) => p.id === projectId);
      const ownerStagesKey = `vantaged_stages_${projectId}`;
      const companyStagesKey = `vantaged_cproj_stages_${projectId}`;
      const commentId = `cm-owner-${Date.now()}`;

      const oStages: BackendOwnerStage[] = Array.isArray(projectState[ownerStagesKey])
        ? [...projectState[ownerStagesKey]]
        : [];
      const cStages: any[] = Array.isArray(projectState[companyStagesKey])
        ? [...projectState[companyStagesKey]]
        : [];
      const targetStage = oStages.find((st) => st.id === stageId);
      if (!targetStage) return false;

      const nextO = oStages.map((st) =>
        st.id === stageId
          ? {
              ...st,
              comments: [
                ...(st.comments || []),
                {
                  id: commentId,
                  authorName: s.fullName,
                  authorRole: 'Building Owner (You)',
                  text: text.trim(),
                  timestamp: 'Just now',
                  isClient: true,
                },
              ],
            }
          : st
      );
      const nextC = cStages.map((st) =>
        st.id === stageId || st.order === targetStage.stageNumber
          ? {
              ...st,
              comments: [
                ...(Array.isArray(st.comments) ? st.comments : []),
                {
                  id: commentId,
                  authorName: s.fullName,
                  authorRole: 'Property Owner',
                  text: text.trim(),
                  timestamp: 'Just now',
                  isCompany: false,
                },
              ],
            }
          : st
      );

      const saved = await putProjectStateApi({
        [ownerStagesKey]: nextO,
        ...(nextC.length > 0 ? { [companyStagesKey]: nextC } : {}),
      });
      if (!saved) return false;

      await pushNotificationApi({
        recipientType: 'company',
        recipientId: project?.companyId,
        recipientCompanyName: project?.companyName,
        category: 'stage',
        projectTitle: project?.title || `Stage ${targetStage.stageNumber}`,
        title: `New Stage Comment from ${s.fullName}`,
        description: text.trim().slice(0, 120),
        href: `/contractor/projects/${projectId}/stages/${stageId}`,
      });
      await refreshAllData(s);
      return true;
    },
    [rawProjects, projectState, refreshAllData]
  );

  const respondToChangeRequest: OwnerMobileContextValue['respondToChangeRequest'] = useCallback(
    async (projectId, crId, decision, note) => {
      const s = sessionRef.current;
      if (!s?.userId) return false;
      const project = rawProjects.find((p) => p.id === projectId);
      const ownerCrKey = `vantaged_cr_${projectId}`;
      const compVarKey = `vantaged_cproj_variations_${projectId}`;

      const oList: any[] = Array.isArray(projectState[ownerCrKey]) ? projectState[ownerCrKey] : [];
      const cList: any[] = Array.isArray(projectState[compVarKey]) ? projectState[compVarKey] : [];
      const target = oList.find((c) => c.id === crId);
      if (!target) return false;

      const nextO = oList.map((c) =>
        c.id === crId
          ? {
              ...c,
              status: decision === 'Approved' ? 'Approved & Signed' : 'Declined',
              ...(decision === 'Approved'
                ? { ownerApprovalNote: note || 'Approved via mobile app' }
                : { declineReason: note || 'Declined by owner' }),
            }
          : c
      );
      const nextC = cList.map((v) =>
        v.id === crId || v.code === target.requestCode || v.code === target.voCode
          ? { ...v, status: decision, ownerNote: note || v.ownerNote }
          : v
      );

      const saved = await putProjectStateApi({
        [ownerCrKey]: nextO,
        ...(nextC.length > 0 ? { [compVarKey]: nextC } : {}),
      });
      if (!saved) return false;

      await pushNotificationApi({
        recipientType: 'company',
        recipientId: project?.companyId,
        recipientCompanyName: project?.companyName,
        category: 'request',
        projectTitle: project?.title || target.title,
        title: `Extra Work ${decision}: ${target.title}`,
        description: `${s.fullName} marked "${target.title}" as ${decision}.`,
        href: `/contractor/projects/${projectId}/change-requests`,
      });
      await refreshAllData(s);
      return true;
    },
    [rawProjects, projectState, refreshAllData]
  );

  const depositProjectEscrow: OwnerMobileContextValue['depositProjectEscrow'] = useCallback(
    async ({ projectId, amountNaira, method }) => {
      const s = sessionRef.current;
      if (!s?.userId) return { ok: false, error: 'Please sign in first.' };
      const project = rawProjects.find((p) => p.id === projectId);
      const ref = `DEP-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;

      const payment = await recordPaymentApi({
        reference: ref,
        purpose: 'escrow_deposit',
        email: s.email,
        amountNaira,
        channel: method,
        metadata: {
          ownerId: s.userId,
          ownerEmail: s.email,
          projectId,
          projectTitle: project?.title || 'Project Escrow',
          companyId: project?.companyId,
          companyName: project?.companyName || project?.contractor?.name || 'Verified Builder',
        },
      });
      if (!payment) return { ok: false, error: 'Failed to record escrow deposit on server.' };

      const escrowKey = `vantaged_escrow_ledger_${projectId}`;
      const ownerTranchesKey = `vantaged_tranches_${projectId}`;
      const companyTranchesKey = `vantaged_cproj_tranches_${projectId}`;

      const existingLedger: any[] = Array.isArray(projectState[escrowKey])
        ? projectState[escrowKey]
        : [];
      const newEntry = {
        id: `esc-${Date.now()}`,
        reference: ref,
        amountNaira,
        channel: method,
        fundedAt: new Date().toISOString(),
        status: 'Locked in Escrow',
      };

      const stateBatch: Record<string, any> = {
        [escrowKey]: [newEntry, ...existingLedger],
      };

      const oTranches: any[] = Array.isArray(projectState[ownerTranchesKey])
        ? projectState[ownerTranchesKey]
        : [];
      if (oTranches.length > 0) {
        let rem = amountNaira;
        stateBatch[ownerTranchesKey] = oTranches.map((t) => {
          if (t.status === 'Scheduled' && rem > 0) {
            rem -= Number(t.amount || 0);
            return { ...t, status: 'Deposited on Vantaged', bankSessionId: ref };
          }
          return t;
        });
      }

      const cTranches: any[] = Array.isArray(projectState[companyTranchesKey])
        ? projectState[companyTranchesKey]
        : [];
      if (cTranches.length > 0) {
        let rem = amountNaira;
        stateBatch[companyTranchesKey] = cTranches.map((t) => {
          if (t.status === 'Upcoming' && rem > 0) {
            rem -= Number(t.grossAmount || 0);
            return { ...t, status: 'Held in Escrow', reference: ref };
          }
          return t;
        });
      }

      await putProjectStateApi(stateBatch);
      await pushNotificationApi({
        recipientType: 'company',
        recipientId: project?.companyId,
        recipientCompanyName: project?.companyName,
        category: 'receipt',
        projectTitle: project?.title || 'Project Escrow',
        title: `Owner Funded Escrow: ₦${amountNaira.toLocaleString('en-NG')}`,
        description: `Escrow deposit verified (${ref}). Milestone funds are now secured for upcoming stages.`,
        href: `/contractor/projects/${projectId}/transactions`,
      });

      await refreshAllData(s);
      return { ok: true, reference: ref };
    },
    [rawProjects, projectState, refreshAllData]
  );

  const sendChatMessage: OwnerMobileContextValue['sendChatMessage'] = useCallback(
    async ({ projectId, text }) => {
      const s = sessionRef.current;
      if (!s?.userId || !text.trim()) return false;
      const project = rawProjects.find((p) => p.id === projectId);
      let conv = liveConversations.find((c) => c.projectId === projectId);

      if (!conv) {
        const companyName = project?.companyName || project?.contractor?.name || 'Verified Builder';
        const contractorName = project?.contractor?.assignedRep || 'Project Director';
        conv =
          (await ensureConversationApi({
            id: `conv-${projectId}`,
            projectId,
            projectTitle: project?.title || 'Project Chat',
            ownerId: s.userId,
            companyId: project?.companyId,
            ownerName: s.fullName,
            ownerPhone: s.phone || 'Verified Owner',
            contractorName,
            contractorRole: 'Project Director',
            contractorCompany: companyName,
            contractorPhone: 'Verified Builder',
            avatar:
              'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=120&h=120&fit=crop&crop=face',
            isOnline: true,
            lastMessage: text.trim(),
            lastMessageTime: 'Just now',
            ownerUnreadCount: 0,
            contractorUnreadCount: 1,
            messages: [],
          })) || undefined;
      }
      if (!conv) return false;

      const updated = await sendConversationMessageApi({
        conversationId: conv.id,
        sender: 'owner',
        senderName: s.fullName,
        text: text.trim(),
        companyId: conv.companyId || project?.companyId,
        companyName: conv.contractorCompany || project?.companyName,
        projectId,
        projectTitle: conv.projectTitle || project?.title,
      });
      if (!updated) return false;
      await refreshAllData(s);
      return true;
    },
    [rawProjects, liveConversations, refreshAllData]
  );

  const markConversationRead = useCallback(async (conversationId: string) => {
    setLiveConversations((prev) =>
      prev.map((c) => (c.id === conversationId ? { ...c, ownerUnreadCount: 0 } : c))
    );
    await markConversationReadApi(conversationId, 'owner');
  }, []);

  const markNotificationsRead = useCallback(async (ids?: string[]) => {
    const s = sessionRef.current;
    const idSet = ids && ids.length > 0 ? new Set(ids) : null;
    setLiveNotifications((prev) =>
      prev.map((n) => (!idSet || idSet.has(n.id) ? { ...n, isUnread: false } : n))
    );
    if (s?.userId) {
      await markOwnerNotificationsReadApi({
        ownerId: s.userId,
        email: s.email,
        ids,
      });
    }
  }, []);

  const deleteNotification = useCallback(async (id: string) => {
    setLiveNotifications((prev) => prev.filter((n) => n.id !== id));
    await deleteNotificationApi(id);
  }, []);

  const issueStopWorkNotice: OwnerMobileContextValue['issueStopWorkNotice'] = useCallback(
    async ({ projectId, reason, notes }) => {
      const s = sessionRef.current;
      if (!s?.userId) return false;
      const project = rawProjects.find((p) => p.id === projectId);
      const ownerDisputesKey = `vantaged_disputes_${projectId}`;
      const companyIssuesKey = `vantaged_cproj_issues_${projectId}`;
      const existingOwner: any[] = Array.isArray(projectState[ownerDisputesKey])
        ? projectState[ownerDisputesKey]
        : [];
      const existingComp: any[] = Array.isArray(projectState[companyIssuesKey])
        ? projectState[companyIssuesKey]
        : [];

      const id = `sw-${Date.now()}`;
      const code = `STOP-${Date.now().toString().slice(-4)}`;
      const desc = notes.trim() || `Owner issued contractual Stop-Work Notice: ${reason}.`;

      const ownerRec = {
        id,
        disputeCode: code,
        title: `STOP-WORK: ${reason}`,
        category: 'Safety & Compliance',
        linkedStage: project?.currentScope || 'Active Stage',
        linkedTrancheAmount: 0,
        escrowQuarantineAmount: 0,
        status: 'Active Dispute',
        escalationTier: 'Tier 2: Independent Inspection',
        openedDate: 'Just now',
        daysRemaining: 1,
        cureNoticeDeadline: 'Immediate Halt',
        raisedBy: s.fullName,
        defectSeverity: 'Critical Structural Risk',
        cureStatus: 'Site Paused — Clearance Required',
        responseWindowHoursRemaining: 24,
        whatHappened: desc,
        builderReply: 'Awaiting urgent response.',
        timelineEvents: [
          {
            id: `tl-${Date.now()}`,
            timestamp: 'Just now',
            author: s.fullName,
            role: 'Owner',
            tier: 'Tier 2: Independent Inspection',
            action: `Stop-Work Notice Issued (${reason})`,
            notes: desc,
          },
        ],
      };

      const compRec = {
        id,
        code,
        kind: 'Formal Dispute',
        title: `STOP-WORK: ${reason}`,
        stageTitle: project?.currentScope || 'Active Stage',
        severity: 'Critical Structural',
        status: 'Action Required',
        escalationTier: 'Tier 2: Independent Inspection',
        responseWindowHours: 24,
        severityMaxAllowedDays: 7,
        raisedBy: s.fullName,
        openedDate: 'Just now',
        deadlineLabel: 'Immediate response required',
        heldAmount: 0,
        ownerDescription: desc,
        counterEvidence: [],
        timeline: [
          {
            id: `tl-${Date.now()}`,
            actor: s.fullName,
            action: `Issued Stop-Work Notice: ${reason}`,
            time: 'Just now',
          },
        ],
      };

      const ok = await putProjectStateApi({
        [ownerDisputesKey]: [ownerRec, ...existingOwner],
        [companyIssuesKey]: [compRec, ...existingComp],
      });
      if (!ok) return false;

      await pushNotificationApi({
        recipientType: 'company',
        recipientId: project?.companyId,
        recipientCompanyName: project?.companyName,
        category: 'stage',
        projectTitle: project?.title || 'Active Site',
        title: `URGENT: Stop-Work Notice Issued (${reason})`,
        description: desc,
        href: `/contractor/projects/${projectId}/disputes`,
      });
      await refreshAllData(s);
      return true;
    },
    [rawProjects, projectState, refreshAllData]
  );

  const saveClientReps = useCallback(
    async (nextReps: OwnerMobileClientRepItem[]) => {
      const s = sessionRef.current;
      if (!s?.userId) return;
      const key = `vantaged_client_reps__${s.userId}`;
      setProjectState((prev) => ({ ...prev, [key]: nextReps }));
      await putProjectStateApi({ [key]: nextReps });
    },
    []
  );

  const saveInspectionTickets = useCallback(
    async (nextTickets: OwnerMobileInspectionTicket[]) => {
      const s = sessionRef.current;
      if (!s?.userId) return;
      const key = `vantaged_inspection_tickets__${s.userId}`;
      setProjectState((prev) => ({ ...prev, [key]: nextTickets }));
      await putProjectStateApi({ [key]: nextTickets });
    },
    []
  );

  const saveShareLinks = useCallback(async (nextLinks: MobileShareLinkRecord[]) => {
    const s = sessionRef.current;
    if (!s?.userId) return;
    const key = `vantaged_share_links__${s.userId}`;
    setProjectState((prev) => ({ ...prev, [key]: nextLinks }));
    await putProjectStateApi({ [key]: nextLinks });
  }, []);

  const createLiveShareLink: OwnerMobileContextValue['createLiveShareLink'] = useCallback(
    async (input) => {
      const s = sessionRef.current;
      const created = await createShareLinkApi({
        ownerId: s?.userId,
        projectId: input.projectId,
        projectTitle: input.projectTitle,
        projectLocation: input.projectLocation,
        expiresInMinutes: input.expiresInMinutes,
        recipientEmail: input.recipientEmail,
        isDemo: false,
      });
      if (!created) return null;
      setBackendShareLinks((prev) => [created, ...prev]);
      const base = apiBaseUrl.replace(/\/+$/, '');
      return {
        id: created.id,
        token: created.token,
        projectId: created.projectId,
        projectTitle: created.projectTitle,
        projectLocation: created.projectLocation,
        url: `${base}${created.url}`,
        expiresAt: created.expiresAt,
        expiryLabel: created.expiryLabel,
        recipientEmail: created.recipientEmail,
        views: created.viewsCount,
        activeViewersCount: created.activeViewersCount,
        revoked: created.isRevoked,
        isExpired: created.isExpired,
        createdAt: created.createdAt,
      };
    },
    [apiBaseUrl]
  );

  const revokeLiveShareLink = useCallback(async (id: string) => {
    setBackendShareLinks((prev) =>
      prev.map((l) => (l.id === id ? { ...l, isRevoked: true, status: 'revoked' } : l))
    );
    await revokeShareLinkApi(id);
  }, []);

  const saveNotificationPrefs = useCallback(
    async (prefs: OwnerNotificationPrefs) => {
      const s = sessionRef.current;
      if (!s?.userId) return;
      const key = `vantaged_owner_prefs__${s.userId}`;
      const next = { ...(projectState[key] || {}), notifications: prefs };
      setProjectState((prev) => ({ ...prev, [key]: next }));
      await putProjectStateApi({ [key]: next });
    },
    [projectState]
  );

  const toggleFavoriteCompany = useCallback(
    async (companyId: string) => {
      const s = sessionRef.current;
      if (!s?.userId) return;
      const key = `vantaged_owner_prefs__${s.userId}`;
      const currentIds: string[] = Array.isArray(projectState[key]?.favoriteCompanyIds)
        ? projectState[key].favoriteCompanyIds
        : [];
      const nextIds = currentIds.includes(companyId)
        ? currentIds.filter((id) => id !== companyId)
        : [companyId, ...currentIds];
      const next = { ...(projectState[key] || {}), favoriteCompanyIds: nextIds };
      setProjectState((prev) => ({ ...prev, [key]: next }));
      await putProjectStateApi({ [key]: next });
    },
    [projectState]
  );

  const value = useMemo<OwnerMobileContextValue>(
    () => ({
      user,
      session,
      isAuthenticated: Boolean(session?.userId),
      isAuthHydrated,
      setUserProfile,
      signIn,
      signUp,
      signInWithGoogle,
      signOut,
      updateOwnerProfile,
      isDemoMode,
      toggleDemoMode,
      setDemoMode,
      theme,
      palette,
      toggleTheme,
      apiBaseUrl,
      backendOnline,
      isSyncing,
      lastSyncedAt,
      refreshAllData,
      updateApiBaseUrl,
      rawProjects,
      liveActiveProjects,
      liveProposedPlans,
      liveContractHistory,
      liveBriefs,
      liveIncomingRequests,
      verifiedCompanies,
      liveNotifications,
      liveConversations,
      projectState,
      livePayments,
      liveClientReps,
      liveInspectionTickets,
      liveShareLinks,
      notificationPrefs,
      favoriteCompanyIds,
      capacity,
      unreadNotificationsCount,
      stagesAwaitingApprovalCount,
      sendProjectBrief,
      respondToIncomingRequest,
      acceptProposedPlan,
      sendPlanNegotiationMessage,
      approveProjectStage,
      requestProjectStageFix,
      addProjectStageComment,
      respondToChangeRequest,
      depositProjectEscrow,
      sendChatMessage,
      markConversationRead,
      markNotificationsRead,
      deleteNotification,
      issueStopWorkNotice,
      saveClientReps,
      saveInspectionTickets,
      saveShareLinks,
      createLiveShareLink,
      revokeLiveShareLink,
      saveNotificationPrefs,
      toggleFavoriteCompany,
    }),
    [
      user,
      session,
      isAuthHydrated,
      setUserProfile,
      signIn,
      signUp,
      signInWithGoogle,
      signOut,
      updateOwnerProfile,
      isDemoMode,
      toggleDemoMode,
      setDemoMode,
      theme,
      palette,
      toggleTheme,
      apiBaseUrl,
      backendOnline,
      isSyncing,
      lastSyncedAt,
      refreshAllData,
      updateApiBaseUrl,
      rawProjects,
      liveActiveProjects,
      liveProposedPlans,
      liveContractHistory,
      liveBriefs,
      liveIncomingRequests,
      verifiedCompanies,
      liveNotifications,
      liveConversations,
      projectState,
      livePayments,
      liveClientReps,
      liveInspectionTickets,
      liveShareLinks,
      notificationPrefs,
      favoriteCompanyIds,
      capacity,
      unreadNotificationsCount,
      stagesAwaitingApprovalCount,
      sendProjectBrief,
      respondToIncomingRequest,
      acceptProposedPlan,
      sendPlanNegotiationMessage,
      approveProjectStage,
      requestProjectStageFix,
      addProjectStageComment,
      respondToChangeRequest,
      depositProjectEscrow,
      sendChatMessage,
      markConversationRead,
      markNotificationsRead,
      deleteNotification,
      issueStopWorkNotice,
      saveClientReps,
      saveInspectionTickets,
      saveShareLinks,
      createLiveShareLink,
      revokeLiveShareLink,
      saveNotificationPrefs,
      toggleFavoriteCompany,
    ]
  );

  return (
    <OwnerMobileContext.Provider value={value}>
      {children}
    </OwnerMobileContext.Provider>
  );
}

export function useOwnerMobile() {
  const ctx = useContext(OwnerMobileContext);
  if (!ctx) {
    throw new Error('useOwnerMobile must be used within an OwnerMobileProvider');
  }
  return ctx;
}
