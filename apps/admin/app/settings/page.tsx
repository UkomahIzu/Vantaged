"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useAdminAuth } from "../../context/AdminAuthContext";
import { IconShield } from "../../components/AdminIcons";
import type { AdminRole } from "../../types/admin";

interface ManagedAdminRow {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  isRootAdmin: boolean;
  createdAt: string;
  lastSignInAt: string | null;
}

const ROLE_LABELS: Record<AdminRole, string> = {
  SUPER_ADMIN: "Super Admin",
  COMPLIANCE_OFFICER: "Compliance Officer",
  DISPUTES_ARBITRATOR: "Disputes Arbitrator",
  SUPPORT_SPECIALIST: "Support Specialist",
};

export default function AdminSettingsPage() {
  const { user, refreshUser } = useAdminAuth();
  const isSuperAdmin = user?.role === "SUPER_ADMIN";

  const [activeTab, setActiveTab] = useState<"account" | "team">("account");

  // ── Tab 1: Own Account & Password ──
  const [fullName, setFullName] = useState(user?.name || "");
  const [newEmail, setNewEmail] = useState(user?.email || "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingAccount, setSavingAccount] = useState(false);
  const [accountMsg, setAccountMsg] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // ── Tab 2: Admin Team (SUPER_ADMIN only) ──
  const [admins, setAdmins] = useState<ManagedAdminRow[]>([]);
  const [loadingTeam, setLoadingTeam] = useState(false);
  const [teamMsg, setTeamMsg] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [staffName, setStaffName] = useState("");
  const [staffEmail, setStaffEmail] = useState("");
  const [staffPassword, setStaffPassword] = useState("");
  const [staffRole, setStaffRole] = useState<
    "COMPLIANCE_OFFICER" | "DISPUTES_ARBITRATOR" | "SUPPORT_SPECIALIST"
  >("COMPLIANCE_OFFICER");
  const [creatingStaff, setCreatingStaff] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      setFullName(user.name);
      setNewEmail(user.email);
    }
  }, [user]);

  const fetchAdmins = useCallback(async () => {
    if (!isSuperAdmin) return;
    setLoadingTeam(true);
    try {
      const res = await fetch("/api/admin-users", {
        cache: "no-store",
        credentials: "same-origin",
      });
      const json = await res.json();
      if (res.ok && json?.success && Array.isArray(json.data)) {
        setAdmins(json.data);
      }
    } finally {
      setLoadingTeam(false);
    }
  }, [isSuperAdmin]);

  useEffect(() => {
    if (isSuperAdmin && activeTab === "team") {
      fetchAdmins();
    }
  }, [isSuperAdmin, activeTab, fetchAdmins]);

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setAccountMsg(null);

    if (newPassword && newPassword !== confirmPassword) {
      setAccountMsg({ type: "error", text: "New passwords do not match." });
      return;
    }

    setSavingAccount(true);
    try {
      const res = await fetch("/api/admin-users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          fullName: fullName.trim(),
          newEmail: newEmail.trim().toLowerCase(),
          currentPassword: currentPassword || undefined,
          newPassword: newPassword || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        setAccountMsg({
          type: "error",
          text: json?.error || "Failed to update account.",
        });
        return;
      }

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      await refreshUser();
      setAccountMsg({
        type: "success",
        text: "Your admin credentials and profile have been updated in Supabase Auth.",
      });
    } catch {
      setAccountMsg({ type: "error", text: "Network error while saving." });
    } finally {
      setSavingAccount(false);
    }
  };

  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setTeamMsg(null);
    setCreatingStaff(true);
    try {
      const res = await fetch("/api/admin-users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          fullName: staffName.trim(),
          email: staffEmail.trim().toLowerCase(),
          password: staffPassword,
          role: staffRole,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        setTeamMsg({
          type: "error",
          text: json?.error || "Failed to create admin account.",
        });
        return;
      }

      setStaffName("");
      setStaffEmail("");
      setStaffPassword("");
      setTeamMsg({
        type: "success",
        text: `Created ${ROLE_LABELS[staffRole]} login for ${json.data.email}. They cannot create or revoke other admins.`,
      });
      await fetchAdmins();
    } catch {
      setTeamMsg({ type: "error", text: "Network error while creating admin." });
    } finally {
      setCreatingStaff(false);
    }
  };

  const handleRevokeAdmin = async (target: ManagedAdminRow) => {
    if (!confirm(`Revoke Admin Console access for ${target.name} (${target.email})?`)) {
      return;
    }
    setRevokingId(target.id);
    setTeamMsg(null);
    try {
      const res = await fetch(`/api/admin-users?id=${encodeURIComponent(target.id)}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        setTeamMsg({
          type: "error",
          text: json?.error || "Failed to revoke admin account.",
        });
        return;
      }
      setTeamMsg({
        type: "success",
        text: `Revoked access for ${target.email}.`,
      });
      await fetchAdmins();
    } finally {
      setRevokingId(null);
    }
  };

  return (
    <div className="flex flex-col gap-5 max-w-5xl">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[var(--vt-color-indigo-900,#261A66)]">
            Admin Settings &amp; Access Control
          </h1>
          <p className="text-xs text-[var(--vt-color-neutral-500,#7C7894)] mt-0.5">
            Manage your Supabase Auth credentials{isSuperAdmin ? " and provision operational admins." : "."}
          </p>
        </div>

        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[var(--vt-color-border-default,#E2E0EC)] text-xs font-bold text-[var(--vt-color-indigo-900,#261A66)] shadow-2xs">
          <IconShield className="w-4 h-4 text-[var(--vt-color-orange-500,#EF5F18)]" />
          <span>{user ? ROLE_LABELS[user.role] : "Admin"}</span>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-[var(--vt-color-border-default,#E2E0EC)] pb-2">
        <button
          type="button"
          onClick={() => setActiveTab("account")}
          className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
            activeTab === "account"
              ? "bg-[var(--vt-color-orange-50,#FFF4EE)] text-[var(--vt-color-orange-700,#B33C08)] border border-[var(--vt-color-orange-200,#FDCAA9)]"
              : "text-[var(--vt-color-neutral-600,#5E5A7D)] hover:bg-white"
          }`}
        >
          My Account &amp; Password
        </button>

        {isSuperAdmin && (
          <button
            type="button"
            onClick={() => setActiveTab("team")}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              activeTab === "team"
                ? "bg-[var(--vt-color-orange-50,#FFF4EE)] text-[var(--vt-color-orange-700,#B33C08)] border border-[var(--vt-color-orange-200,#FDCAA9)]"
                : "text-[var(--vt-color-neutral-600,#5E5A7D)] hover:bg-white"
            }`}
          >
            Admin Team (Super Admin Only)
          </button>
        )}
      </div>

      {/* ── TAB 1: MY ACCOUNT & SECURITY ── */}
      {activeTab === "account" && (
        <form
          onSubmit={handleSaveAccount}
          className="rounded-2xl border border-[var(--vt-color-border-default,#E2E0EC)] bg-white p-6 shadow-2xs flex flex-col gap-5 max-w-2xl"
        >
          <div>
            <h2 className="text-sm font-extrabold text-[var(--vt-color-indigo-900,#261A66)]">
              Profile &amp; Login Credentials
            </h2>
            <p className="text-xs text-[var(--vt-color-neutral-500,#7C7894)] mt-0.5">
              Changes are saved directly in Supabase Auth (hashed with bcrypt — never stored in code).
            </p>
          </div>

          {accountMsg && (
            <div
              className={`rounded-lg border p-3 text-xs font-semibold ${
                accountMsg.type === "success"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-rose-200 bg-rose-50 text-rose-700"
              }`}
            >
              {accountMsg.text}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-[var(--vt-color-indigo-900,#261A66)] mb-1">
                Display Name
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full h-9 px-3 rounded-md border border-[var(--vt-color-border-default,#E2E0EC)] bg-[var(--vt-color-neutral-50,#F7F7FA)] text-xs text-[var(--vt-color-indigo-900,#261A66)] focus:border-[var(--vt-color-orange-500,#EF5F18)] focus:bg-white outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[var(--vt-color-indigo-900,#261A66)] mb-1">
                Admin Login Email
              </label>
              <input
                type="email"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                className="w-full h-9 px-3 rounded-md border border-[var(--vt-color-border-default,#E2E0EC)] bg-[var(--vt-color-neutral-50,#F7F7FA)] text-xs text-[var(--vt-color-indigo-900,#261A66)] focus:border-[var(--vt-color-orange-500,#EF5F18)] focus:bg-white outline-none"
              />
            </div>
          </div>

          <div className="border-t border-[var(--vt-color-neutral-100,#EFEEF5)] pt-4 flex flex-col gap-4">
            <div>
              <label className="block text-xs font-bold text-[var(--vt-color-indigo-900,#261A66)] mb-1">
                Current Password (required to change email or password)
              </label>
              <input
                type="password"
                placeholder="Enter current password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full h-9 px-3 rounded-md border border-[var(--vt-color-border-default,#E2E0EC)] bg-[var(--vt-color-neutral-50,#F7F7FA)] text-xs font-mono text-[var(--vt-color-indigo-900,#261A66)] focus:border-[var(--vt-color-orange-500,#EF5F18)] focus:bg-white outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-[var(--vt-color-indigo-900,#261A66)] mb-1">
                  New Password (optional, min 8 chars)
                </label>
                <input
                  type="password"
                  placeholder="Leave blank to keep current"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full h-9 px-3 rounded-md border border-[var(--vt-color-border-default,#E2E0EC)] bg-[var(--vt-color-neutral-50,#F7F7FA)] text-xs font-mono text-[var(--vt-color-indigo-900,#261A66)] focus:border-[var(--vt-color-orange-500,#EF5F18)] focus:bg-white outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[var(--vt-color-indigo-900,#261A66)] mb-1">
                  Confirm New Password
                </label>
                <input
                  type="password"
                  placeholder="Re-enter new password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full h-9 px-3 rounded-md border border-[var(--vt-color-border-default,#E2E0EC)] bg-[var(--vt-color-neutral-50,#F7F7FA)] text-xs font-mono text-[var(--vt-color-indigo-900,#261A66)] focus:border-[var(--vt-color-orange-500,#EF5F18)] focus:bg-white outline-none"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingAccount}
              className="h-9 px-4 rounded-lg bg-[var(--vt-color-orange-500,#EF5F18)] hover:bg-[var(--vt-color-orange-600,#D84C0B)] text-xs font-bold text-white shadow-2xs transition-all cursor-pointer disabled:opacity-50"
            >
              {savingAccount ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </form>
      )}

      {/* ── TAB 2: ADMIN TEAM MANAGEMENT (SUPER_ADMIN ONLY) ── */}
      {activeTab === "team" && isSuperAdmin && (
        <div className="flex flex-col gap-5">
          {teamMsg && (
            <div
              className={`rounded-lg border p-3 text-xs font-semibold ${
                teamMsg.type === "success"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-rose-200 bg-rose-50 text-rose-700"
              }`}
            >
              {teamMsg.text}
            </div>
          )}

          {/* Create Operational Admin Form */}
          <form
            onSubmit={handleCreateAdmin}
            className="rounded-2xl border border-[var(--vt-color-border-default,#E2E0EC)] bg-white p-6 shadow-2xs flex flex-col gap-4"
          >
            <div>
              <h2 className="text-sm font-extrabold text-[var(--vt-color-indigo-900,#261A66)]">
                Create Operational Admin Account
              </h2>
              <p className="text-xs text-[var(--vt-color-neutral-500,#7C7894)] mt-0.5">
                Operational admins can perform their assigned duties and update their own password, but can never create, modify, or revoke other admins.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div>
                <label className="block text-xs font-bold text-[var(--vt-color-indigo-900,#261A66)] mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Amina Bello"
                  value={staffName}
                  onChange={(e) => setStaffName(e.target.value)}
                  className="w-full h-9 px-3 rounded-md border border-[var(--vt-color-border-default,#E2E0EC)] bg-[var(--vt-color-neutral-50,#F7F7FA)] text-xs text-[var(--vt-color-indigo-900,#261A66)] focus:border-[var(--vt-color-orange-500,#EF5F18)] focus:bg-white outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[var(--vt-color-indigo-900,#261A66)] mb-1">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  placeholder="staff@vantaged.com"
                  value={staffEmail}
                  onChange={(e) => setStaffEmail(e.target.value)}
                  className="w-full h-9 px-3 rounded-md border border-[var(--vt-color-border-default,#E2E0EC)] bg-[var(--vt-color-neutral-50,#F7F7FA)] text-xs text-[var(--vt-color-indigo-900,#261A66)] focus:border-[var(--vt-color-orange-500,#EF5F18)] focus:bg-white outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[var(--vt-color-indigo-900,#261A66)] mb-1">
                  Initial Password (min 8 chars)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  placeholder="Strong password"
                  value={staffPassword}
                  onChange={(e) => setStaffPassword(e.target.value)}
                  className="w-full h-9 px-3 rounded-md border border-[var(--vt-color-border-default,#E2E0EC)] bg-[var(--vt-color-neutral-50,#F7F7FA)] text-xs font-mono text-[var(--vt-color-indigo-900,#261A66)] focus:border-[var(--vt-color-orange-500,#EF5F18)] focus:bg-white outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[var(--vt-color-indigo-900,#261A66)] mb-1">
                  Operational Role
                </label>
                <select
                  value={staffRole}
                  onChange={(e) =>
                    setStaffRole(
                      e.target.value as
                        | "COMPLIANCE_OFFICER"
                        | "DISPUTES_ARBITRATOR"
                        | "SUPPORT_SPECIALIST"
                    )
                  }
                  className="w-full h-9 px-2.5 rounded-md border border-[var(--vt-color-border-default,#E2E0EC)] bg-[var(--vt-color-neutral-50,#F7F7FA)] text-xs font-semibold text-[var(--vt-color-indigo-900,#261A66)] focus:border-[var(--vt-color-orange-500,#EF5F18)] focus:bg-white outline-none"
                >
                  <option value="COMPLIANCE_OFFICER">Compliance Officer</option>
                  <option value="DISPUTES_ARBITRATOR">Disputes Arbitrator</option>
                  <option value="SUPPORT_SPECIALIST">Support Specialist</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={creatingStaff}
                className="h-9 px-4 rounded-lg bg-[var(--vt-color-indigo-900,#261A66)] hover:bg-[#1c134d] text-xs font-bold text-white shadow-2xs transition-all cursor-pointer disabled:opacity-50"
              >
                {creatingStaff ? "Creating Account..." : "Create Operational Admin"}
              </button>
            </div>
          </form>

          {/* Existing Admins Table */}
          <div className="rounded-2xl border border-[var(--vt-color-border-default,#E2E0EC)] bg-white shadow-2xs overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[var(--vt-color-neutral-100,#EFEEF5)] flex items-center justify-between">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[var(--vt-color-indigo-900,#261A66)]">
                Authorized Admin Accounts ({admins.length})
              </h3>
              {loadingTeam && (
                <span className="text-[11px] text-[var(--vt-color-neutral-400,#A3A0B8)]">
                  Refreshing...
                </span>
              )}
            </div>

            <div className="divide-y divide-[var(--vt-color-neutral-100,#EFEEF5)]">
              {admins.map((adm) => {
                const isSelf = adm.id === user?.id;
                const canRevoke =
                  !isSelf && adm.role !== "SUPER_ADMIN" && !adm.isRootAdmin;

                return (
                  <div
                    key={adm.id}
                    className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-[var(--vt-color-indigo-900,#261A66)] truncate">
                          {adm.name}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            adm.role === "SUPER_ADMIN"
                              ? "bg-[var(--vt-color-orange-50,#FFF4EE)] text-[var(--vt-color-orange-700,#B33C08)] border border-[var(--vt-color-orange-200,#FDCAA9)]"
                              : "bg-[var(--vt-color-neutral-100,#EFEEF5)] text-[var(--vt-color-indigo-900,#261A66)]"
                          }`}
                        >
                          {ROLE_LABELS[adm.role]}
                        </span>
                        {isSelf && (
                          <span className="text-[10px] font-mono text-[var(--vt-color-neutral-400,#A3A0B8)]">
                            (You)
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[var(--vt-color-neutral-500,#7C7894)] truncate">
                        {adm.email}
                      </p>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-[11px] text-[var(--vt-color-neutral-400,#A3A0B8)]">
                        {adm.lastSignInAt
                          ? `Last login ${new Date(adm.lastSignInAt).toLocaleDateString("en-GB", {
                              day: "2-digit",
                              month: "short",
                              year: "numeric",
                            })}`
                          : "Never signed in"}
                      </span>

                      {canRevoke ? (
                        <button
                          type="button"
                          disabled={revokingId === adm.id}
                          onClick={() => handleRevokeAdmin(adm)}
                          className="h-7 px-2.5 rounded-md border border-rose-200 bg-rose-50 hover:bg-rose-100 text-[11px] font-bold text-rose-700 transition-colors cursor-pointer disabled:opacity-50"
                        >
                          {revokingId === adm.id ? "Revoking..." : "Revoke"}
                        </button>
                      ) : (
                        <span className="text-[10px] font-mono text-[var(--vt-color-neutral-400,#A3A0B8)] px-2">
                          Protected
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
