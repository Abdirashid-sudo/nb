import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { StoreProvider } from "@/lib/store";
import { supabaseServer } from "@/lib/supabase-server";
import { isDemoMode } from "@/lib/supabase-config";
import { DEMO_COOKIE, demoAccountById } from "@/lib/demo-auth";
import { SignOutButton } from "@/components/SignOutButton";
import type { Role } from "@/lib/types";
import type { Profile } from "@/lib/auth";

const VALID_ROLES: Role[] = ["Dispatcher", "Manager", "Admin", "Driver", "Client"];

function StoreShell({
  role,
  driverIdx,
  clientIdx,
  email,
  displayName,
  children,
}: {
  role: Role;
  driverIdx: number;
  clientIdx: number;
  email: string;
  displayName: string;
  children: React.ReactNode;
}) {
  return (
    <StoreProvider
      initialRole={role}
      initialDriverIdx={driverIdx}
      initialClientIdx={clientIdx}
      userEmail={email}
      displayName={displayName}
    >
      {children}
    </StoreProvider>
  );
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // Explicit, opt-in demo mode for local review without Supabase.
  if (isDemoMode) {
    const account = demoAccountById(cookies().get(DEMO_COOKIE)?.value);
    if (!account) redirect("/login?next=/app");

    return (
      <StoreShell
        role={account.role}
        driverIdx={Math.max(0, account.driverIdx ?? 0)}
        clientIdx={Math.max(0, account.clientIdx ?? 0)}
        email={account.email}
        displayName={account.displayName}
      >
        {children}
      </StoreShell>
    );
  }

  const sb = supabaseServer();
  if (!sb) {
    return (
      <div className="mx-auto max-w-[640px] p-8">
        <div className="card">
          <div className="label">Unavailable</div>
          <h1 className="section-title mt-1">Workspace isn&apos;t connected</h1>
          <p className="section-sub">Sign-in hasn&apos;t been set up for this site yet. Please contact your administrator for access.</p>
          <a href="/login" className="btn btn-primary mt-4">Go to sign-in</a>
        </div>
      </div>
    );
  }

  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login?next=/app");

  const { data: profile } = await sb
    .from("profiles")
    .select("id,email,role,display_name,driver_idx,client_idx")
    .eq("id", user.id)
    .single<Profile>();

  if (!profile || !VALID_ROLES.includes(profile.role)) {
    return (
      <div className="mx-auto max-w-[640px] p-8">
        <div className="card">
          <div className="label">Access pending</div>
          <h1 className="section-title mt-1">No workspace assigned</h1>
          <p className="section-sub">
            Signed in as {user.email}. Your account isn&apos;t linked to a workspace
            yet — ask your administrator to assign your role, then sign in again.
          </p>
          <SignOutButton />
        </div>
      </div>
    );
  }

  const driverIdx = Math.max(0, profile.driver_idx ?? 0);
  const clientIdx = Math.max(0, profile.client_idx ?? 0);

  return (
    <StoreShell
      role={profile.role}
      driverIdx={driverIdx}
      clientIdx={clientIdx}
      email={profile.email || user.email || ""}
      displayName={profile.display_name || ""}
    >
      {children}
    </StoreShell>
  );
}
