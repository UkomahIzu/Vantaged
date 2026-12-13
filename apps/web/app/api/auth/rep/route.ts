import { NextResponse } from "next/server";
import { prisma, readPortalStore } from "@vantaged/db";
import { createSupabaseServerClient } from "../../../../lib/supabase/server";
import { getOwnerWallet } from "../../../../lib/ownerWallet";
import {
  CLIENT_REPS_STORE_KEY,
  withComputedCodeStatus,
  type StoredClientRep,
} from "../../client-reps/route";

export const dynamic = "force-dynamic";

const GENERIC_REP_AUTH_ERROR =
  "Invalid email or password. Please check your Representative credentials and try again.";

// Per-user server-side guard so concurrent requests never double-spend a Supabase refresh token
const globalRepRefresh = globalThis as unknown as {
  __vantagedRepRefreshCooldown?: Map<string, number>;
  __vantagedRepRefreshInFlight?: Map<string, Promise<number | null>>;
};
const refreshCooldownMap =
  globalRepRefresh.__vantagedRepRefreshCooldown ?? new Map<string, number>();
const refreshInFlightMap =
  globalRepRefresh.__vantagedRepRefreshInFlight ??
  new Map<string, Promise<number | null>>();
globalRepRefresh.__vantagedRepRefreshCooldown = refreshCooldownMap;
globalRepRefresh.__vantagedRepRefreshInFlight = refreshInFlightMap;

function isTransientAuthError(error: any): boolean {
  if (!error) return false;
  const name = String(error.name || "");
  const message = String(error.message || "").toLowerCase();
  const status = typeof error.status === "number" ? error.status : undefined;
  return (
    name === "AuthRetryableFetchError" ||
    status === 0 ||
    (status !== undefined && status >= 500) ||
    message.includes("fetch failed") ||
    message.includes("network") ||
    message.includes("timeout") ||
    message.includes("econnreset") ||
    message.includes("enotfound")
  );
}

/**
 * Loads ALL active Representative mandates for this user directly from Postgres
 * without swallowing DB errors into an empty array.
 */
async function loadRepMandatesStrict(
  userId: string,
  email?: string,
  preferredRepId?: string | null
): Promise<{ activeRep: StoredClientRep | null; mandates: StoredClientRep[] }> {
  const row = await prisma.portalStore.findUnique({
    where: { key: CLIENT_REPS_STORE_KEY },
  });
  const allReps = Array.isArray(row?.data)
    ? (row.data as unknown as StoredClientRep[])
    : [];
  const normalizedEmail = (email || "").trim().toLowerCase();

  // Collect all records belonging to this Rep (exact userId match first, then email fallback)
  const matched = allReps
    .filter(
      (r) =>
        r.repUserId === userId ||
        (!r.repUserId &&
          normalizedEmail &&
          r.email &&
          r.email.trim().toLowerCase() === normalizedEmail)
    )
    .map(withComputedCodeStatus);

  const activeMandates = matched
    .filter((r) => r.status !== "Revoked" && r.codeStatus !== "REVOKED")
    .sort((a, b) => {
      const ta = new Date(a.claimedAt || a.updatedAt || a.createdAt || 0).getTime();
      const tb = new Date(b.claimedAt || b.updatedAt || b.createdAt || 0).getTime();
      return tb - ta;
    });

  if (activeMandates.length === 0) {
    return { activeRep: null, mandates: [] };
  }

  const chosen =
    (preferredRepId
      ? activeMandates.find((r) => r.id === preferredRepId)
      : null) || activeMandates[0];

  return { activeRep: chosen, mandates: activeMandates };
}

async function loadRepRecordStrict(
  userId: string,
  email?: string,
  preferredRepId?: string | null
): Promise<StoredClientRep | null> {
  const { activeRep } = await loadRepMandatesStrict(userId, email, preferredRepId);
  return activeRep;
}

/**
 * Proactively refreshes the Rep's Supabase session when approaching expiry,
 * using a per-user single-flight lock + 60s cooldown so concurrent requests
 * never collide on Supabase refresh-token rotation.
 */
