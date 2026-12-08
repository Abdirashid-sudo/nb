"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { supabaseBrowser } from "@/lib/supabase";
import { isDemoMode } from "@/lib/supabase-config";

export function SignOutButton({
  label = "Sign out & switch account",
  className = "btn mt-4",
}: {
  label?: string;
  className?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const signOut = async () => {
    setBusy(true);
    try {
      if (isDemoMode) {
        await fetch("/api/demo-logout", { method: "POST" });
      } else {
        await fetch("/api/audit/session", { method: "POST" }).catch(() => {});
        await supabaseBrowser()?.auth.signOut();
      }
    } finally {
      router.replace("/login");
      router.refresh();
    }
  };

  return (
    <button type="button" className={className} onClick={signOut} disabled={busy}>
      {busy ? "Signing out…" : label}
    </button>
  );
}
