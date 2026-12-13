# Vantaged — Comprehensive Project Handoff & Continuation Guide

**Last Updated:** December 2026  
**Workspace Root:** `c:\Users\user\Documents\Programming\Programming\Projects\Vantaged`  
**Package Manager:** `npm` workspaces (**NEVER use `pnpm`** — this repo uses `npm`).  
**Primary Purpose of This Document:** Provide complete architectural context, product goals, PRD/SRD alignment, design system tokens, engineering standards, completed work, lessons learned from past fixes, and an exhaustive backlog (down to the smallest UI and backend details) so any future AI session or engineer can seamlessly continue development without regressing anything.

---

## 1. Project Goal & Product Vision

**Vantaged** (internally specified as *BuildTrack* in early PRD/SRD docs) is a **verified construction oversight, milestone escrow, and site telemetry platform** tailored first for **Nigeria and diaspora property owners**, while meeting global construction-tech standards.

### Core Problems Vantaged Solves
1. **Remote & Diaspora Construction Fraud / Blindness:** Property owners building in Nigeria from abroad or another city often lack reliable proof that paid stages were actually built to spec.
2. **Unstructured Stage Payments:** Contractors receive lump sums without verifiable checklists, GPS-stamped photos/videos, or independent engineering sign-off.
3. **Multi-Party Fragmentation:** Owners, Client Representatives (architects/engineers/family proxies), Construction Company Directors, Site Managers, Office Coordinators, Crew Members, Independent Inspectors, and Platform Compliance Admins need one tamper-evident source of truth.

### Core Value Loop
1. **Company Verification (Admin):** Construction firms apply with CAC RC number, TIN, Director ID, COREN/CORBON licenses, and corporate NUBAN. Vantaged Admin verifies documents and atomically provisions Director credentials.
2. **Project Scoping & Stage Plan:** Owner & Company agree on weighted build stages (basis points `10000 = 100%`), deliverables, checklists, and contract value.
3. **Escrow Funding & Verified Stage Releases (Paystack):** Owner deposits milestone funds into escrow; Company submits GPS-tagged proof media & checklist items; Owner (or authorized Client Rep) inspects and approves; Vantaged deducts its tiered **Escrow Take-Rate (`1.50%` / `1.00%` / `0.75%`)** and disburses the net payout to the company's verified NUBAN via Paystack Transfers.
4. **Live Oversight & Accountability:** Real-time project chat, time-bounded read-only **Live Share Links (`/s/[token]`)** for family/co-investors, **Stop-Work Notices**, **Site Weather & Radar**, **Change Requests**, **48-Hour Dispute Workflows**, and **Crew Rewards**.

---

## 2. Authoritative Reference Documents (`docs/`)

Before making product, schema, pricing, or workflow decisions, consult these source-of-truth files in `docs/`:

| File | Purpose |
|---|---|
| `docs/full_prd.txt` / `docs/BuildTrack_PRD_v1.0.pdf` | Full Product Requirements Document (all roles, modules, PRD codes like CO-3, §5.2, §7.18) |
| `docs/full_srd.txt` / `docs/BuildTrack_SRD_v1.0.pdf` | Full System Requirements Document (architecture, security, storage buckets, RLS, schema conventions) |
| `docs/full_user_flows.txt` / `docs/Vantaged_User_Flows.pdf` | End-to-end user journeys across all portals |
| `docs/vantaged_billing_and_monetization_plan.md` | Subscription tiers (Owner & Contractor), extra project slots, and **tiered Escrow Take-Rate (`1.50%` < ₦50M, `1.00%` ₦50M–₦250M, `0.75%` > ₦250M)** |
| `docs/vantaged_client_reps_and_permissions_architecture.md` | Client Representative architecture & 7 toggleable `ClientRepModule` permissions |
| `docs/vantaged_stage_dispute_workflow.md` | Stage rejection, 48h contractor fix plan, counter-evidence, and Admin arbitration |
| `docs/vantaged_next_steps_roadmap.md` | High-level post-Supabase phased roadmap |
| `packages/db/prisma/schema.prisma` | Canonical PostgreSQL / Prisma 7 schema (50 tables) |

---

## 3. Non-Negotiable Engineering, Design & Industry Standards

Every future change MUST adhere strictly to these standards and lessons learned from earlier fixes:

### 3.1 Vantaged Design System & Tokens (STRICT — Never Deviate)
Always reuse the established dashboard visual tokens and components across `apps/web`, `apps/admin`, and `apps/mobile`:

