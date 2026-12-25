"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { isClientRole } from "@/lib/types";
import { supabaseBrowser } from "@/lib/supabase";
import { isDemoMode } from "@/lib/supabase-config";
import { allowedTabs } from "@/lib/auth";
import { useDialogBehavior } from "./ui";
import { Logo } from "./Logo";

export function Header() {
  const { role, userEmail, displayName, db, driverIdx, tab, setTab, refresh } = useStore();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const tabs = allowedTabs(role, db.financial);
  const adminTabs = tabs.filter((t) => ["Administration", "Client Management", "Customized Service Arrangements", "Financials"].includes(t));
  const mainTabs = tabs.filter((t) => !adminTabs.includes(t));
  const workspace = isClientRole(role) ? "Clients" : role === "Driver" ? "Drivers" : "Operations";

  useDialogBehavior(() => setMenuOpen(false), menuOpen);
  const closeMenu = () => setMenuOpen(false);

  const signOut = async () => {
    setBusy(true);
    try {
      if (isDemoMode) {
        await fetch("/api/demo-logout", { method: "POST" });
      } else {
        await supabaseBrowser()?.auth.signOut();
      }
    } finally {
      router.replace("/login");
      router.refresh();
    }
  };

  return (
    <header className="sticky top-0 z-30 bg-pine-950 text-white shadow-[0_1px_0_rgba(255,255,255,0.08)_inset]">
      <div className="mx-auto flex h-16 max-w-[1280px] items-center gap-3 px-4 sm:px-6">
        {/* Brand */}
        <Link href="/app" className="flex min-w-0 items-center gap-2.5" aria-label="NB Courier workspace">
          <span className="shrink-0 rounded-xl bg-white p-1.5 shadow-sm">
            <Logo className="h-8 w-auto sm:h-9" priority />
          </span>
          <span className="min-w-0 leading-tight">
            <span className="hidden rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white/70 ring-1 ring-white/15 md:inline-flex">
              {workspace}
            </span>
            <span className="mt-0.5 block truncate text-[11.5px] text-white/60 sm:text-[12px]">
              {role === "Driver"
                ? `${db.drivers[driverIdx]?.name ?? "Driver"} · fixed account`
                : `${displayName || role} · fixed account`}
            </span>
          </span>
        </Link>

        {/* Role badge — informational only, not a switcher */}
        <nav className="ml-auto hidden sm:flex" aria-label="Workspace">
          <span className="seg" aria-live="polite">
            <span className="seg-btn seg-btn-on" aria-current="page">
              {isClientRole(role) ? "◈ Clients" : role === "Driver" ? "● Drivers" : "⬣ Operations"}
            </span>
            <span className="hidden max-w-[180px] truncate px-3 text-[12px] font-medium text-white/50 lg:inline">
              {userEmail}
            </span>
          </span>
        </nav>

        {/* Account */}
        <div className="ml-auto flex shrink-0 items-center gap-2 sm:ml-0">
          <span className="hidden items-center gap-1.5 rounded-full bg-white/10 py-1.5 pl-3 pr-1.5 text-[12px] font-semibold text-white/80 ring-1 ring-white/15 xl:inline-flex" title={userEmail}>
            <span className={`dot ${role === "Driver" ? (db.drivers[driverIdx]?.online ? "bg-emerald-400" : "bg-slate-400") : "bg-emerald-400"}`} />
            <span className="max-w-[160px] truncate">{displayName || userEmail || role}</span>
            <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-pine-950">{role}</span>
          </span>
          <button
            className="btn btn-sm hidden !border-white/20 !bg-white/10 !text-white hover:!bg-white/20 sm:inline-flex"
            type="button"
            onClick={() => { void refresh(); }}
            title="Refresh workspace data"
          >
            Refresh
          </button>
          <button className="btn btn-sm hidden !border-white/20 !bg-white/10 !text-white hover:!bg-white/20 sm:inline-flex" onClick={signOut} disabled={busy}>
            {busy ? "Signing out…" : "Sign out"}
          </button>
          <button
            type="button"
            className="btn btn-sm !border-white/20 !bg-white/10 !text-white hover:!bg-white/20 md:hidden"
            onClick={() => setMenuOpen(true)}
            aria-label="Open workspace menu"
            aria-haspopup="dialog"
            aria-expanded={menuOpen}
            aria-controls="workspace-menu"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          </button>
        </div>
      </div>

      {menuOpen && (
        <div
          id="workspace-menu"
          className="fixed inset-0 z-50 md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Workspace menu"
        >
          <button
            type="button"
            className="absolute inset-0 h-full w-full cursor-default bg-pine-950/60 backdrop-blur-[2px]"
            onClick={closeMenu}
            aria-label="Close menu"
          />
          <div className="absolute inset-y-0 right-0 flex w-[min(88vw,360px)] flex-col bg-white text-ink shadow-pop">
            <div className="flex items-center justify-between border-b border-ink/10 px-4 py-3">
              <span className="text-[15px] font-bold">Workspace menu</span>
              <button className="btn btn-sm !h-11 !w-11 !rounded-full !p-0" onClick={closeMenu} aria-label="Close menu">✕</button>
            </div>
            <div className="border-b border-ink/10 px-4 py-4">
              <div className="label">{workspace}</div>
              <p className="mt-1 truncate text-sm font-bold">{displayName || userEmail || role}</p>
              <p className="text-[12.5px] text-muted">{role}</p>
            </div>
            {tabs.length > 0 ? (
              <div className="min-h-0 flex-1 overflow-y-auto">
                {adminTabs.length > 0 && (
                  <div className="border-b border-ink/[0.07] p-2">
                    <div className="label px-3 pb-1 pt-2">Administration</div>
                    {adminTabs.map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => { setTab(t); closeMenu(); }}
                        aria-current={tab === t ? "page" : undefined}
                        className={`flex min-h-[48px] w-full items-center rounded-xl px-3 text-left text-sm font-semibold transition ${
                          tab === t ? "bg-pine-800 text-white" : "text-ink/80 hover:bg-pine-50"
                        }`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                )}
                <nav aria-label="Workspace sections" className="p-2">
                  <div className="label px-3 pb-1 pt-2">Workspace</div>
                  {mainTabs.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => { setTab(t); closeMenu(); }}
                      aria-current={tab === t ? "page" : undefined}
                      className={`flex min-h-[48px] w-full items-center rounded-xl px-3 text-left text-sm font-medium transition ${
                        tab === t ? "bg-pine-800 text-white" : "text-ink/75 hover:bg-pine-50"
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </nav>
              </div>
            ) : (
              <div className="flex-1 px-4 py-4 text-sm text-muted">You are viewing the client portal.</div>
            )}
            <div className="border-t border-ink/10 p-4">
              <button className="btn w-full" onClick={signOut} disabled={busy}>
                {busy ? "Signing out…" : "Sign out"}
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
