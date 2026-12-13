import { listPortalStoreByPrefix, readPortalStore, writePortalStore } from "@vantaged/db";

export interface WalletLedgerEntry {
  id: string;
  type:
    | "WALLET_DEPOSIT"
    | "PROJECT_TRANSFER"
    | "DIRECT_PROJECT_DEPOSIT"
    | "STAGE_DISBURSEMENT"
    | "PROJECT_REFUND"
    | "WALLET_WITHDRAWAL";
  amountNaira: number;
  reference: string;
  channel?: string;
  projectId?: string;
  projectTitle?: string;
  stageId?: string;
  stageTitle?: string;
  notes?: string;
  createdAt: string;
}

export interface OwnerWalletRecord {
  ownerId: string;
  ownerEmail?: string;
  mainBalanceNaira: number;
  projectBalances: Record<string, number>;
  ledger: WalletLedgerEntry[];
  updatedAt: string;
}

export function normalizeWalletProjectKey(projectId: string): string {
  return String(projectId || "").trim();
}

function bareProjectId(projectId: string): string {
  return String(projectId || "")
    .trim()
    .toLowerCase()
    .replace(/^(proj-|prop-)/, "");
}

function walletKey(ownerId: string): string {
  return `owner_wallet:${ownerId}`;
}

export async function resolveOwnerIdByEmail(email?: string): Promise<string | null> {
  const norm = String(email || "").trim().toLowerCase();
  if (!norm) return null;
  const rows = await listPortalStoreByPrefix<any>("owner_profile:");
  const matched = rows.find(
    ({ data }) => String(data?.email || "").trim().toLowerCase() === norm
  );
  if (matched) {
    return matched.data?.id || matched.key.replace(/^owner_profile:/, "");
  }
  return null;
}

export async function getOwnerWallet(
  ownerId: string,
  ownerEmail?: string
): Promise<OwnerWalletRecord> {
  const existing = await readPortalStore<OwnerWalletRecord | null>(
    walletKey(ownerId),
    null
  );
  if (existing && typeof existing === "object") {
    return {
      ownerId,
      ownerEmail: existing.ownerEmail || ownerEmail,
      mainBalanceNaira: Math.max(0, Number(existing.mainBalanceNaira) || 0),
      projectBalances:
        existing.projectBalances && typeof existing.projectBalances === "object"
          ? existing.projectBalances
          : {},
      ledger: Array.isArray(existing.ledger) ? existing.ledger : [],
      updatedAt: existing.updatedAt || new Date().toISOString(),
    };
  }
  return {
    ownerId,
    ownerEmail,
    mainBalanceNaira: 0,
    projectBalances: {},
    ledger: [],
    updatedAt: new Date().toISOString(),
  };
}

export async function saveOwnerWallet(wallet: OwnerWalletRecord): Promise<OwnerWalletRecord> {
  const next: OwnerWalletRecord = {
    ...wallet,
    mainBalanceNaira: Math.max(0, Math.round(Number(wallet.mainBalanceNaira) || 0)),
    updatedAt: new Date().toISOString(),
  };
  await writePortalStore(walletKey(wallet.ownerId), next);
  return next;
}

/**
 * Resolves the stored balance for a project, matching canonical or bare IDs safely.
 */
export function readProjectBalanceFromWallet(
  wallet: OwnerWalletRecord,
  projectId: string
): { key: string; balance: number } {
  const canonical = normalizeWalletProjectKey(projectId);
  if (typeof wallet.projectBalances[canonical] === "number") {
    return { key: canonical, balance: Math.max(0, wallet.projectBalances[canonical]) };
  }
  const targetBare = bareProjectId(canonical);
  for (const [k, val] of Object.entries(wallet.projectBalances || {})) {
    if (bareProjectId(k) === targetBare && typeof val === "number") {
      return { key: k, balance: Math.max(0, val) };
    }
  }
  return { key: canonical, balance: 0 };
}