- **Font Family:** `'Outfit', var(--vt-font-sans), sans-serif` (and monospace for IDs, RC numbers, link codes, amounts where appropriate).
- **Color Tokens:**
  - Primary Brand Indigo (Text / Headers / Dark Surfaces): `var(--vt-color-indigo-900, #261A66)`
  - Primary Brand Orange (CTAs / Active Accents): `var(--vt-color-orange-500, #EF5F18)`
  - Orange Hover / Dark Accent: `var(--vt-color-orange-600, #D84C0B)` / `var(--vt-color-orange-700, #B33C08)`
  - Soft Orange Tint / Active Nav Fill: `var(--vt-color-orange-50, #FFF4EE)` with border `var(--vt-color-orange-200, #FDCAA9)`
  - Canvas Background: `var(--vt-color-background-subtle, #F7F7FA)`
  - Card Surface: `#FFFFFF` (white) with `border-[var(--vt-color-border-default,#E2E0EC)]`
  - Secondary / Muted Text: `var(--vt-color-neutral-500, #7C7894)` / `var(--vt-color-neutral-600, #5E5A7D)` / `var(--vt-color-neutral-400, #A3A0B8)`
  - Success / Verified Green: `var(--vt-color-green-500, #2E9E57)` / `var(--vt-color-green-700, #1F6B3E)`
  - Brand Gradient (Auth split panels & email headers): `linear-gradient(135deg, #261A66 0%, #4D1E7B 28%, #932463 52%, #D53F21 76%, #EF5F18 100%)`
- **Custom Vantaged UI Primitives (NEVER use ugly browser defaults):**
  - Checkboxes: Always use `apps/web/shared/VantagedCheckbox.tsx` (never raw `<input type="checkbox">` on styled pages).
  - Selects: Always use `VantagedSelect.tsx` where styled dropdowns are expected.
  - Tooltips: Always use portaled `VantagedTooltip.tsx` (`z-[99999]`) so tooltips render above EVERYTHING including the sidebar and top navigation bar.
  - Icons: Always use crisp, uniform stroke SVGs (`24x24`, `strokeWidth="2"`). Never use random emojis or mismatched low-quality icons.
- **Copy & Terminology Rules:**
  - **Plain English only** (never French/jargon like "À La Carte" — use plain English like "Additional Project Slots").
  - On the **Company / Contractor Dashboard**, always refer to the property owner as **"Client"** (e.g., "Message Client", not "Message Owner").
  - **Never leak which login field was wrong** (always return generic `"Invalid email or password..."` or `"Invalid credentials or role selection..."` per PRD CO-3).
  - **All modals/popups must fit cleanly within the viewport** (e.g., `max-h-[90vh] overflow-y-auto`, clean alignment, never clipped off-screen).

### 3.2 React, Next.js & TypeScript Industry Standards
- **Zero TypeScript errors:** Always run and pass:
  - `npx tsc --noEmit -p apps/web/tsconfig.json`
  - `npx tsc --noEmit -p apps/admin/tsconfig.json`
  - `npx tsc --noEmit -p apps/mobile/tsconfig.json`
- **No Polling Storms or Effect Loops:**
  - Never trigger `PATCH` / `POST` inside an effect triggered by its own response or `storage` events (this caused an earlier `PATCH /api/conversations` infinite loop and message clearing).
  - Scope `storage` event listeners to specific auth keys, throttle background sync (`>= 15s–30s`), and skip background polling when `document.hidden === true`.
  - When verifying sessions on mount, do NOT re-broadcast `AUTH_CHANGE_EVENT` (use `broadcast = false`).
- **Post-Login Navigation in Next.js 16 App Router:**
  - Always use `window.location.assign("/owner/dashboard")` / `"/contractor/dashboard"` / `"/rep/dashboard"` after cookie-setting auth calls (NOT `router.push`), so the browser sends the newly set HTTP-only cookie and never replays a prefetched `307 /login` redirect.
- **Next.js 16 Turbopack Middleware Caveat:**
  - Editing `middleware.ts` while `next dev` is running can corrupt Turbopack's in-memory route table (causing spurious `404`s). Always restart `next dev` (and clear `.next` if needed) after editing `middleware.ts`.
- **Zero Demo Data / Zero Demo Toggles:**
  - The user explicitly forbade ALL demo data, mock seed arrays, and demo-mode toggles across Owner, Company, Mobile, and Admin. Every screen must show **real live Supabase data** or a clean, well-designed empty state.

### 3.3 Construction-Tracking Industry Standards (Procore / Buildertrend / Fieldwire Parity)
- **Single Source of Truth & Immutable Audit Trails:** Every stage sign-off, rejection, change request, escrow release, bank update, and admin action must be timestamped and attributed to a verified actor.
- **Weighted Progress Accuracy:** Project completion % must derive from real approved stage weights / real approved stage count, never hardcoded mock percentages.
- **Financial Integrity:** Every figure on Transactions, "Where Is Your Money Going", Monthly Spend Forecast, and Stage Payouts must reconcile exactly to real payments, subscriptions, and projects (e.g., Portfolio Investor = ₦65,000, never duplicated).
- **Tamper-Evident Site Evidence:** Site proofs must carry GPS coordinates, timestamp, uploader attribution, and immutable cloud storage paths (Supabase Storage private buckets — never base64 strings stuffed into JSON/localStorage).
- **Least-Privilege Delegation:** Client Representatives start with **all 7 permissions OFF (`false`)** until explicitly enabled by the Property Owner, and every permission must be enforced on the **server** (`403 Forbidden`), not just hidden in the UI.

