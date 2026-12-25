"use client";
import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase";
import { isDemoMode, isSupabaseConfigured, safeNextPath } from "@/lib/supabase-config";
import { DEMO_ACCOUNTS, type DemoAccount } from "@/lib/demo-auth";
import { Logo } from "@/components/Logo";

export const dynamic = "force-dynamic";

const ROLE_ICON: Record<DemoAccount["role"], string> = {
  Dispatcher: "⬣",
  Manager: "◫",
  Admin: "⚙",
  Driver: "●",
  "Account Manager": "◈",
  "Account Supervisor": "◈",
  "Operational User": "◈",
  Client: "◈",
};

function DemoSignIn({ next }: { next: string }) {
  return (
    <div className="mt-5">
      <div className="rounded-xl bg-pine-50 px-3.5 py-3 text-sm text-pine-900 ring-1 ring-pine-800/15">
        <b>Evaluation sign-in.</b> Choose a workspace below to explore — no password needed.
      </div>
      <div className="mt-3 grid gap-2">
        {DEMO_ACCOUNTS.map((account) => (
          <form key={account.id} action="/api/demo-login" method="post" className="min-w-0">
            <input type="hidden" name="next" value={next} />
            <button
              type="submit"
              name="account"
              value={account.id}
              className="flex min-h-[60px] w-full items-center gap-3 rounded-xl border border-ink/10 bg-white px-3.5 py-2.5 text-left shadow-sm transition hover:border-pine-800/25 hover:bg-pine-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pine-800 focus-visible:ring-offset-2"
            >
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-pine-100 text-[15px] text-pine-800" aria-hidden>
                {ROLE_ICON[account.role]}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-bold text-ink">
                  {account.displayName}
                </span>
                <span className="block truncate text-[12.5px] text-muted">
                  {account.role} · {account.blurb}
                </span>
              </span>
              <span className="shrink-0 text-muted" aria-hidden>→</span>
            </button>
          </form>
        ))}
      </div>
    </div>
  );
}

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNextPath(params.get("next"));
  const demoUnknown = params.get("demo") === "unknown";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [resetMsg, setResetMsg] = useState("");
  const [resetting, setResetting] = useState(false);

  const requestReset = async () => {
    setErr("");
    setResetMsg("");
    if (!email.trim()) {
      setErr("Enter your email address to reset your password.");
      return;
    }
    setResetting(true);
    try {
      const res = await fetch("/api/email/password-reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string; emailSent?: boolean };
      if (!res.ok || json.error) {
        setErr(json.error || "Could not send the password-reset link.");
      } else if (json.emailSent === false) {
        setResetMsg("If an account exists, a password-reset email could not be sent. Check the notification log or contact your administrator.");
      } else {
        setResetMsg("If an account exists, a password-reset link has been sent.");
      }
    } catch {
      setErr("Network error sending the password-reset link.");
    } finally {
      setResetting(false);
    }
  };

  const signIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    const sb = supabaseBrowser();
    if (!sb) {
      setErr("Sign-in isn't available right now. Please contact your administrator.");
      return;
    }
    setBusy(true);
    const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
    void fetch("/api/audit/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: email.trim(),
        result: error ? "failure" : "success",
        reason: error?.message ?? "",
      }),
    }).catch(() => {});
    setBusy(false);
    if (error) {
      setErr(error.message);
      return;
    }
    router.replace(next);
    router.refresh();
  };

  // Evaluation sign-in only appears while real sign-in is unconfigured —
  // once accounts are connected, this page shows the standard sign-in only.
  const showDemo = isDemoMode && !isSupabaseConfigured;
  const showPasswordForm = isSupabaseConfigured;
  const setupMissing = !isDemoMode && !isSupabaseConfigured;

  return (
    <div className="min-h-dvh bg-sand">
      <header className="border-b border-ink/[0.08] bg-white/90">
        <div className="mx-auto flex h-16 max-w-[1280px] items-center gap-2.5 px-4 sm:px-6">
          <Link href="/" className="flex items-center" aria-label="NB Courier home">
            <Logo className="h-11 w-auto" priority />
          </Link>
          <Link href="/" className="btn btn-sm ml-auto">← Back to site</Link>
        </div>
      </header>

      <main className="mx-auto grid max-w-[1020px] grid-cols-[minmax(0,1fr)] gap-4 px-4 py-10 sm:px-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="card !p-6 sm:!p-8">
          <div className="label">Sign in</div>
          <h1 className="mt-1 text-[26px] font-bold tracking-tight">Sign in to your workspace</h1>
          <p className="mt-1 max-w-[52ch] text-[14px] text-muted">
            Use the account your organization provided. Your role determines which
            workspace opens for you and what you&apos;re able to see and do —
            every account has exactly one role.
          </p>

          {setupMissing && (
            <div role="alert" className="mt-4 rounded-xl bg-amber-50 px-3.5 py-3 text-sm text-amber-900 ring-1 ring-amber-600/25">
              <p className="font-bold">Sign-in is currently unavailable.</p>
              <p className="mt-1">
                Your organization&apos;s sign-in hasn&apos;t been connected yet.
                Please contact your administrator for access.
              </p>
            </div>
          )}

          {showDemo && <DemoSignIn next={next} />}
          {showDemo && demoUnknown && (
            <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3.5 py-3 text-sm font-medium text-red-700 ring-1 ring-red-600/20">
              That workspace wasn&apos;t recognized — please choose one below.
            </p>
          )}

          {showPasswordForm && (
            <form onSubmit={signIn} className="mt-5 grid max-w-[420px] gap-3">
              <label className="grid gap-1.5 text-sm font-semibold">Work email
                <input className="input" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@facility.org" />
              </label>
              <label className="grid gap-1.5 text-sm font-semibold">Password
                <input className="input" type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" />
              </label>
              {err && <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-3 text-sm font-medium text-red-700 ring-1 ring-red-600/20">{err}</p>}
              {resetMsg && <p role="status" className="rounded-xl bg-emerald-50 px-3.5 py-3 text-sm font-medium text-emerald-800 ring-1 ring-emerald-600/20">{resetMsg}</p>}
              <button className="btn btn-primary btn-lg" disabled={busy} aria-busy={busy}>
                {busy ? "Signing in…" : "Sign in →"}
              </button>
              <button type="button" className="btn btn-sm btn-ghost justify-self-start !px-0 text-muted" onClick={requestReset} disabled={resetting}>
                {resetting ? "Sending reset link…" : "Forgot password?"}
              </button>
            </form>
          )}

        </div>

        <aside className="grid content-start gap-4">
          <div className="card !bg-pine-950 !text-white !border-pine-950">
            <h2 className="text-[16px] font-bold">No account yet?</h2>
            <p className="mt-1 text-[13.5px] text-white/70">Accounts are provisioned by an administrator with the correct role and customized service mapping.</p>
            <Link href="/#access" className="btn mt-3 w-full !border-transparent !bg-lime-soft !text-pine-950">Create a Client Account</Link>
          </div>
          <div className="card">
            <h2 className="text-[15px] font-bold">One account, one workspace</h2>
            <ul className="mt-2 space-y-1.5 text-[13px] text-muted">
              <li>✓ Drivers see their routes, instructions, and earnings — nothing beyond their run</li>
              <li>✓ Clients see only their own orders, tracking, and customized service pricing</li>
              <li>✓ Dispatch oversight and financial controls stay limited to authorized operations roles</li>
            </ul>
          </div>
        </aside>
      </main>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-muted">Loading sign-in…</div>}>
      <LoginForm />
    </Suspense>
  );
}