export async function creditMainWalletFromPaystack(params: {
  ownerId: string;
  ownerEmail?: string;
  amountNaira: number;
  reference: string;
  channel?: string;
}): Promise<{ wallet: OwnerWalletRecord; alreadyApplied: boolean }> {
  const amount = Math.round(Number(params.amountNaira) || 0);
  const wallet = await getOwnerWallet(params.ownerId, params.ownerEmail);
  if (
    amount <= 0 ||
    wallet.ledger.some((e) => e.reference === params.reference && e.type === "WALLET_DEPOSIT")
  ) {
    return { wallet, alreadyApplied: true };
  }

  const entry: WalletLedgerEntry = {
    id: `wdep-${Date.now()}`,
    type: "WALLET_DEPOSIT",
    amountNaira: amount,
    reference: params.reference,
    channel: params.channel || "paystack",
    notes: `Deposited ₦${amount.toLocaleString("en-NG")} from bank/card via Paystack into Main Vantaged Account.`,
    createdAt: new Date().toISOString(),
  };

  wallet.mainBalanceNaira += amount;
  wallet.ledger = [entry, ...wallet.ledger].slice(0, 200);
  const saved = await saveOwnerWallet(wallet);
  return { wallet: saved, alreadyApplied: false };
}

export async function creditProjectEscrowFromPaystack(params: {
  ownerId: string;
  ownerEmail?: string;
  projectId: string;
  projectTitle?: string;
  amountNaira: number;
  reference: string;
  channel?: string;
}): Promise<{ wallet: OwnerWalletRecord; alreadyApplied: boolean; projectBalanceNaira: number }> {
  const amount = Math.round(Number(params.amountNaira) || 0);
  const wallet = await getOwnerWallet(params.ownerId, params.ownerEmail);
  const { key, balance } = readProjectBalanceFromWallet(wallet, params.projectId);

  if (
    amount <= 0 ||
    wallet.ledger.some(
      (e) => e.reference === params.reference && e.type === "DIRECT_PROJECT_DEPOSIT"
    )
  ) {
    return { wallet, alreadyApplied: true, projectBalanceNaira: balance };
  }

  const nextProjectBalance = balance + amount;
  wallet.projectBalances = {
    ...wallet.projectBalances,
    [key]: nextProjectBalance,
  };

  const entry: WalletLedgerEntry = {
    id: `pdep-${Date.now()}`,
    type: "DIRECT_PROJECT_DEPOSIT",
    amountNaira: amount,
    reference: params.reference,
    channel: params.channel || "paystack",
    projectId: key,
    projectTitle: params.projectTitle || "Building Project",
    notes: `Funded ₦${amount.toLocaleString("en-NG")} directly into ${
      params.projectTitle || "project"
    } escrow via Paystack.`,
    createdAt: new Date().toISOString(),
  };

  wallet.ledger = [entry, ...wallet.ledger].slice(0, 200);
  const saved = await saveOwnerWallet(wallet);
  return { wallet: saved, alreadyApplied: false, projectBalanceNaira: nextProjectBalance };
}

export async function transferMainToProject(params: {
  ownerId: string;
  ownerEmail?: string;
  projectId: string;
  projectTitle?: string;
  amountNaira: number;
}): Promise<
  | {
      ok: true;
      wallet: OwnerWalletRecord;
      reference: string;
      projectBalanceNaira: number;
    }
  | {
      ok: false;
      error: string;
      availableMainBalanceNaira: number;
    }