### 3.4 Supabase Security & Database Rules
- **Authorization strictly via `app_metadata`** (`portal`, `role`, `companyId`, `ownerId`, `repId`, `isRootAdmin`) — **NEVER** trust `user_metadata` for authorization.
- **Server-side session validation strictly via `supabase.auth.getUser()`** (never trust unverified cookies or `getSession()` alone on the server).
- **NEVER expose `SUPABASE_SERVICE_ROLE_KEY`** to client components or mobile bundles.
- **NEVER store or return plaintext passwords** anywhere in code, `.env`, `public` Postgres tables, or JSON files. All passwords live solely in Supabase Auth (`auth.users`, bcrypt-hashed).
- **4 Isolated HTTP-Only Session Cookies** (so Owner, Company, Rep, and Admin can ALL stay signed in simultaneously in one browser on localhost without clobbering each other across ports):
  - Owner (`apps/web`): `sb-vantaged-owner-auth`
  - Company (`apps/web`): `sb-vantaged-contractor-auth`
  - Client Rep (`apps/web`): `sb-vantaged-rep-auth`
  - Admin (`apps/admin`): `sb-vantaged-admin-auth`
- **Row-Level Security:** All 50 tables in `public` have RLS enabled and direct `anon`/`authenticated` PostgREST grants revoked (`packages/db/src/enable-rls.ts`). All DB access goes through Next.js API routes using Prisma (`@vantaged/db`).
- **Trigger Safety:** `public.handle_new_user()` (synced in `enable-rls.ts`) uses `SECURITY DEFINER SET search_path = ''` and generates a unique fallback phone (`+000<id-prefix>`) when `new.phone` is empty so email+password signups never collide on `User.phone`'s `@unique` constraint.
- **PowerShell Password Warning:** When running `packages/db/src/create-admin.ts` on Windows PowerShell, ALWAYS wrap passwords containing `$` in **single quotes `'...'`** so PowerShell does not expand `$` variables.

---

## 4. Monorepo Architecture & Live Infrastructure

```text
Vantaged/
├── apps/
│   ├── web/         # Next.js 16 (port 3000) — Public site, Owner Portal, Company Portal, Client Rep Portal, Live Share Links (/s/[token])
│   ├── admin/       # Next.js 16 (127.0.0.1:3001 — private/localhost only) — Internal Operations & Compliance Console
│   └── mobile/      # Expo React Native — Property Owner Mobile App connected to apps/web port 3000 APIs
├── packages/
│   ├── db/          # Prisma 7 + Supabase Postgres client, PortalStore helpers, RLS script, Storage setup, Admin CLI
│   ├── api-client/
│   ├── config/
│   ├── contracts/
│   ├── core/
│   └── integrations/
└── docs/            # PRDs, SRD, Billing Plan, Architecture Docs, Roadmap, this Handoff.md
```

### Live Supabase Infrastructure (Active & Verified)
- **PostgreSQL 17.12** on Supabase (`aws-0-eu-west-2.pooler.supabase.com:5432`), 50 tables pushed via Prisma 7.10.0, **50/50 RLS enabled**.
- **6 Supabase Storage Buckets** (`packages/db/src/setup-storage.ts`):
  - Private (`public: false`): `proof` (50MB), `receipts` (15MB), `evidence` (25MB), `chat` (15MB), `verification` (15MB).
  - Public (`public: true`): `public` (5MB).
- **Signed Media Delivery:**
  - `POST /api/media/upload-url` (`apps/web`) — returns short-lived signed upload URLs.
  - `GET /api/media/view?bucket=...&path=...` (exists on **BOTH** `apps/web` `:3000` and `apps/admin` `:3001`) — redirects (`302`) to a fresh 1-hour Supabase signed URL.
- **Environment Sync:** `DATABASE_URL`, `DIRECT_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` are configured in root `.env`, `apps/web/.env.local`, and `apps/admin/.env.local`.

---

## 5. Complete Inventory — What Has Been Built & Verified