async function maybeProactivelyRefreshRepSession(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  userId: string,
  forceWindowSeconds: number
): Promise<number | null> {
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const currentExpiresAt = sessionData?.session?.expires_at ?? null;
    if (!currentExpiresAt) return null;

    const nowSec = Math.floor(Date.now() / 1000);
    const remainingSec = currentExpiresAt - nowSec;

    // Only proactively rotate when inside the refresh window
    if (remainingSec > forceWindowSeconds) {
      return currentExpiresAt;
    }

    const lastRefreshMs = refreshCooldownMap.get(userId) || 0;
    if (Date.now() - lastRefreshMs < 60_000) {
      return currentExpiresAt;
    }

    const existing = refreshInFlightMap.get(userId);
    if (existing) {
      return await existing;
    }

    const refreshPromise = (async () => {
      try {
        const { data: refreshed, error: refreshErr } =
          await supabase.auth.refreshSession();
        if (!refreshErr && refreshed?.session?.expires_at) {
          refreshCooldownMap.set(userId, Date.now());
          return refreshed.session.expires_at;
        }
        return currentExpiresAt;
      } catch {
        return currentExpiresAt;
      } finally {
        refreshInFlightMap.delete(userId);
      }
    })();

    refreshInFlightMap.set(userId, refreshPromise);
    return await refreshPromise;
  } catch {
    return null;
  }
}