> {
  const amount = Math.round(Number(params.amountNaira) || 0);
  const wallet = await getOwnerWallet(params.ownerId, params.ownerEmail);

  if (amount < 100) {
    return {
      ok: false,
      error: "Minimum transfer amount is ₦100.",
      availableMainBalanceNaira: wallet.mainBalanceNaira,
    };
  }

  if (wallet.mainBalanceNaira < amount) {
    return {
      ok: false,
      error: `Insufficient funds in your Main Vantaged Account (Available: ₦${wallet.mainBalanceNaira.toLocaleString(
        "en-NG"
      )}, Requested: ₦${amount.toLocaleString(
        "en-NG"
      )}). Please deposit funds from your bank via Paystack first.`,
      availableMainBalanceNaira: wallet.mainBalanceNaira,
    };
  }

  const { key, balance } = readProjectBalanceFromWallet(wallet, params.projectId);
  const nextProjectBalance = balance + amount;
  const reference = `VTG-TRF-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;

  wallet.mainBalanceNaira -= amount;
  wallet.projectBalances = {
    ...wallet.projectBalances,
    [key]: nextProjectBalance,
  };

  const entry: WalletLedgerEntry = {
    id: `wtrf-${Date.now()}`,
    type: "PROJECT_TRANSFER",
    amountNaira: amount,
    reference,
    channel: "vantaged_wallet",
    projectId: key,
    projectTitle: params.projectTitle || "Building Project",
    notes: `Transferred ₦${amount.toLocaleString("en-NG")} from Main Vantaged Account to ${
      params.projectTitle || "Project"
    } Escrow Account.`,
    createdAt: new Date().toISOString(),
  };

  wallet.ledger = [entry, ...wallet.ledger].slice(0, 200);
  const saved = await saveOwnerWallet(wallet);
  return {
    ok: true,
    wallet: saved,
    reference,
    projectBalanceNaira: nextProjectBalance,
  };
}

export async function debitProjectEscrowForStage(params: {
  ownerId: string;
  projectId: string;
  projectTitle?: string;
  stageId: string;
  stageTitle: string;
  amountNaira: number;
  reference: string;
}): Promise<
  | {
      ok: true;
      wallet: OwnerWalletRecord;
      remainingProjectBalanceNaira: number;
      alreadyDebited: boolean;
    }
  | {
      ok: false;
      availableBalanceNaira: number;
      requiredAmountNaira: number;
      error: string;
    }
> {
  const required = Math.max(0, Math.round(Number(params.amountNaira) || 0));
  const wallet = await getOwnerWallet(params.ownerId);
  const { key, balance } = readProjectBalanceFromWallet(wallet, params.projectId);

  // Idempotency guard: if this exact stage was already debited, don't double-debit
  const existingDebit = wallet.ledger.find(
    (e) =>
      e.type === "STAGE_DISBURSEMENT" &&
      bareProjectId(e.projectId || "") === bareProjectId(params.projectId) &&
      String(e.stageId || "") === String(params.stageId)
  );
  if (existingDebit) {
    return {
      ok: true,
      wallet,
      remainingProjectBalanceNaira: balance,
      alreadyDebited: true,
    };
  }

  if (required > 0 && balance < required) {
    return {
      ok: false,
      availableBalanceNaira: balance,
      requiredAmountNaira: required,
      error: `Insufficient funds in this project's escrow account (Available: ₦${balance.toLocaleString(
        "en-NG"
      )}, Required for ${params.stageTitle}: ₦${required.toLocaleString(
        "en-NG"
      )}). Transfer funds from your Main Vantaged Account or deposit via Paystack before approving this stage.`,
    };
  }

  const remaining = Math.max(0, balance - required);
  wallet.projectBalances = {
    ...wallet.projectBalances,
    [key]: remaining,
  };

  if (required > 0) {
    const entry: WalletLedgerEntry = {
      id: `sdisb-${Date.now()}`,
      type: "STAGE_DISBURSEMENT",
      amountNaira: required,
      reference: params.reference,
      channel: "paystack_escrow",
      projectId: key,
      projectTitle: params.projectTitle || "Building Project",
      stageId: params.stageId,
      stageTitle: params.stageTitle,
      notes: `Released ₦${required.toLocaleString("en-NG")} from ${
        params.projectTitle || "project"
      } escrow for approved stage "${params.stageTitle}".`,
      createdAt: new Date().toISOString(),
    };
    wallet.ledger = [entry, ...wallet.ledger].slice(0, 200);
  }

  const saved = await saveOwnerWallet(wallet);
  return {
    ok: true,
    wallet: saved,
    remainingProjectBalanceNaira: remaining,
    alreadyDebited: false,
  };
}

/**
 * Automatically sweeps any remaining unused escrow balance from a 100% completed project
 * back into the Owner's Main Vantaged Account.
 */
export async function refundRemainingProjectEscrowToMain(params: {
  ownerId: string;
  projectId: string;
  projectTitle?: string;
}): Promise<{
  refundedAmountNaira: number;
  reference?: string;
  wallet: OwnerWalletRecord;
}> {
  const wallet = await getOwnerWallet(params.ownerId);
  const { key, balance } = readProjectBalanceFromWallet(wallet, params.projectId);
  const surplus = Math.max(0, Math.round(balance));

  if (surplus <= 0) {
    return { refundedAmountNaira: 0, wallet };
  }

  const reference = `VTG-REF-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
  wallet.projectBalances = {
    ...wallet.projectBalances,
    [key]: 0,
  };
  wallet.mainBalanceNaira += surplus;

  const entry: WalletLedgerEntry = {
    id: `wref-${Date.now()}`,
    type: "PROJECT_REFUND",
    amountNaira: surplus,
    reference,
    channel: "vantaged_wallet",
    projectId: key,
    projectTitle: params.projectTitle || "Completed Project",
    notes: `Project completed: ₦${surplus.toLocaleString(
      "en-NG"
    )} remaining unused escrow balance automatically returned from ${
      params.projectTitle || "project"
    } to your Main Vantaged Account.`,
    createdAt: new Date().toISOString(),
  };

  wallet.ledger = [entry, ...wallet.ledger].slice(0, 200);
  const saved = await saveOwnerWallet(wallet);
  return {
    refundedAmountNaira: surplus,
    reference,
    wallet: saved,
  };
}