### 5.1 Backend, Auth & Database (Supabase Migration Steps 1–5 Complete)
- [x] Prisma schema updated (`BankAccount.paystackRecipientCode`, `ShareLink` view/expiry fields, `PortalStore` JSONB table) and pushed to Supabase.
- [x] 50/50 tables RLS-locked (`packages/db/src/enable-rls.ts`) + fixed `public.handle_new_user()` unique-phone trigger.
- [x] Shared Postgres store layer (`packages/db/src/portalStore.ts`, `defaultPricing.ts`) replacing ALL legacy `packages/db/data/*.json` flat-file I/O (`REMAINING_FS_REFS=0` across all Web & Admin API routes; legacy JSON files cleared).
- [x] **Owner Auth (`/api/auth/owners`):** Supabase Auth signup/signin/logout/PATCH + HTTP-only cookie (`sb-vantaged-owner-auth`) + Mobile Bearer token support + `User`/`ClientAccount`/`ClientMember`/`PortalStore` sync.
- [x] **Company Auth (`/api/contractor-accounts`, `/api/auth/contractor`):** Supabase Auth provisioning & sign-in + isolated cookie (`sb-vantaged-contractor-auth`) + PRD CO-3 generic role/password error + suspension enforcement + zero plaintext passwords.
- [x] **Client Rep Auth & Link Codes (`/api/client-reps`, `/api/client-reps/[code]`, `/api/auth/rep`, `/api/rep/actions`):** Unique 7-day `VTG-REP-XXXX-XXXX` codes, isolated cookie (`sb-vantaged-rep-auth`), server-enforced 7-module RBAC (`403` when OFF).
- [x] **Admin Auth & RBAC (`/api/auth`, `/api/admin-users` on port 3001):** Bound to `127.0.0.1:3001`, isolated cookie (`sb-vantaged-admin-auth`), Root `SUPER_ADMIN` CLI (`packages/db/src/create-admin.ts`), `SUPER_ADMIN`-only creation/revocation of operational admins (`403` for ordinary admins; no creating second `SUPER_ADMIN` via UI), self-service email/password updates, full Audit Trail logging.
- [x] **Web & Admin Next.js Middleware:** Protects `/owner/*`, `/contractor/*` (except `/contractor/login`), `/rep/*` (except `/rep/login` & `/rep/join`), and all Admin routes (except `/login` & `/api/auth`).
- [x] **Supabase Storage Signed Uploads:** Wired all 5 web file uploaders (`CompanySignupModal`, `ContractorProjectStageDetailPage`, `DirectorQuickActions`, `ContractorProjectDisputesPage`, `DraggableChatWindow`) — zero base64 `FileReader` or `blob:` URL uploads remaining.
- [x] **Paystack Tiered Escrow Engine:** Implemented `apps/web/shared/vantagedEscrowFees.ts` (`1.50%` / `1.00%` / `0.75%`), NUBAN verification & Paystack `recipient_code` caching, `/api/paystack/initialize`, `/api/paystack/verify`, `/api/paystack/payout`, and `/api/paystack/webhook`.

### 5.2 Owner Web Dashboard (`apps/web/client/Owner dashboard`)
- [x] Clean Owner Signup (`/signup/owner`) and Login (`/login`, auto-routing Reps to `/rep/dashboard` as well).
- [x] All demo data & demo-mode toggles permanently removed (`useDemoMode.ts` locked to `false`; toggles removed from `SidebarNav.tsx`).
- [x] Live `ActiveProjectProgressCard` & `OwnerStatsSummaryCards` driven by real Supabase data.
- [x] Live `OwnerTransactionsPage` — real disbursement totals, 3-month multi-source spend forecast (projects + subscriptions), human-readable titles (e.g., actual plan name), portaled `VantagedTooltip` (`z-[99999]`), clean breakdown without redundant progress bars.
- [x] Movable redesigned `DraggableChatWindow` + bottom-right circular Chat Icon Button (`OwnerFloatingDeskWidget.tsx`) + Project Picker modals for Chat, redesigned compact `SiteWeatherModal`, and `StopWorkNoticeModal`.
- [x] Working Live Share Links (`/api/share-links`, `/api/share-links/[token]`, redesigned `/s/[token]` `PublicShareLinkPage.tsx` with crisp SVGs, real expiration, active viewer heartbeats, accurate stage/update feeds, professional Gmail draft in `ShareLinkModal.tsx`).
- [x] `OwnerNotificationsPage` using `VantagedCheckbox`.
- [x] `OwnerProfileModal` redesigned; `OwnerSettingsPage` fully wired to hydrate & save all fields (name, email, phone, org, state/region, currency, bank, 2FA, password, notification prefs) to Supabase + plain English extra-slot wording.
- [x] `OwnerClientRepsPage` wired to live Supabase `/api/client-reps` & `/api/projects`, generating real `VTG-REP-XXXX-XXXX` link codes + structured Vantaged invitation email (Resend auto-send when configured + pre-filled Gmail / Mail App draft), hiding pending invites until the Rep actually creates their account, and persisting all 7 permission toggles (defaulting to OFF) to Supabase.

