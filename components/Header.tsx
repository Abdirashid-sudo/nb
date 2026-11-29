"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { isClientRole } from "@/lib/types";
import { supabaseBrowser } from "@/lib/supabase";
import { isDemoMode } from "@/lib/supabase-config";

export function Header() {
  const { role, userEmail, displayName, db, driverIdx } = useStore();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const workspace = isClientRole(role) ? "Clients" : role === "Driver" ? "Drivers" : "Operations";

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
        <Link href="/" className="flex min-w-0 items-center gap-2.5">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-lime-soft text-xl font-black text-pine-950 shadow-sm">
            ✚
          </span>
          <span className="min-w-0 leading-tight">
            <span className="flex items-center gap-2">
              <span className="truncate text-[15px] font-bold tracking-tight sm:text-[17px]">
                NB Courier
              </span>
              <span className="hidden rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white/70 ring-1 ring-white/15 md:inline">
                {workspace}
              </span>
            </span>
            <span className="block truncate text-[11.5px] text-white/60 sm:text-[12px]">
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
          <button className="btn btn-sm !border-white/20 !bg-white/10 !text-white hover:!bg-white/20" onClick={signOut} disabled={busy}>
            {busy ? "Signing out…" : "Sign out"}
          </button>
        </div>
      </div>
    </header>
  );
}
