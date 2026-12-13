"use client";

import React, { useState, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";

interface VerifiedInvitePreview {
  repId: string;
  name: string;
  email: string;
  title: string;
  discipline: string;
  ownerName: string;
  assignedProjects: Array<{ id: string; title: string; roleOnProject: string }>;
  linkCode: string;
  codeStatus: string;
  codeExpiresAt: string;
  hasExistingAccount?: boolean;
  signedInAsRep?: boolean;
}

function RepJoinContent() {
  const searchParams = useSearchParams();
  const initialCode = searchParams.get("code") || "";
  const isSwitchMode = searchParams.get("mode") === "switch";

  const [codeInput, setCodeInput] = useState(initialCode);
  const [verifying, setVerifying] = useState(false);
  const [invite, setInvite] = useState<VerifiedInvitePreview | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [claimedSuccess, setClaimedSuccess] = useState(false);

  const verifyCode = async (rawCode: string) => {
    const cleaned = rawCode.trim().toUpperCase();
    if (!cleaned) return;
    setVerifying(true);
    setError(null);
    setInvite(null);
    try {
      const res = await fetch(`/api/client-reps/${encodeURIComponent(cleaned)}`, {
        cache: "no-store",
        credentials: "same-origin",
      });
      const json = await res.json();
      if (!res.ok || !json?.success || !json.data) {
        setError(json?.error || "Invalid or expired link code.");
        return;
      }
      setInvite(json.data as VerifiedInvitePreview);
      setFullName(json.data.name || "");
    } catch {
      setError("Could not reach Vantaged server. Please try again.");
    } finally {
      setVerifying(false);
    }
  };

  useEffect(() => {
    if (initialCode) {
      verifyCode(initialCode);
    }
  }, [initialCode]);

  const handleClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invite) return;

    const isExistingAccount = Boolean(invite.hasExistingAccount);
    const isAlreadySignedIn = Boolean(invite.signedInAsRep);

    if (!isAlreadySignedIn) {
      if (isExistingAccount) {
        if (!password) {
          setError("Please enter your existing Representative password to link this Owner.");
          return;
        }
      } else {
        if (password.length < 8) {
          setError("Password must be at least 8 characters.");
          return;
        }
        if (password !== confirmPassword) {
          setError("Passwords do not match.");
          return;
        }
      }
    }

    setClaiming(true);
    setError(null);
    try {
      const res = await fetch(`/api/client-reps/${encodeURIComponent(invite.linkCode)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          fullName: fullName.trim(),
          phone: phone.trim(),
          password: isAlreadySignedIn ? undefined : password,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        setError(json?.error || "Failed to link representative account.");
        return;
      }
      setClaimedSuccess(true);
    } catch {
      setError("Network error while linking account.");
    } finally {
      setClaiming(false);
    }
  };

  const isLinkingExisting =
    isSwitchMode || Boolean(invite?.hasExistingAccount) || Boolean(invite?.signedInAsRep);

  return (
    <div
      style={{ fontFamily: "'Outfit', var(--vt-font-sans), sans-serif" }}
      className="min-h-screen w-full flex flex-col justify-between bg-[var(--vt-color-background-subtle,#F7F7FA)] text-[var(--vt-color-indigo-900,#261A66)]"
    >
      {/* Full-Width Top Header: Logo Far Left, Rep Sign In Far Right */}
      <header className="w-full bg-white border-b border-[var(--vt-color-border-default,#E2E0EC)] px-5 sm:px-10 h-16 flex items-center justify-between shrink-0">
        <Link
          href="/"
          className="flex items-center gap-2.5 hover:opacity-90 transition-opacity"
          aria-label="Vantaged Home"
        >
          <img
            src="/brand/vantaged-measurement-logo.svg"
            alt="Vantaged"
            className="h-7 sm:h-8 w-auto max-w-[165px] object-contain"
          />
          <span className="px-2 py-0.5 rounded bg-[var(--vt-color-indigo-900,#261A66)] text-white text-[10px] font-mono font-bold tracking-wider uppercase">
            CLIENT REP
          </span>
        </Link>

        <Link
          href="/login?role=rep"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-[var(--vt-color-orange-200,#FDCAA9)] bg-[var(--vt-color-orange-50,#FFF4EE)] hover:bg-[var(--vt-color-orange-500,#EF5F18)] text-xs font-bold text-[var(--vt-color-orange-700,#B33C08)] hover:text-white transition-all"
        >
          <span>Already Activated? Rep Sign In</span>
          <svg
            className="w-3.5 h-3.5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M5 12h14" />
            <path d="m12 5 7 7-7 7" />
          </svg>
        </Link>
      </header>

      {/* Main Centered Content */}
      <main className="flex-1 w-full flex items-center justify-center px-4 py-10 sm:py-14">
        <div className="w-full max-w-lg">
          {/* Step Progress Strip */}
          <div className="flex items-center justify-center gap-3 mb-5 text-xs font-bold">
            <div className="flex items-center gap-2">
              <span
                className={`h-6 w-6 rounded-full flex items-center justify-center text-[11px] font-mono font-bold ${
                  !invite && !claimedSuccess
                    ? "bg-[var(--vt-color-orange-500,#EF5F18)] text-white shadow-xs"
                    : "bg-[var(--vt-color-green-500,#2E9E57)] text-white"
                }`}
              >
                {!invite && !claimedSuccess ? "1" : "✓"}
              </span>
              <span
                className={
                  !invite && !claimedSuccess
                    ? "text-[var(--vt-color-indigo-900,#261A66)]"
                    : "text-[var(--vt-color-neutral-500,#7C7894)]"
                }
              >
                Verify Link Code
              </span>
            </div>

            <div className="w-10 h-px bg-[var(--vt-color-border-default,#E2E0EC)]" />

            <div className="flex items-center gap-2">
              <span
                className={`h-6 w-6 rounded-full flex items-center justify-center text-[11px] font-mono font-bold ${
                  claimedSuccess
                    ? "bg-[var(--vt-color-green-500,#2E9E57)] text-white"
                    : invite
                    ? "bg-[var(--vt-color-orange-500,#EF5F18)] text-white shadow-xs"
                    : "bg-white border border-[var(--vt-color-border-default,#E2E0EC)] text-[var(--vt-color-neutral-400,#A3A0B8)]"
                }`}
              >
                {claimedSuccess ? "✓" : "2"}
              </span>
              <span
                className={
                  invite || claimedSuccess
                    ? "text-[var(--vt-color-indigo-900,#261A66)]"
                    : "text-[var(--vt-color-neutral-400,#A3A0B8)]"
                }
              >
                {isLinkingExisting ? "Link New Owner" : "Activate Account"}
              </span>
            </div>
          </div>

          {/* Elevated Card with Top Brand Gradient Bar */}
          <div className="rounded-2xl border border-[var(--vt-color-border-default,#E2E0EC)] bg-white shadow-[0_20px_50px_rgba(38,26,102,0.09)] overflow-hidden">
            <div
              className="h-1.5 w-full"
              style={{
                background:
                  "linear-gradient(135deg, #261A66 0%, #4D1E7B 28%, #932463 52%, #D53F21 76%, #EF5F18 100%)",
              }}
            />

            <div className="p-7 sm:p-9">
              {/* Card Header */}
              <div className="text-center mb-6">
                <div className="mx-auto mb-3.5 h-12 w-12 rounded-xl bg-[var(--vt-color-orange-50,#FFF4EE)] border border-[var(--vt-color-orange-200,#FDCAA9)] text-[var(--vt-color-orange-600,#D84C0B)] flex items-center justify-center">
                  <svg
                    className="h-6 w-6"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
                    <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
                  </svg>
                </div>

                <span className="inline-flex px-2.5 py-0.5 rounded-full bg-[var(--vt-color-orange-50,#FFF4EE)] border border-[var(--vt-color-orange-200,#FDCAA9)] text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--vt-color-orange-700,#B33C08)] mb-2">
                  {isLinkingExisting
                    ? "Switch / Link Property Owner"
                    : "Representative Onboarding"}
                </span>
                <h1 className="text-2xl font-extrabold tracking-tight text-[var(--vt-color-indigo-900,#261A66)]">
                  {isLinkingExisting
                    ? "Link to a New Property Owner"
                    : "Activate Your Link Code"}
                </h1>
                <p className="text-xs sm:text-sm text-[var(--vt-color-neutral-500,#7C7894)] mt-1.5 max-w-sm mx-auto leading-relaxed">
                  {isLinkingExisting
                    ? "Enter the unique Link Code issued by the new Property Owner to switch or add their projects to your Representative account."
                    : "Enter the unique Link Code issued by your Property Owner to verify your invitation and connect your Representative account."}
                </p>
              </div>

              {error && (
                <div className="mb-5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs font-semibold text-rose-700 flex items-start gap-2.5">
                  <svg
                    className="w-4 h-4 shrink-0 mt-0.5 text-rose-600"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <circle cx="12" cy="12" r="10" />
                    <line x1="12" y1="8" x2="12" y2="12" />
                    <line x1="12" y1="16" x2="12.01" y2="16" />
                  </svg>
                  <span>{error}</span>
                </div>
              )}

              {claimedSuccess && invite ? (
                <div className="text-center flex flex-col items-center gap-3.5 py-3">
                  <div className="w-14 h-14 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center">
                    <svg
                      className="w-7 h-7"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  </div>
                  <h2 className="text-lg font-extrabold text-[var(--vt-color-indigo-900,#261A66)]">
                    Linked to {invite.ownerName}!
                  </h2>
                  <p className="text-xs sm:text-sm text-[var(--vt-color-neutral-500,#7C7894)] max-w-sm leading-relaxed">
                    Your Representative account (<strong className="text-[var(--vt-color-indigo-900,#261A66)]">{invite.email}</strong>) is now active under <strong className="text-[var(--vt-color-indigo-900,#261A66)]">{invite.ownerName}</strong>. Your session is ready.
                  </p>
                  <button
                    type="button"
                    onClick={() => window.location.assign("/rep/dashboard")}
                    className="mt-2 h-11 px-6 rounded-lg bg-[var(--vt-color-orange-500,#EF5F18)] hover:bg-[var(--vt-color-orange-600,#D84C0B)] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer shadow-[0_4px_14px_rgba(239,95,24,0.28)] transition-all"
                  >
                    <span>Open Representative Dashboard</span>
                    <span>→</span>
                  </button>
                </div>
              ) : !invite ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    verifyCode(codeInput);
                  }}
                  className="flex flex-col gap-4"
                >
                  <div>
                    <label className="block text-xs font-bold text-[var(--vt-color-indigo-900,#261A66)] mb-1.5">
                      Representative Link Code <span className="text-[var(--vt-color-orange-500,#EF5F18)]">*</span>
                    </label>
                    <div className="group h-12 px-3.5 bg-[#F7F8FA] border border-[var(--vt-color-border-default,#E2E0EC)] hover:border-[#CBC8DA] focus-within:border-[var(--vt-color-orange-500,#EF5F18)] focus-within:bg-white focus-within:ring-2 focus-within:ring-[var(--vt-color-orange-500,#EF5F18)]/15 rounded-lg flex items-center transition-all">
                      <svg
                        className="h-4 w-4 text-[#A3A0B8] group-focus-within:text-[var(--vt-color-orange-500,#EF5F18)] transition-colors shrink-0 mr-2.5"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" />
                      </svg>
                      <input
                        type="text"
                        required
                        placeholder="VTG-REP-XXXX-XXXX"
                        value={codeInput}
                        onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                        className="w-full h-full bg-transparent font-mono text-sm font-bold tracking-widest text-[var(--vt-color-indigo-900,#261A66)] placeholder:text-[#A3A0B8] placeholder:font-normal placeholder:tracking-normal outline-none uppercase"
                      />
                    </div>
                    <p className="text-[11px] text-[var(--vt-color-neutral-500,#7C7894)] mt-1.5">
                      Codes look like <span className="font-mono font-semibold text-[var(--vt-color-indigo-900,#261A66)]">VTG-REP-XXXX-XXXX</span> and are valid for 7 days.
                    </p>
                  </div>

                  <button
                    type="submit"
                    disabled={verifying}
                    className="mt-1 w-full h-11 rounded-lg bg-[var(--vt-color-orange-500,#EF5F18)] hover:bg-[var(--vt-color-orange-600,#D84C0B)] text-xs sm:text-sm font-bold text-white shadow-[0_4px_14px_rgba(239,95,24,0.28)] cursor-pointer disabled:opacity-50 transition-all"
                  >
                    {verifying ? "Verifying Link Code..." : "Verify Link Code →"}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleClaim} className="flex flex-col gap-4">
                  {/* Verified Invitation Summary */}
                  <div className="p-4 rounded-xl bg-[var(--vt-color-neutral-50,#F7F7FA)] border border-[var(--vt-color-border-default,#E2E0EC)] text-xs flex flex-col gap-2">
                    <div className="flex items-center justify-between pb-2 border-b border-[#E2E0EC]">
                      <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--vt-color-green-700,#1F6B3E)]">
                        Verified Invitation
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setInvite(null);
                          setError(null);
                          setPassword("");
                          setConfirmPassword("");
                        }}
                        className="text-[11px] font-bold text-[var(--vt-color-orange-600,#D84C0B)] hover:underline cursor-pointer"
                      >
                        Use different code
                      </button>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[var(--vt-color-neutral-500,#7C7894)]">Property Owner</span>
                      <span className="font-bold text-[var(--vt-color-indigo-900,#261A66)]">{invite.ownerName}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[var(--vt-color-neutral-500,#7C7894)]">Invited Email</span>
                      <span className="font-mono font-semibold text-[var(--vt-color-indigo-900,#261A66)]">{invite.email}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[var(--vt-color-neutral-500,#7C7894)]">Discipline</span>
                      <span className="font-bold text-[var(--vt-color-indigo-900,#261A66)]">{invite.discipline}</span>
                    </div>
                    {invite.assignedProjects?.length > 0 && (
                      <div className="flex items-center justify-between">
                        <span className="text-[var(--vt-color-neutral-500,#7C7894)]">Assigned Site</span>
                        <span className="font-bold text-[var(--vt-color-indigo-900,#261A66)] truncate max-w-[210px]">
                          {invite.assignedProjects[0].title}
                        </span>
                      </div>
                    )}
                  </div>

                  {invite.signedInAsRep ? (
                    <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 leading-relaxed">
                      <strong>Signed-in Representative detected.</strong> Confirm below to immediately link your account to <strong>{invite.ownerName}</strong>&apos;s projects.
                    </div>
                  ) : invite.hasExistingAccount ? (
                    <>
                      <div className="p-3.5 rounded-lg bg-[var(--vt-color-orange-50,#FFF4EE)] border border-[var(--vt-color-orange-200,#FDCAA9)] text-xs text-[var(--vt-color-indigo-900,#261A66)] leading-relaxed">
                        <strong>Existing Representative account found.</strong> Enter your current Vantaged password to link to <strong>{invite.ownerName}</strong>.
                      </div>
                      <div>
                        <label className="block text-xs font-bold mb-1.5">
                          Your Existing Password <span className="text-[var(--vt-color-orange-500,#EF5F18)]">*</span>
                        </label>
                        <div className="h-11 px-3.5 bg-[#F7F8FA] border border-[var(--vt-color-border-default,#E2E0EC)] focus-within:border-[var(--vt-color-orange-500,#EF5F18)] focus-within:bg-white focus-within:ring-2 focus-within:ring-[var(--vt-color-orange-500,#EF5F18)]/15 rounded-lg flex items-center transition-all">
                          <input
                            type={showPassword ? "text" : "password"}
                            required
                            autoComplete="current-password"
                            placeholder="Enter your existing password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            className="w-full h-full bg-transparent text-xs sm:text-sm font-mono text-[var(--vt-color-indigo-900,#261A66)] outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword(!showPassword)}
                            className="text-[11px] font-bold text-[#7C7894] hover:text-[var(--vt-color-indigo-900,#261A66)] ml-2 cursor-pointer"
                          >
                            {showPassword ? "Hide" : "Show"}
                          </button>
                        </div>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-bold mb-1">Full Name</label>
                          <input
                            type="text"
                            required
                            value={fullName}
                            onChange={(e) => setFullName(e.target.value)}
                            className="w-full h-10 px-3 rounded-lg border border-[var(--vt-color-border-default,#E2E0EC)] bg-[#F7F8FA] text-xs font-medium focus:border-[var(--vt-color-orange-500,#EF5F18)] focus:bg-white outline-none transition-all"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold mb-1">Phone (optional)</label>
                          <input
                            type="tel"
                            placeholder="+234 800 000 0000"
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            className="w-full h-10 px-3 rounded-lg border border-[var(--vt-color-border-default,#E2E0EC)] bg-[#F7F8FA] text-xs font-medium focus:border-[var(--vt-color-orange-500,#EF5F18)] focus:bg-white outline-none transition-all"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-bold mb-1">Create Password (min 8 chars)</label>
                        <input
                          type={showPassword ? "text" : "password"}
                          required
                          minLength={8}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          className="w-full h-10 px-3 rounded-lg border border-[var(--vt-color-border-default,#E2E0EC)] bg-[#F7F8FA] text-xs font-mono focus:border-[var(--vt-color-orange-500,#EF5F18)] focus:bg-white outline-none transition-all"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold mb-1">Confirm Password</label>
                        <input
                          type={showPassword ? "text" : "password"}
                          required
                          minLength={8}
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          className="w-full h-10 px-3 rounded-lg border border-[var(--vt-color-border-default,#E2E0EC)] bg-[#F7F8FA] text-xs font-mono focus:border-[var(--vt-color-orange-500,#EF5F18)] focus:bg-white outline-none transition-all"
                        />
                      </div>
                    </>
                  )}

                  <button
                    type="submit"
                    disabled={claiming}
                    className="mt-1 w-full h-11 rounded-lg bg-[var(--vt-color-orange-500,#EF5F18)] hover:bg-[var(--vt-color-orange-600,#D84C0B)] text-xs sm:text-sm font-bold text-white shadow-[0_4px_14px_rgba(239,95,24,0.28)] cursor-pointer disabled:opacity-50 transition-all"
                  >
                    {claiming
                      ? "Linking Account..."
                      : invite.signedInAsRep || invite.hasExistingAccount
                      ? `Link Account to ${invite.ownerName} →`
                      : "Activate Representative Account →"}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      </main>

      {/* Clean Footer */}
      <footer className="w-full py-4 px-6 border-t border-[var(--vt-color-border-default,#E2E0EC)] bg-white/70 text-center text-xs text-[var(--vt-color-neutral-500,#7C7894)]">
        © 2026 Vantaged Platform Technologies · Verified Representative Onboarding
      </footer>
    </div>
  );
}

export default function RepJoinPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#F7F7FA]" />}>
      <RepJoinContent />
    </Suspense>
  );
}