### 5.3 Owner Mobile App (`apps/mobile`)
- [x] Connected end-to-end to `apps/web` backend APIs (shared Supabase Auth & Postgres accounts with Web — users created on Web can log in on Mobile and vice versa, seeing the same projects, messages, payments, notifications, share links, and company interactions).
- [x] Removed backend HTTPS button from login screen; generic login error messaging; fixed logout auto-relogin bug.
- [x] All 7 Rep permissions defaulted to `false`.
- [x] Demo data & demo-mode toggles permanently removed (`OwnerMobileContext.tsx`, `OwnerMobileShell.tsx`, `OwnerSettingsPage.tsx`).

### 5.4 Client Representative Portal (`apps/web/app/rep/*`, `apps/web/client/Rep dashboard`)
- [x] Public Link Code activation at `/rep/join?code=VTG-REP-XXXX-XXXX` AND integrated into `/signup/owner` ("Owner Representative" card).
- [x] Representative Login at `/rep/login` (and seamless fallback on `/login`).
- [x] Modular permission-gated `/rep/dashboard` (`RepDashboardClient.tsx`) with live Access Matrix + 7 independent modules (`Site Progress`, `Stage Sign-Off`, `Payments & Escrow`, `Change Requests`, `Builder Chat`, `Share Links`, `Invite People`), auto-syncing permissions on window focus.

### 5.5 Company / Director Dashboard (`apps/web/company/Director dashboard`)
- [x] All demo data & demo-mode toggles permanently removed (`useDirectorDemoMode.ts`, `DirectorSidebarNav.tsx`, `DirectorSettingsPage.tsx`).
- [x] `DirectorQuickActions` upgraded: replaced Corporate Bank & KYC quick action with **Message Client** (ShareLink-style project picker → movable `DraggableChatWindow`), redesigned Quick Action slot picker modal to match Owner Dashboard.
- [x] Bottom-right floating Chat Icon Button mounted in `apps/web/app/contractor/layout.tsx`.
- [x] `DirectorNotificationsPage` upgraded to `VantagedCheckbox`.
- [x] `DirectorSettingsPage` wired to Supabase for Corporate Bank NUBAN + Paystack recipient caching, Legal Update Requests, Subscription/Slots, Contact Info (`phone`, `officeAddress`, `companyEmail`), and Notification Preferences.
- [x] Contractor Signup (`CompanySignupModal.tsx`) uploads verification docs directly to Supabase Storage (`verification` bucket) and submits to Postgres (`contractor-submissions`).

### 5.6 Admin Operations Console (`apps/admin`, `127.0.0.1:3001`)
- [x] Locked down with real Supabase Auth (removed auto-login Super Admin bypass, hardcoded passwords, fake OTP, dev quick-launch buttons, and sidebar role switcher).
- [x] All demo data & demo-mode toggles removed (`AdminSidebar.tsx`, `audit`, `disputes`, `contractors` APIs return clean `[]` when empty).
- [x] Verification Queue (`/verifications`) reads submissions from shared Supabase Postgres, previews uploaded PDFs/images inline + "Open Full Document in New Tab ↗" via `apps/admin/app/api/media/view/route.ts`, and atomically provisions approved Directors in Supabase Auth + Postgres.
- [x] **Settings & Access** (`/settings`) with My Account & Password tab (all admins) and **Admin Team (Super Admin Only)** tab (create/revoke operational admins; server-enforced `403` for non-Super Admins).

---

## 6. Exhaustive Backlog — What Is Yet To Do (Down to the Smallest Details)

### 6.1 Auth, Session Stability & Transactional Email (Cross-Cutting)
- [ ] **Silent Background Session Keep-Alive (Fixes 1-hour JWT rotation logouts):**
  - Implement a single-flight / `BroadcastChannel`-coordinated silent token refresh (~every 45 minutes) across `OwnerAuthGuard`, `ContractorAuthGuard`, `RepDashboardClient`, and `AdminAuthContext` so open tabs never collide on Supabase refresh-token rotation after 1 hour.
  - Also review Supabase Dashboard → Authentication → Settings → JWT expiry / Session timeouts.
- [ ] **Real Automated Transactional Emails (Resend / Custom SMTP):**
  - Add `RESEND_API_KEY` + verified domain `VANTAGED_EMAIL_FROM` (e.g., `noreply@vantaged.app`) to `.env.local` / production env.
  - Wire automatic branded HTML emails (reusing `apps/web/lib/vantagedEmail.ts`) for:
    - Client Rep invitations (already coded for Resend — just needs API key + domain!).
    - Admin-approved Company Director welcome credentials email (currently Admin copies one-time password manually).
    - Contractor Team Member invite credentials email.
    - Live Share Link viewer invitations (`ShareLinkModal.tsx` currently uses Gmail draft).
    - Escrow deposit confirmation & Stage payout receipt emails (Owner + Company).
- [ ] **Forgot Password & Reset Password Flows:**
  - Build `/forgot-password` and `/reset-password` pages for Owner, Company, Client Rep, and Admin using Supabase Auth `resetPasswordForEmail` + `updateUser`.