/**
 * GET /api/auth/rep — Returns the authenticated Representative's live profile,
 * Owner-controlled 7-module permissions, and ONLY the scoped project data
 * permitted by those active permissions.
 * Supports `?ping=1` for lightweight silent session keep-alive.
 */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const isPing = searchParams.get("ping") === "1";
    const wantRefresh = searchParams.get("refresh") === "1";
    const requestedRepId = searchParams.get("repId")?.trim() || null;

    const supabase = await createSupabaseServerClient("rep");
    const { data, error } = await supabase.auth.getUser();

    if (error && isTransientAuthError(error)) {
      console.warn("[api/auth/rep] Transient Supabase Auth error:", error.message);
      return NextResponse.json(
        {
          success: false,
          transient: true,
          error: "Temporary authentication sync delay. Keeping session active.",
        },
        { status: 503 }
      );
    }

    if (error || !data.user || data.user.app_metadata?.portal !== "client_rep") {
      return NextResponse.json(
        {
          success: false,
          error: "Representative authentication required.",
          data: null,
        },
        { status: 401 }
      );
    }

    // Proactively refresh the cookie well before the 1-hour JWT window expires
    // (within 35 min on explicit keep-alive ping, or within 20 min on regular sync)
    const sessionExpiresAt = await maybeProactivelyRefreshRepSession(
      supabase,
      data.user.id,
      wantRefresh || isPing ? 35 * 60 : 20 * 60
    );

    const preferredRepId =
      requestedRepId ||
      (typeof data.user.app_metadata?.repId === "string"
        ? data.user.app_metadata.repId
        : null);

    let rep: StoredClientRep | null;
    let mandates: StoredClientRep[] = [];
    try {
      const loaded = await loadRepMandatesStrict(
        data.user.id,
        data.user.email,
        preferredRepId
      );
      rep = loaded.activeRep;
      mandates = loaded.mandates;
    } catch (dbErr) {
      console.error("[api/auth/rep] Transient DB error loading rep:", dbErr);
      return NextResponse.json(
        {
          success: false,
          transient: true,
          error: "Temporary database sync delay. Please try again shortly.",
        },
        { status: 503 }
      );
    }

    if (!rep || rep.status === "Revoked" || rep.codeStatus === "REVOKED") {
      await supabase.auth.signOut();
      return NextResponse.json(
        {
          success: false,
          error: "Your Representative access has been revoked by the Property Owner.",
          data: null,
        },
        { status: 403 }
      );
    }

    if (isPing) {
      return NextResponse.json({
        success: true,
        data: {
          alive: true,
          repId: rep.id,
          sessionExpiresAt,
        },
      });
    }

    const perms = rep.permissions;
    const [allProjects, projectState, allPayments, allConvs, allShareLinks] =
      await Promise.all([
        readPortalStore<any[]>("projects", []),
        readPortalStore<Record<string, any>>("project-state", {}),
        perms.managePayments ? readPortalStore<any[]>("payments", []) : Promise.resolve([]),
        perms.messageContractor
          ? readPortalStore<any[]>("conversations", [])
          : Promise.resolve([]),
        perms.manageShareLinks
          ? readPortalStore<any[]>("share-links", [])
          : Promise.resolve([]),
      ]);

    // Helper to normalize budget strings like "₦500M+" or numbers
    const parseBudgetNumber = (raw: unknown): number => {
      if (typeof raw === "number" && Number.isFinite(raw)) return raw;
      if (!raw) return 0;
      const str = String(raw).replace(/[₦,\s+]/g, "").toUpperCase();
      const m = str.match(/^(\d+(?:\.\d+)?)([KMB])?$/);
      if (!m) {
        const digits = Number(str.replace(/[^\d.]/g, ""));
        return Number.isFinite(digits) ? digits : 0;
      }
      const num = parseFloat(m[1]);
      const mult = m[2] === "B" ? 1e9 : m[2] === "M" ? 1e6 : m[2] === "K" ? 1e3 : 1;
      return Math.round(num * mult);
    };

    const normalizePid = (id: unknown) =>
      String(id || "")
        .trim()
        .toLowerCase()
        .replace(/^(prop-|proj-)/, "");

    // Match Owner's live projects (by ownerId or ownerEmail)
    const repOwnerEmail = (rep.ownerEmail || "").trim().toLowerCase();
    const ownerProjects = allProjects.filter(
      (p) =>
        p?.ownerId === rep.ownerId ||
        (repOwnerEmail &&
          String(p?.ownerEmail || "").trim().toLowerCase() === repOwnerEmail)
    );

    const assignedIds = new Set(
      (rep.assignedProjects || []).map((p) => String(p.id || "").trim().toLowerCase())
    );
    const assignedNormIds = new Set(
      (rep.assignedProjects || []).map((p) => normalizePid(p.id))
    );
    const assignedTitles = new Set(
      (rep.assignedProjects || []).map((p) => String(p.title || "").trim().toLowerCase())
    );

    const wantsAllOwnerSites =
      assignedIds.size === 0 ||
      Array.from(assignedTitles).some(
        (t) =>
          t.includes("all assigned") ||
          t.includes("all active") ||
          t.includes("all site") ||
          t.includes("all project")
      );

    let scopedProjects = wantsAllOwnerSites
      ? ownerProjects
      : ownerProjects.filter((p) => {
          const pid = String(p.id || "").trim().toLowerCase();
          const pNorm = normalizePid(p.id);
          const ptitle = String(p.title || "").trim().toLowerCase();
          return (
            assignedIds.has(pid) ||
            (pNorm && assignedNormIds.has(pNorm)) ||
            assignedTitles.has(ptitle)
          );
        });

    // Fallback: if the Rep was invited before the Owner activated their first project
    // (so assignedProjects held a placeholder), automatically link them to the Owner's live projects.
    if (scopedProjects.length === 0 && ownerProjects.length > 0) {
      scopedProjects = ownerProjects;
    }

    const projectIds = new Set(scopedProjects.map((p) => String(p.id)));
    const projectNormIds = new Set(scopedProjects.map((p) => normalizePid(p.id)));

    // Attach stages ONLY if viewProgress, approveStages, changeRequests, or managePayments is enabled
    const canReadStages = Boolean(
      perms.viewProgress ||
        perms.approveStages ||
        perms.changeRequests ||
        perms.managePayments
    );
    const enrichedProjects = scopedProjects.map((proj) => {
      const rawOwnerStages = canReadStages
        ? projectState[`vantaged_stages_${proj.id}`]
        : [];
      const rawCompanyStages = canReadStages
        ? projectState[`vantaged_cproj_stages_${proj.id}`]
        : [];
      const ownerArr = Array.isArray(rawOwnerStages) ? rawOwnerStages : [];
      const compArr = Array.isArray(rawCompanyStages) ? rawCompanyStages : [];
      const baseStages = ownerArr.length > 0 ? ownerArr : compArr;

      const stagesArr = baseStages.map((stg: any, idx: number) => {
        const compMatch =
          compArr.find((cs: any) => String(cs.id) === String(stg.id)) ||
          compArr[idx] ||
          null;

        const rawChecklist =
          Array.isArray(stg.checklist) && stg.checklist.length > 0
            ? stg.checklist
            : Array.isArray(compMatch?.checklist)
            ? compMatch.checklist
            : [];
        const mergedChecklist = rawChecklist.map((c: any, cIdx: number) => {
          const compItem = Array.isArray(compMatch?.checklist)
            ? compMatch.checklist.find((cc: any) => String(cc.id) === String(c.id)) ||
              compMatch.checklist[cIdx]
            : null;
          return {
            ...c,
            id: c.id || `chk-${idx}-${cIdx}`,
            label: c.label || compItem?.label || "Checklist item",
            requiredProof: c.requiredProof || compItem?.requiredProof,
            isPassed: Boolean(c.isPassed || c.isCompleted || compItem?.isCompleted),
            isCompleted: Boolean(c.isCompleted || c.isPassed || compItem?.isCompleted),
            ownerFlagged: Boolean(c.ownerFlagged || compItem?.ownerFlagged),
            notes: c.notes || compItem?.notes,
          };
        });

        const ownerProofs = Array.isArray(stg.proofMedia)
          ? stg.proofMedia
          : Array.isArray(stg.media)
          ? stg.media
          : [];
        const compProofs = Array.isArray(compMatch?.proofItems)
          ? compMatch.proofItems
          : Array.isArray(stg.proofItems)
          ? stg.proofItems
          : [];
        const proofMap = new Map<string, any>();
        for (const p of [...ownerProofs, ...compProofs]) {
          if (!p) continue;
          const pid = String(p.id || p.url || p.thumbnailUrl || p.title || Math.random());
          if (!proofMap.has(pid)) {
            proofMap.set(pid, {
              id: p.id || pid,
              type: p.type || "photo",
              title: p.title || p.caption || "Site Proof Media",
              caption: p.caption || p.notes || "",
              url: p.url || p.thumbnailUrl || "",
              thumbnailUrl: p.thumbnailUrl || p.url || "",
              gpsCoords: p.gpsCoords || p.location || "",
              uploadedBy: p.uploadedBy || p.authorName || "Site Team",
              uploadedAt: p.uploadedAt || p.capturedAt || p.timestamp || "",
              fileSize: p.fileSize || "",
            });
          }
        }
        const unifiedProofs = Array.from(proofMap.values());

        const ownerComments = Array.isArray(stg.comments) ? stg.comments : [];
        const compComments = Array.isArray(compMatch?.comments) ? compMatch.comments : [];
        const seenCommentKeys = new Set<string>();
        const mergedComments: any[] = [];
        for (const cm of [...ownerComments, ...compComments]) {
          if (!cm) continue;
          const key = `${String(cm.authorName || "")}|${String(cm.text || "").trim()}`;
          if (seenCommentKeys.has(key)) continue;
          seenCommentKeys.add(key);
          mergedComments.push(cm);
        }

        const weightPct =
          Number(stg.weightPercent) ||
          (compMatch?.weightBps ? Math.round(Number(compMatch.weightBps) / 100) : 0);

        return {
          ...stg,
          stageNumber: stg.stageNumber || stg.order || idx + 1,
          description: stg.description || stg.summary || compMatch?.summary || "",
          dueDate: stg.dueDate || compMatch?.dueDate || "Per agreed schedule",
          submittedAt: stg.submittedAt || compMatch?.submittedAt,
          weightPercent: weightPct,
          trancheAmount: Number(stg.trancheAmount || compMatch?.trancheAmount || 0),
          checklist: mergedChecklist,
          proofMedia: unifiedProofs,
          proofItems: unifiedProofs,
          comments: mergedComments,
        };
      });

      const rawCr = perms.changeRequests
        ? projectState[`vantaged_cr_${proj.id}`] ||
          projectState[`vantaged_change_requests_${proj.id}`] ||
          []
        : [];
      const changeRequests = Array.isArray(rawCr) ? rawCr : [];

      // Compute live weighted progress from approved stages if available
      let computedProgress = Number(proj.progressPercent || 0);
      if (stagesArr.length > 0) {
        const totalWeight = stagesArr.reduce(
          (acc: number, s: any) => acc + (Number(s.weightPercent) || 0),
          0
        );
        const approvedWeight = stagesArr
          .filter((s: any) =>
            String(s.status || "").toLowerCase().includes("approved")
          )
          .reduce((acc: number, s: any) => acc + (Number(s.weightPercent) || 0), 0);
        if (totalWeight > 0) {
          computedProgress = Math.round((approvedWeight / totalWeight) * 100);
        } else {
          const approvedCount = stagesArr.filter((s: any) =>
            String(s.status || "").toLowerCase().includes("approved")
          ).length;
          computedProgress = Math.round((approvedCount / stagesArr.length) * 100);
        }
      }

      const stagesTrancheSum = stagesArr.reduce(
        (acc: number, s: any) => acc + Number(s.trancheAmount || 0),
        0
      );
      const resolvedBudget =
        parseBudgetNumber(proj.budgetNaira) ||
        parseBudgetNumber(proj.contractValue) ||
        parseBudgetNumber(proj.budget) ||
        stagesTrancheSum;

      return {
        id: proj.id,
        title: proj.title,
        location: proj.location || "Nigeria",
        category: proj.category || "Residential",
        status: proj.status || "In progress",
        companyName: proj.companyName || proj.contractor?.name || "Assigned Builder",
        companyId: proj.companyId || proj.contractor?.id,
        progressPercent: computedProgress,
        budgetNaira: perms.managePayments ? resolvedBudget : undefined,
        stages: stagesArr,
        changeRequests,
      };
    });

    // Load the linked Owner's live Postgres wallet when Rep has Payments & Escrow permission
    let walletSummary: {
      mainBalanceNaira: number;
      fundedProjectsTotalNaira: number;
      totalDepositedOnVantagedNaira: number;
      projectBalances: Record<string, number>;
    } | undefined;
    let ownerWalletLedger: any[] = [];

    if (perms.managePayments && rep.ownerId) {
      try {
        const wallet = await getOwnerWallet(rep.ownerId, rep.ownerEmail);
        const fundedProjectsTotalNaira = Object.values(wallet.projectBalances || {}).reduce(
          (sum, v) => sum + (Number(v) || 0),
          0
        );
        walletSummary = {
          mainBalanceNaira: wallet.mainBalanceNaira,
          fundedProjectsTotalNaira,
          totalDepositedOnVantagedNaira: wallet.mainBalanceNaira + fundedProjectsTotalNaira,
          projectBalances: wallet.projectBalances || {},
        };
        ownerWalletLedger = Array.isArray(wallet.ledger) ? wallet.ledger : [];
      } catch {
        // non-blocking
      }
    }

    const scopedPaystackPayments = perms.managePayments
      ? allPayments
          .filter((pay) => {
            // Only include verified/completed payments (never PENDING/FAILED abandoned checkouts)
            const st = String(pay?.status || "").toUpperCase();
            if (st !== "SUCCESS" && st !== "TRANSFERRED") return false;
            const matchesOwner =
              pay?.metadata?.ownerId === rep.ownerId ||
              pay?.ownerId === rep.ownerId ||
              (repOwnerEmail &&
                String(pay?.email || pay?.customerEmail || "")
                  .trim()
                  .toLowerCase() === repOwnerEmail);
            if (!matchesOwner) return false;
            if (projectIds.size === 0 || !pay?.metadata?.projectId) return true;
            const pid = String(pay.metadata.projectId);
            return projectIds.has(pid) || projectNormIds.has(normalizePid(pid));
          })
          .map((pay) => {
            const purpose = String(pay?.purpose || "").toLowerCase();
            const isDeposit =
              purpose === "wallet_deposit" ||
              purpose === "escrow_deposit" ||
              purpose.includes("deposit");
            return {
              ...pay,
              isDeposit,
              status: isDeposit ? "LOCKED_IN_ESCROW" : pay.status,
              metadata: {
                ...(pay.metadata || {}),
                projectTitle:
                  pay?.metadata?.projectTitle ||
                  (purpose === "wallet_deposit" ? "Main Vantaged Account" : "Vantaged Account"),
                stageTitle:
                  pay?.metadata?.stageTitle ||
                  (purpose === "wallet_deposit"
                    ? "Deposit to Main Vantaged Account"
                    : purpose === "escrow_deposit"
                    ? "Escrow Deposit"
                    : "Verified Payment"),
              },
            };
          })
      : [];

    // Include Owner's live wallet ledger entries (Main deposits, Main→Project transfers, Surplus refunds)
    const walletLedgerPayments: any[] = [];
    const seenRefs = new Set(
      scopedPaystackPayments.map((p: any) => String(p.reference || p.id || ""))
    );
    if (perms.managePayments) {
      for (const entry of ownerWalletLedger) {
        const refKey = String(entry.reference || entry.id || "");
        if (!refKey || seenRefs.has(refKey)) continue;
        seenRefs.add(refKey);
        const isDisbursement = entry.type === "STAGE_DISBURSEMENT";
        walletLedgerPayments.push({
          id: entry.id || refKey,
          reference: refKey,
          purpose: isDisbursement ? "stage_payout" : "wallet_deposit",
          isDeposit: !isDisbursement,
          amountNaira: Number(entry.amountNaira || 0),
          status: isDisbursement ? "DISBURSED" : "LOCKED_IN_ESCROW",
          createdAt: entry.createdAt || new Date().toISOString(),
          metadata: {
            ownerId: rep.ownerId,
            projectId: entry.projectId || "general",
            projectTitle:
              entry.type === "WALLET_DEPOSIT"
                ? "Main Vantaged Account"
                : entry.projectTitle || "Building Project",
            stageTitle:
              entry.type === "WALLET_DEPOSIT"
                ? "Deposit to Main Vantaged Account"
                : entry.type === "PROJECT_TRANSFER"
                ? `Transfer to ${entry.projectTitle || "Project"} Escrow`
                : entry.type === "PROJECT_REFUND"
                ? `Unused Escrow Returned from ${entry.projectTitle || "Project"}`
                : entry.stageTitle || "Stage Payout",
          },
        });
      }
    }

    // Also include active/funded/disbursed project tranches from `vantaged_tranches_${proj.id}`
    // so Rep's Payments & Escrow matches the Owner Dashboard's exact financial figures
    const tranchePayments: any[] = [];
    if (perms.managePayments) {
      for (const proj of scopedProjects) {
        const rawTranches = projectState[`vantaged_tranches_${proj.id}`];
        if (!Array.isArray(rawTranches)) continue;
        for (const tr of rawTranches) {
          const rawStatus = String(tr.status || "Scheduled").toLowerCase();
          // Skip uninitiated "Scheduled" tranches from Payment History (they appear in the 3-month forecast)
          if (rawStatus === "scheduled" || rawStatus === "upcoming") continue;
          const refKey = String(tr.bankSessionId || tr.reference || `${proj.id}-${tr.id}`);
          if (seenRefs.has(refKey)) continue;
          seenRefs.add(refKey);

          const isHeld =
            rawStatus.includes("held") ||
            rawStatus.includes("escrow") ||
            rawStatus.includes("deposited") ||
            rawStatus.includes("funded");
          const isWaiting =
            rawStatus.includes("confirm") ||
            rawStatus.includes("waiting") ||
            rawStatus.includes("sent") ||
            (rawStatus.includes("paid") && tr.contractorConfirmed === false);

          const normalizedStatus = isHeld
            ? "LOCKED_IN_ESCROW"
            : isWaiting
            ? "AWAITING_CONFIRMATION"
            : "DISBURSED";

          tranchePayments.push({
            id: tr.id || refKey,
            reference: refKey,
            purpose: isHeld ? "escrow_deposit" : "stage_payout",
            isDeposit: isHeld,
            amountNaira: Number(tr.amount || 0),
            status: normalizedStatus,
            createdAt: tr.paidAt || tr.updatedAt || proj.updatedAt || new Date().toISOString(),
            metadata: {
              ownerId: rep.ownerId,
              projectId: proj.id,
              projectTitle: proj.title,
              stageTitle: tr.stageLinked || tr.title || "Milestone Tranche",
              paymentType: tr.paymentMethod || "stage_payout",
            },
          });
        }
      }
    }

    const scopedPayments = [
      ...scopedPaystackPayments,
      ...walletLedgerPayments,
      ...tranchePayments,
    ].sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

    const scopedConversations = perms.messageContractor
      ? allConvs.filter((c) => {
          const matchesOwner = !c.ownerId || c.ownerId === rep.ownerId;
          if (!matchesOwner) return false;
          if (projectIds.size === 0 || !c.projectId) return true;
          const cid = String(c.projectId);
          return projectIds.has(cid) || projectNormIds.has(normalizePid(cid));
        })
      : [];

    const scopedShareLinks = perms.manageShareLinks
      ? allShareLinks.filter((l) => {
          if (l.ownerId !== rep.ownerId) return false;
          if (projectIds.size === 0 || !l.projectId) return true;
          const lid = String(l.projectId);
          return projectIds.has(lid) || projectNormIds.has(normalizePid(lid));
        })
      : [];

    const mandateSummaries = mandates.map((m) => ({
      id: m.id,
      ownerId: m.ownerId,
      ownerName: m.ownerName,
      ownerEmail: m.ownerEmail,
      title: m.title,
      discipline: m.discipline,
      assignedProjectsCount: Array.isArray(m.assignedProjects)
        ? m.assignedProjects.length
        : 0,
    }));

    return NextResponse.json({
      success: true,
      data: {
        rep,
        mandates: mandateSummaries,
        projects: enrichedProjects,
        payments: scopedPayments,
        walletSummary,
        conversations: scopedConversations,
        shareLinks: scopedShareLinks,
        sessionExpiresAt,
      },
    });
  } catch (err) {
    console.error("[api/auth/rep] GET error:", err);
    return NextResponse.json(
      { success: false, transient: true, error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const action = (body?.action || "signin") as "signin" | "logout";
    const supabase = await createSupabaseServerClient("rep");

    if (action === "logout") {
      await supabase.auth.signOut();
      return NextResponse.json({ success: true });
    }

    const email = String(body?.email || "").trim().toLowerCase();
    const password = String(body?.password || "");

    if (!email || !password) {
      return NextResponse.json(
        { success: false, error: GENERIC_REP_AUTH_ERROR },
        { status: 401 }
      );
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error || !data.user) {
      return NextResponse.json(
        { success: false, error: GENERIC_REP_AUTH_ERROR },
        { status: 401 }
      );
    }

    if (data.user.app_metadata?.portal !== "client_rep") {
      await supabase.auth.signOut();
      return NextResponse.json(
        { success: false, error: GENERIC_REP_AUTH_ERROR },
        { status: 401 }
      );
    }

    let rep: StoredClientRep | null;
    try {
      rep = await loadRepRecordStrict(data.user.id, email);
    } catch (dbErr) {
      console.error("[api/auth/rep] POST DB error loading rep:", dbErr);
      return NextResponse.json(
        {
          success: false,
          transient: true,
          error: "Temporary database issue while signing in. Please try again.",
        },
        { status: 503 }
      );
    }

    if (!rep || rep.status === "Revoked" || rep.codeStatus === "REVOKED") {
      await supabase.auth.signOut();
      return NextResponse.json(
        {
          success: false,
          error: "Your Representative access has been revoked by the Property Owner.",
        },
        { status: 403 }
      );
    }

    await prisma.user
      .update({
        where: { id: data.user.id },
        data: { lastLoginAt: new Date() },
      })
      .catch(() => {});

    return NextResponse.json({
      success: true,
      data: {
        repId: rep.id,
        userId: data.user.id,
        name: rep.name,
        email: rep.email,
        ownerName: rep.ownerName,
        permissions: rep.permissions,
      },
    });
  } catch (err) {
    console.error("[api/auth/rep] POST error:", err);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  try {
    const supabase = await createSupabaseServerClient("rep");
    await supabase.auth.signOut();
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[api/auth/rep] DELETE error:", err);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}
