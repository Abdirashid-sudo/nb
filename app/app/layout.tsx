import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { StoreProvider } from "@/lib/store";
import { supabaseServer } from "@/lib/supabase-server";
import { isDemoMode } from "@/lib/supabase-config";
import { DEMO_COOKIE, demoAccountById } from "@/lib/demo-auth";
import { SignOutButton } from "@/components/SignOutButton";
import { ALL_ROLES, type Profile } from "@/lib/auth";
import type { AccountStatus, AccountType, Role } from "@/lib/types";

function StoreShell({
  role,
  driverIdx,
  clientIdx,
  email,
  displayName,
  accountType,
  accountStatus,
  organizationId,
  children,
}: {
  role: Role;
  driverIdx: number;
  clientIdx: number;
  email: string;
  displayName: string;
  accountType: AccountType;
  accountStatus: AccountStatus;
  organizationId: string | null;
  children: React.ReactNode;
}) {
  return (
    <StoreProvider
      initialRole={role}
      initialDriverIdx={driverIdx}
      initialClientIdx={clientIdx}
      userEmail={email}
      displayName={displayName}
      accountType={accountType}
      accountStatus={accountStatus}
      organizationId={organizationId}
    >
      {children}
    </StoreProvider>
  );
}

function AccessNotice({
  label,
  title,
  children,
}: {
  label: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto max-w-[640px] p-8">
      <div className="card">
        <div className="label">{label}</div>
        <h1 className="section-title mt-1">{title}</h1>
        <p className="section-sub">{children}</p>
        <SignOutButton />
      </div>
    </div>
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
        accountType={account.accountType}
        accountStatus={account.status}
        organizationId={account.organizationId}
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
    .select("id,email,role,account_type,status,organization_id,display_name,driver_idx,client_idx")
    .eq("id", user.id)
    .single<Profile>();

  if (!profile || !ALL_ROLES.includes(profile.role)) {
    return (
      <AccessNotice label="Access pending" title="No workspace assigned">
        Signed in as {user.email}. Your account isn&apos;t linked to a workspace
        yet — ask your administrator to assign your role, then sign in again.
      </AccessNotice>
    );
  }

  if (profile.status === "pending") {
    return (
      <AccessNotice label="Pending approval" title="Your account is awaiting approval">
        Signed in as {user.email}. An NB Courier administrator must approve your
        organization before the workspace opens.
      </AccessNotice>
    );
  }

  if (profile.status === "suspended" || profile.status === "deactivated") {
    return (
      <AccessNotice label="Account unavailable" title={`This account is ${profile.status}`}>
        Signed in as {user.email}. Contact your administrator if you believe this
        is a mistake.
      </AccessNotice>
    );
  }

  // Client organizations must be active before any protected data is shown.
  let resolvedClientIdx = profile.client_idx ?? null;
  if (profile.account_type === "client" && profile.organization_id) {
    const { data: org } = await sb
      .from("clients")
      .select("status,slot")
      .eq("id", profile.organization_id)
      .maybeSingle<{ status: AccountStatus; slot: number }>();

    if (!org || org.status !== "active") {
      return (
        <AccessNotice label="Pending approval" title="Your organization is awaiting approval">
          Signed in as {user.email}. An NB Courier administrator must approve your
          organization before the workspace opens.
        </AccessNotice>
      );
    }
    if (resolvedClientIdx === null || resolvedClientIdx === undefined) {
      resolvedClientIdx = org.slot;
    }
  }

  const driverIdx = Math.max(0, profile.driver_idx ?? 0);
  const clientIdx = Math.max(0, resolvedClientIdx ?? 0);

  return (
    <StoreShell
      role={profile.role}
      driverIdx={driverIdx}
      clientIdx={clientIdx}
      email={profile.email || user.email || ""}
      displayName={profile.display_name || ""}
      accountType={profile.account_type ?? "staff"}
      accountStatus={profile.status ?? "active"}
      organizationId={profile.organization_id ?? null}
    >
      {children}
    </StoreShell>
  );
}