- [ ] **Mandatory Email Verification Before Public Launch:**
  - Switch `email_confirm: true` on public Owner signup to require real email verification before production launch.
- [ ] **Google OAuth (Optional):**
  - Configure Google OAuth provider in Supabase Dashboard and wire the "Continue with Google" button on `OwnerLoginPage.tsx` via `supabase.auth.signInWithOAuth({ provider: "google" })` (or remove the Google button if email+password only for v1).
- [ ] **Real 2FA / MFA:**
  - Wire the 2FA toggle in `OwnerSettingsPage` and `DirectorSettingsPage` to Supabase Auth TOTP MFA (`supabase.auth.mfa.enroll` / `challenge` / `verify`) instead of just a boolean flag.

### 6.2 Owner Web Dashboard (`apps/web/client/Owner dashboard`) — Smallest Remaining Details
- [ ] **Pending Rep Invite Codes Management Drawer:**
  - `pendingInvites` state is already fetched in `OwnerClientRepsPage.tsx` (hidden from main grid until claimed). Add a compact **"Pending Invites (N)"** button next to "Invite Representative" that opens a small modal so the Owner can re-copy, resend email, regenerate, or revoke an unclaimed Link Code if they closed the generation modal.
- [ ] **Multi-Project Assignment for Client Reps:**
  - Currently the invite modal assigns 1 project to a Rep; add checkboxes/multi-select so an Owner with multiple projects can assign 1, several, or all projects to a Rep and edit assigned projects later from the Rep Detail Modal.
- [ ] **Remove Legacy `localStorage` Mirroring / Full Direct Postgres Hydration:**
  - Audit `vantagedSyncBridge.ts` and `projectStore.ts` to ensure zero stale `localStorage` data can ever override fresh Supabase Postgres data across devices, and eventually remove `INITIAL_CLIENT_REPS` dead constant from `OwnerClientRepsPage.tsx` (unused now since `isDemoMode` is locked `false`, but good to clean up dead code).
- [ ] **Escrow Funding & Payout Confirmation UX:**
  - Ensure `OwnerTransactionsPage` & Stage Approval modal clearly display the live Paystack Escrow Take-Rate (`1.50%` / `1.00%` / `0.75%`) breakdown before Owner confirms a stage release, and generates downloadable/printable PDF receipts backed by real Postgres `payments` records.
- [ ] **Stop-Work Notice End-to-End Sync:**
  - Verify `StopWorkNoticeModal.tsx` persists the stop-work status to Supabase (`projects` + `project-state`), locks stage payouts while active, sends a real notification to the Company Dashboard, and provides a formal "Lift Stop-Work Notice" flow.
- [ ] **Owner Disputes & Punch-List Resolution UI:**
  - Ensure when an Owner rejects a stage twice (per `docs/vantaged_stage_dispute_workflow.md`), it automatically opens a real Dispute record in Supabase (`disputes` store) that immediately appears in **Admin Console → Disputes & Risk Radar**!
- [ ] **Real Site Weather API:**
  - Verify `SiteWeatherModal.tsx` fetches real live weather (e.g. Open-Meteo free API using project city/coordinates) rather than static weather estimates per state.

### 6.3 Owner Mobile App (`apps/mobile`) — Smallest Remaining Details
- [ ] **Sync Mobile Auth with New Cookie/Bearer & Rep Endpoints:**
  - Verify `apps/mobile/src/lib/vantagedApi.ts` sends `Authorization: Bearer <accessToken>` on ALL authenticated endpoints (`/api/auth/owners`, `/api/client-reps`, `/api/media/upload-url`, `/api/projects`, `/api/payments`, `/api/conversations`, `/api/notifications`, `/api/share-links`) and handles token refresh cleanly via Supabase refresh token when the 1-hour access token expires!
- [ ] **Mobile Client Rep Link Code Flow:**
  - Wire `apps/mobile/src/pages/owner dashboard/pages/OwnerRepresentativesPage.tsx` to `GET/POST/PATCH /api/client-reps` so Owners on Mobile can generate `VTG-REP-XXXX-XXXX` link codes, share them via native React Native `Share.share()`, view only activated Reps, and toggle the 7 permissions live in Supabase!
- [ ] **Mobile Media Uploads to Supabase Storage:**
  - Wire any mobile photo/receipt picker to `POST /api/media/upload-url` + direct `PUT` to Supabase Storage.
- [ ] **Mobile Push Notifications (Expo Push Tokens):**
  - Register `Device.pushToken` in Postgres (`Device` table already exists in Prisma schema!) and trigger Expo Push Notifications on stage submissions, chat messages, and payment confirmations.
- [ ] **Expo Manifest Warning & Production Build Config:**
  - Audit `app.json` / `eas.json` assets (icons, splash, fonts) so Expo Go / EAS builds launch cleanly without manifest asset warnings; configure `EXPO_PUBLIC_API_URL` for production.

