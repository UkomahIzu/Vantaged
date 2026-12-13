# Vantaged — Next Steps & Launch Roadmap

**Status:** Core Supabase migration complete (PostgreSQL 17.12 + 50/50 RLS tables, Supabase Auth + isolated HTTP-only cookies across Owner/Company/Admin, all Web & Admin API routes migrated off flat JSON, 6 Supabase Storage buckets + signed uploads, all demo data & demo-mode toggles removed, Web/Mobile/Admin settings persisted to Supabase).

---

## Phase 1 — Remaining User Role Portals

Now that `app_metadata`-based RBAC is live across Supabase Auth, each new role can be built cleanly on top of the existing schema and middleware without rewrites.

### 1.1 Client Representative (Rep) Portal — COMPLETED
- [x] **Invite & Accept Flow:** Owner invites a Rep from `OwnerClientRepsPage` → generates unique `VTG-REP-XXXX-XXXX` Link Code + branded Vantaged invitation email (`/rep/join?code=...`).
- [x] **Rep Signup / Login:** Rep claims code & sets password via Supabase Auth (`app_metadata: { portal: "client_rep", role: "CLIENT_REP", ownerId, repId }`) + isolated `sb-vantaged-rep-auth` cookie + `/rep/login`.
- [x] **Permission-Gated Dashboard (`/rep/dashboard`):** Enforces all 7 toggleable `ClientRepModule` permissions both in UI and on the server (`/api/auth/rep`, `/api/rep/actions`):
  - `VIEW_PROGRESS`
  - `REVIEW_STAGES`
  - `PAYMENTS`
  - `CHANGE_REQUESTS`
  - `MESSAGE_CONTRACTOR`
  - `SHARE_LINKS`
  - `INVITE_PEOPLE`
- [x] **Project Scoping:** Restricts Rep views strictly to assigned projects.

### 1.2 Contractor Team Roles
- [ ] **Role-Scoped Views inside `/contractor/*`:**
  - **Site Manager:** Assigned projects only, stage proof uploads, daily check-ins, checklist updates, and site chat (no billing/bank settings).
  - **Office Coordinator:** Quotations/plans, document packets, invoices, and schedule tracking (no payout bank changes).
  - **Crew Member:** Mobile-friendly assigned tasks, GPS site check-in, and crew rewards/points tracking.
- [ ] **Server-Side Role Enforcement:** Enforce `app_metadata.role` checks on sensitive Company API routes (e.g., only `Director` can edit Corporate Bank NUBAN, manage subscriptions, or add/remove team members).

### 1.3 Quality Specialist / Independent Inspector Portal *(Optional / v1.1)*
- [ ] Inspector verification & COREN/CORBON badge onboarding.
- [ ] Inspection dispatch queue, QA/QC checklists, and tamper-evident sign-off certificates.

---

## Phase 2 — Real Transactional Emails & Password Reset

Replace `mailto:` / Gmail draft links and manual credential handoff with automated transactional email delivery (Resend or Supabase Custom SMTP).

- [ ] **Configure Email Provider:** Connect Resend (or verified custom SMTP) in environment variables and Supabase Auth SMTP settings.
- [ ] **Forgot Password / Reset Flow:** Add `/forgot-password` and `/reset-password` pages for Owner, Company, and Admin using Supabase Auth `resetPasswordForEmail` + `updateUser`.
- [ ] **Automated Platform Emails:**
  - Newly approved Company Director credentials & portal link (triggered from Admin Verification approval).
  - Client Rep & Contractor Team Member invite links.
  - Live Share Link viewer invitations (`ShareLinkModal`).
  - Escrow deposit confirmations & milestone payout receipts.

---

## Phase 3 — Production Hardening & Launch Readiness

### 3.1 Payments & Escrow (Paystack Live)
- [ ] Switch Paystack keys from `sk_test_` / `pk_test_` to Live keys in production environment.
- [ ] Register production Paystack Webhook URL (`/api/paystack/webhook`) and verify HMAC signature handling for `charge.success`, `transfer.success`, `transfer.failed`, and `transfer.reversed`.
- [ ] Remove Paystack Test Mode ₦100,000 cap logic (already auto-disabled when key is not `sk_test_`, verify before launch).
- [ ] Confirm tiered Escrow Take-Rate (`1.50%` / `1.00%` / `0.75%`) ledger reconciliation in Admin.

### 3.2 Auth & Session Security
- [ ] Enable mandatory email confirmation for new Owner signups before public launch.
- [ ] Add rate limiting on login, signup, and share-link endpoints.
- [ ] Add silent background session keep-alive / single-flight refresh handling so multi-tab sessions never get logged out after the 1-hour JWT window.

### 3.3 Deployment Architecture
- [ ] **`apps/web` (Public Portal — Owner, Company, Share Links):** Deploy to Vercel / Cloudflare with production Supabase env vars and custom domain.
- [ ] **`apps/admin` (Internal Operations Console):** Deploy separately behind **Cloudflare Zero Trust Access**, **Tailscale**, or a private VPC/IP allowlist (never exposed to the public internet).
- [ ] **`apps/mobile` (Expo React Native):** Set `EXPO_PUBLIC_API_URL` to the production `apps/web` URL and build production iOS/Android binaries via EAS Build.