/**
 * Debits unallocated cash from the Owner's Main Vantaged Account for a bank withdrawal.
 * Never touches funds locked inside active project escrow accounts.
 */
export async function debitMainWalletForWithdrawal(params: {
  ownerId: string;
  ownerEmail?: string;
  amountNaira: number;
  bankName: string;
  accountNumberMasked: string;
  accountName: string;
  reference: string;
}): Promise<
  | { ok: true; wallet: OwnerWalletRecord }
  | { ok: false; availableMainBalanceNaira: number; error: string }
> {
  const amount = Math.round(Number(params.amountNaira) || 0);
  const wallet = await getOwnerWallet(params.ownerId, params.ownerEmail);

  if (amount < 1000) {
    return {
      ok: false,
      availableMainBalanceNaira: wallet.mainBalanceNaira,
      error: "Minimum withdrawal amount is ₦1,000.",
    };
  }

  if (wallet.mainBalanceNaira < amount) {
    return {
      ok: false,
      availableMainBalanceNaira: wallet.mainBalanceNaira,
      error: `Insufficient funds in your Main Vantaged Account (Available: ₦${wallet.mainBalanceNaira.toLocaleString(
        "en-NG"
      )}, Requested: ₦${amount.toLocaleString("en-NG")}).`,
    };
  }

  wallet.mainBalanceNaira -= amount;
  const entry: WalletLedgerEntry = {
    id: `wwdr-${Date.now()}`,
    type: "WALLET_WITHDRAWAL",
    amountNaira: amount,
    reference: params.reference,
    channel: "paystack_transfer",
    projectTitle: "Main Vantaged Account",
    stageTitle: `Bank Withdrawal · ${params.bankName} (${params.accountNumberMasked})`,
    notes: `Withdrew ₦${amount.toLocaleString("en-NG")} from Main Vantaged Account to ${
      params.accountName
    } — ${params.bankName} (${params.accountNumberMasked}).`,
    createdAt: new Date().toISOString(),
  };

  wallet.ledger = [entry, ...wallet.ledger].slice(0, 200);
  const saved = await saveOwnerWallet(wallet);
  return { ok: true, wallet: saved };
}