### 6.4 Client Representative Portal (`apps/web/app/rep/*`, `apps/web/client/Rep dashboard`)
- [ ] **Rep Profile & Password Settings:**
  - Add a "My Profile & Password" modal/tab inside `RepDashboardClient.tsx` so a Rep can update their own name, phone, license number, and password in Supabase Auth.
- [ ] **Link Code Signup Extra Profile Fields:**
  - On `/rep/join` (and `/signup/owner` under Owner Representative), optionally let the Rep fill in their Title, Discipline, Location, and License Number (e.g. COREN/NIA) during activation (backend `POST /api/client-reps/[code]` already supports these fields!).
- [ ] **Rep Floating Chat & Proof Lightbox:**
  - Upgrade the `Builder Chat` module in `RepDashboardClient.tsx` to support file/photo attachments via `uploadFileToVantagedStorage({ bucket: "chat" })`, and add an inline photo/video lightbox viewer inside `Site Progress` and `Stage Sign-Off`.
- [ ] **Rep Stage Sign-Off → Automatic Owner & Company Notifications:**
  - When a Rep approves or flags a stage in `POST /api/rep/actions`, automatically push a notification to both the Owner (`notifications` store) and the Company!
- [ ] **Rep Payments Approval Workflow:**
  - If `managePayments === true`, allow the Rep to trigger/approve milestone escrow releases strictly within `maxEscrowLimit` (calling the Paystack payout split engine when within cap, or routing to Owner for co-approval when above cap).
- [ ] **Rep Mobile Support:**
  - Either make `/rep/dashboard` fully responsive PWA-ready (already mobile-friendly drawer!) or add Rep sign-in mode to `apps/mobile`.

### 6.5 Company / Contractor Dashboard (`apps/web/company/Director dashboard`)
- [ ] **Role-Scoped Views for Non-Director Contractor Roles (Phase 1.2):**
  - Currently all contractor logins land on the Director Dashboard. Build dedicated role-scoped views & navigation restrictions based on `app_metadata.role`:
    - **Site Manager:** Assigned projects only, stage proof uploads, daily site check-ins, checklist completion, site chat (hide corporate bank, subscriptions, team billing).
    - **Office Coordinator:** Project proposals/plans, BOQ/documents, invoices, schedules (hide corporate bank payout edits & team deletion).
    - **Crew Member:** Mobile-friendly assigned tasks, GPS site check-in, and crew points/rewards balance.
- [ ] **Server-Side Role Enforcement on Company APIs:**
  - Require `app_metadata.portal === "contractor"` and `app_metadata.role === "Director"` on sensitive `PATCH /api/contractor-accounts` operations (bank NUBAN changes, subscription plan changes, adding/removing team members).
- [ ] **48-Hour Bank Detail Change Payout Cooldown (`Contractor.paymentsPausedUntil`):**
  - Per SRD/schema, whenever a Company Director updates their Corporate Bank NUBAN, set `paymentsPausedUntil = now + 48h`, display a clear banner in `DirectorSettingsPage` & `ContractorProjectTransactionsPage`, and enforce the 48h hold in `POST /api/paystack/payout`!
- [ ] **Contractor Team Member Provisioning (`DirectorTeamPage.tsx`):**
  - Verify adding a Site Manager / Office Coordinator / Crew Member in `DirectorTeamPage.tsx` calls `POST /api/contractor-accounts` (provisioning real Supabase Auth logins with the right `role`), supports project assignment, and displays a clean copyable credentials/invite card.
- [ ] **Crew Rewards & Points Engine (`DirectorRewardsPage.tsx`):**
  - Wire crew attendance check-ins, on-time stage approvals, and point redemptions to Supabase Postgres (`PointEvent` / `RewardPeriod` or `PortalStore`) with real calculations (zero mock figures).
- [ ] **Company Settings Password Change:**
  - Add a "Change My Password" form in `DirectorSettingsPage.tsx` Security tab backed by Supabase Auth (`PATCH /api/auth/contractor`).
- [ ] **Project Stage Detail — Proof Video/PDF Inline Preview:**
  - Ensure uploaded proof items stored as `/api/media/view?bucket=proof&path=...` render inline previews properly for images, videos, and PDFs across both Company and Owner stage detail views.

### 6.6 Quality Specialist / Independent Inspector Portal *(Optional / v1.1)*
- [ ] Inspector signup & COREN/CORBON accreditation review in Admin.
- [ ] Inspector dispatch workflow from `OwnerInspectorsPage.tsx` (replacing static catalog entries with real verified inspectors from Postgres).
- [ ] Inspector login (`/inspector/login`) & QA/QC checklist + cube test + signed inspection certificate upload.

