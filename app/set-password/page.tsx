"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase";
import { Logo } from "@/components/Logo";

export default function SetPasswordPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [checking, setChecking] = useState(true);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const sb = supabaseBrowser();
    if (!sb) {
      setChecking(false);
      setError("Sign-in isn't available right now. Please contact your administrator.");
      return;
    }

    const params = new URLSearchParams(window.location.search);
    const linkError = params.get("error_description") || params.get("error");
    if (linkError) {
      setChecking(false);
      setError("This invitation link is invalid or has expired.");
      return;
    }

    (async () => {
      const code = params.get("code");
      if (code) {
        const { error: exchangeError } = await sb.auth.exchangeCodeForSession(code);
        if (exchangeError && !cancelled) {
          setChecking(false);
          setError("This invitation link is invalid or has expired.");
          return;
        }
      }
      const { data } = await sb.auth.getSession();
      if (cancelled) return;
      setChecking(false);
      if (!data.session) {
        setError("This invitation link is invalid or has expired.");
        return;
      }
      setReady(true);
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    if (password.length < 8) {
      setError("Use at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    const sb = supabaseBrowser();
    if (!sb) {
      setError("Sign-in isn't available right now.");
      return;
    }
    setBusy(true);
    const { error: updateError } = await sb.auth.updateUser({ password });
    setBusy(false);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    await fetch("/api/auth/accept-invitation", { method: "POST" }).catch(() => undefined);
    router.replace("/app");
    router.refresh();
  };

  return (
    <div className="grid min-h-dvh place-items-center bg-sand px-4 py-10">
      <div className="w-full max-w-[440px]">
        <Link href="/" className="mb-4 inline-flex items-center rounded-xl bg-white p-1.5" aria-label="NB Courier home">
          <Logo className="h-10 w-auto" priority />
        </Link>
        <div className="card !p-6 sm:!p-8">
          <div className="label">Welcome</div>
          <h1 className="mt-1 text-[24px] font-bold tracking-tight">Set your password</h1>
          <p className="mt-1 text-[14px] text-muted">
            Choose a password for your NB Courier staff account. You&apos;ll use it
            with your work email the next time you sign in.
          </p>

          {checking && <p className="mt-5 text-sm text-muted">Checking your invitation…</p>}

          {!checking && error && !ready && (
            <div className="mt-5 grid gap-3">
              <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-3 text-sm font-medium text-red-700 ring-1 ring-red-600/20">{error}</p>
              <Link href="/login" className="btn">Go to sign-in</Link>
            </div>
          )}

          {ready && (
            <form className="mt-5 grid gap-3" onSubmit={submit}>
              <label className="grid gap-1.5 text-sm font-semibold">New password
                <input className="input" type="password" autoComplete="new-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" />
              </label>
              <label className="grid gap-1.5 text-sm font-semibold">Confirm password
                <input className="input" type="password" autoComplete="new-password" required minLength={8} value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Re-enter your password" />
              </label>
              {error && <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-3 text-sm font-medium text-red-700 ring-1 ring-red-600/20">{error}</p>}
              <button className="btn btn-primary btn-lg" type="submit" disabled={busy} aria-busy={busy}>
                {busy ? "Saving…" : "Save password and continue"}
              </button>
            </form>
          )}

          <p className="mt-4 text-center text-[12px] text-muted">
            Already set up? <Link href="/login" className="font-bold text-pine-800 underline">Sign in</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
