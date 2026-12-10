"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { useAdminAuth } from "../../context/AdminAuthContext";
import { IconShield, IconExternalLink } from "../../components/AdminIcons";
import { ThemeToggle } from "../../components/ThemeToggle";

export default function AdminLoginPage() {
  const router = useRouter();
  const { login } = useAdminAuth();

  const [email, setEmail] = useState<string>("");
  const [password, setPassword] = useState<string>("");
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      const res = await login(email, password);
      if (!res.success) {
        setError(res.error || "Invalid admin email or password.");
        return;
      }
      router.replace("/");
    } catch {
      setError("Authentication failed. Please verify your admin credentials.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      style={{ fontFamily: "'Outfit', var(--vt-font-sans), sans-serif" }}
      className="min-h-screen flex flex-col justify-between bg-[var(--vt-color-background-subtle,#F7F7FA)] text-[var(--vt-color-text-default,#261A66)] px-4 py-8 relative overflow-hidden select-none font-sans"
    >
      {/* Decorative background vector waves */}
      <div className="absolute inset-0 pointer-events-none opacity-40 z-0 overflow-hidden">
        <svg className="w-full h-full" viewBox="0 0 1440 900" fill="none" preserveAspectRatio="none">
          <path
            d="M-100 200 C 300 100, 600 450, 1500 100"
            stroke="var(--vt-color-neutral-300,#CBC8DA)"
            strokeWidth="1.2"
            fill="none"
          />
          <path
            d="M-50 750 C 400 650, 800 850, 1550 650"
            stroke="var(--vt-color-neutral-300,#CBC8DA)"
            strokeWidth="1.2"
            fill="none"
          />
          <circle cx="1380" cy="550" r="4" fill="var(--vt-color-orange-500,#EF5F18)" fillOpacity="0.6" />
          <circle cx="80" cy="650" r="4" fill="var(--vt-color-green-500,#2E9E57)" fillOpacity="0.6" />
        </svg>
      </div>

      {/* Top Banner */}
      <div className="w-full max-w-4xl mx-auto flex items-center justify-between z-10">
        <div className="flex items-center gap-3">
          <img
            src="/brand/vantaged-measurement-logo.svg"
            alt="Vantaged"
            className="h-8.5 w-auto max-w-[175px] object-contain dark:hidden"
          />
          <img
            src="/brand/vantaged-measurement-logo-dark.svg"
            alt="Vantaged"
            className="hidden dark:block h-8.5 w-auto max-w-[175px] object-contain"
          />
          <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-[var(--vt-color-orange-500,#EF5F18)] text-white">
            ADMIN
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          <ThemeToggle />
          <span className="px-2.5 py-1 rounded-md text-[11px] font-mono font-bold bg-white border border-[var(--vt-color-border-default,#E2E0EC)] text-[var(--vt-color-indigo-900,#261A66)] shadow-2xs">
            PORT 3001
          </span>
        </div>
      </div>

      {/* Main Authentication Card */}
      <div className="w-full max-w-md mx-auto my-auto z-10">
        <div className="rounded-2xl border border-[var(--vt-color-border-default,#E2E0EC)] bg-white p-7 sm:p-8 shadow-[0_16px_40px_rgba(38,26,102,0.08)]">
          <div className="mb-6 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--vt-color-orange-50,#FFF4EE)] border border-[var(--vt-color-orange-200,#FDCAA9)] text-[var(--vt-color-orange-600,#D84C0B)]">
              <IconShield className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-extrabold tracking-tight text-[var(--vt-color-indigo-900,#261A66)]">
              Operations Console Login
            </h1>
            <p className="mt-1 text-xs text-[var(--vt-color-neutral-500,#7C7894)]">
              Authorized Vantaged personnel only. Sessions are authenticated via Supabase Auth.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="rounded-md border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-700 font-medium">
                {error}
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-[var(--vt-color-indigo-900,#261A66)] mb-1">
                Admin Email Address
              </label>
              <input
                type="email"
                required
                autoComplete="email"
                placeholder="admin@vantaged.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full h-9 px-3 rounded-md border border-[var(--vt-color-border-default,#E2E0EC)] bg-[var(--vt-color-neutral-50,#F7F7FA)] text-xs text-[var(--vt-color-text-default,#261A66)] focus:border-[var(--vt-color-orange-500,#EF5F18)] focus:bg-white outline-none transition-all shadow-2xs"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-bold text-[var(--vt-color-indigo-900,#261A66)]">
                  Security Passcode
                </label>
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="text-[11px] font-semibold text-[var(--vt-color-orange-600,#D84C0B)] hover:underline cursor-pointer"
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
              <input
                type={showPassword ? "text" : "password"}
                required
                autoComplete="current-password"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full h-9 px-3 rounded-md border border-[var(--vt-color-border-default,#E2E0EC)] bg-[var(--vt-color-neutral-50,#F7F7FA)] text-xs text-[var(--vt-color-text-default,#261A66)] font-mono focus:border-[var(--vt-color-orange-500,#EF5F18)] focus:bg-white outline-none transition-all shadow-2xs"
              />
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full h-10 rounded-md bg-[var(--vt-color-orange-500,#EF5F18)] hover:bg-[var(--vt-color-orange-600,#D84C0B)] text-xs font-bold text-white transition-all shadow-[0_2px_8px_rgba(239,95,24,0.3)] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? (
                <>
                  <span className="h-4 w-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
                  <span>Authorizing Session...</span>
                </>
              ) : (
                <>
                  <IconShield className="w-4 h-4" />
                  <span>Authenticate &amp; Enter Console</span>
                </>
              )}
            </button>
          </form>
        </div>
      </div>

      {/* Footer info */}
      <div className="w-full max-w-4xl mx-auto flex flex-col sm:flex-row items-center justify-between text-xs text-[var(--vt-color-neutral-500,#7C7894)] z-10 gap-2 border-t border-[var(--vt-color-neutral-200,#E2E0EC)] pt-4">
        <span>© 2026 Vantaged Platform Technologies · Internal Operations</span>
        <div className="flex items-center gap-4 font-semibold">
          <a
            href="http://localhost:3000/contractor/login"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-[var(--vt-color-orange-600,#D84C0B)] transition-colors flex items-center gap-1"
          >
            <span>Contractor Login (Port 3000)</span>
            <IconExternalLink className="w-3 h-3" />
          </a>
          <a
            href="http://localhost:3000"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-[var(--vt-color-orange-600,#D84C0B)] transition-colors flex items-center gap-1"
          >
            <span>Public Portal</span>
            <IconExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>
    </div>
  );
}