### 6.7 Admin Operations Console (`apps/admin`, `127.0.0.1:3001`)
- [ ] **Platform Escrow Take-Rate & Revenue Ledger Page:**
  - Add a dedicated Admin view (or section in Subscriptions/Home) summarizing real platform revenue: Subscriptions collected + `1.50%` / `1.00%` / `0.75%` Escrow Take-Rate fees earned from every verified `stage_payout` in `payments`.
- [ ] **Operational Admin Role Permissions Matrix Enforcement:**
  - Currently `SUPER_ADMIN` vs ordinary admins is enforced on `/api/admin-users`. Extend server-side role checks across other Admin endpoints so:
    - `COMPLIANCE_OFFICER` can approve/reject `/api/verifications` & `/api/legal-updates`,
    - `DISPUTES_ARBITRATOR` can mediate/resolve `/api/disputes`,
    - `SUPPORT_SPECIALIST` is read-only + support tickets (cannot suspend contractors or edit pricing).
- [ ] **Admin Audit Logging on Every Mutating Admin Action:**
  - Automatically append audit entries in `audit-trail` whenever Admin approves/rejects a verification, suspends/reinstates a contractor, changes pricing, or resolves a dispute (currently only `/api/admin-users` auto-logs).
- [ ] **Clean Out Unused Dead Mock Files in `apps/admin/data/`:**
  - Remove unused mock arrays like `INITIAL_CONTRACTORS` if no longer referenced anywhere.

### 6.8 Relational Postgres Normalization & Production Launch Hardening
- [ ] **Gradual Normalization from `PortalStore` JSONB → Normalized Relational Prisma Tables:**
  - Right now `User`, `ClientAccount`, `ClientMember`, `Contractor`, `ContractorMember` are populated relationally, while dynamic collections (`projects`, `conversations`, `payments`, `notifications`, `share-links`, `client-reps`, `contractor-submissions`, `project-state`) live in the `PortalStore` JSONB table for zero-regression velocity.
  - Before high-volume scale, migrate high-traffic collections (`Project`, `Stage`, `Payment`, `Conversation`/`Message`, `Notification`, `ShareLink`) to the dedicated relational Prisma tables already pushed in `packages/db/prisma/schema.prisma` (with proper foreign keys, pagination, and Postgres indexes) to eliminate read-modify-write races under concurrent load!
- [ ] **API Auth Hardening on Data Routes:**
  - Enforce server-side session checks (`getUser()`) + ownership verification (`ownerId === user.id` / `companyId === user.app_metadata.companyId`) on `/api/projects`, `/api/project-requests`, `/api/project-state`, `/api/conversations`, `/api/notifications`, `/api/payments`, `/api/share-links`, and `/api/paystack/*` (so no unauthenticated caller can read or mutate another tenant's data).
- [ ] **Rate Limiting & Abuse Protection:**
  - Add rate limiting (e.g. Upstash Redis or edge middleware) on login, signup, link-code verification (`/api/client-reps/[code]`), and public share links (`/api/share-links/[token]`).
- [ ] **Paystack Live Cutover:**
  - Replace `sk_test_` / `pk_test_` with Live Paystack keys, register live webhook URL (`https://<domain>/api/paystack/webhook`), verify HMAC signatures, and test a real ₦100 end-to-end deposit + transfer.
- [ ] **Production Deployment:**
  - `apps/web` → Public HTTPS deployment (Vercel / Cloudflare) with `NEXT_PUBLIC_APP_URL` set.
  - `apps/admin` → Separate private deployment behind **Cloudflare Zero Trust Access**, **Tailscale**, or a **VPC IP allowlist** (never exposed to public DNS).
  - `apps/mobile` → Point `EXPO_PUBLIC_API_URL` to live `apps/web` URL and build with EAS.

---

## 7. Quick Developer Commands Cheat Sheet

```powershell
# Start Web App (port 3000)
npm --workspace web run dev

# Clear stale Turbopack cache if middleware.ts was edited
Remove-Item -Recurse -Force apps/web/.next
npm --workspace web run dev

# Start Admin Console (private localhost 127.0.0.1:3001)
npm --workspace admin run dev

# Start Mobile App (Expo)
npm --workspace mobile run start

# Push Prisma schema changes to Supabase Postgres
Set-Location packages/db; npx prisma db push

# Re-verify RLS on all 50 Postgres tables + safe handle_new_user trigger
npm --workspace @vantaged/db run db:rls

# Create or update Supabase Storage buckets
npx tsx packages/db/src/setup-storage.ts

# Create or update Root Super Admin (USE SINGLE QUOTES around passwords containing $)
npx tsx packages/db/src/create-admin.ts your@email.com 'YourStrongPassword!' "Your Name" SUPER_ADMIN

# Type-check all 3 apps (MUST exit 0 before finishing any task)
npx tsc --noEmit -p apps/web/tsconfig.json
npx tsc --noEmit -p apps/admin/tsconfig.json
npx tsc --noEmit -p apps/mobile/tsconfig.json
```
