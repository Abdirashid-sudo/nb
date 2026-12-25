import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { isSupabaseConfigured, supabaseUrl } from "./supabase-config";

/**
 * Server-only Supabase client using the service-role key. Never import this
 * from a client component. The key must stay out of NEXT_PUBLIC_ variables.
 */
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";

export function isAdminConfigured(): boolean {
  return isSupabaseConfigured && !!serviceRoleKey;
}

export function supabaseAdmin(): SupabaseClient | null {
  if (!isAdminConfigured()) return null;
  return createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function generateRecoveryLink(
  email: string,
  displayName?: string
): Promise<AccountLink> {
  const admin = supabaseAdmin();
  if (!admin) return { error: "Invitation service is not available right now." };
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const redirectTo = `${appUrl}/set-password`;
  void displayName;
  const recovery = await admin.auth.admin.generateLink({
    type: "recovery",
    email,
    options: { redirectTo },
  });
  if (recovery.error || !recovery.data?.user) {
    return { error: recovery.error?.message || "Could not create a password-reset link." };
  }
  return { userId: recovery.data.user.id, url: recovery.data.properties?.action_link };
}

export interface AccountLink {
  userId?: string;
  url?: string;
  error?: string;
}

/**
 * Create an auth user (or reuse an existing one) and return a time-limited
 * invite/recovery link to deliver through Resend. Server-only.
 */
export async function generateAccountLink(
  email: string,
  displayName?: string,
  preferRecovery = false
): Promise<AccountLink> {
  const admin = supabaseAdmin();
  if (!admin) return { error: "Invitation service is not available right now." };

  const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const redirectTo = `${appUrl}/set-password`;
  const data = displayName ? { display_name: displayName } : undefined;

  const createInvite = async () => {
    const invite = await admin.auth.admin.generateLink({
      type: "invite",
      email,
      options: { redirectTo, data },
    });
    if (!invite.error && invite.data?.user && invite.data.properties?.action_link) {
      return {
        result: { userId: invite.data.user.id, url: invite.data.properties.action_link } as AccountLink,
        error: null as string | null,
      };
    }
    return { result: null, error: invite.error?.message ?? null };
  };

  const createRecovery = async () => {
    const recovery = await admin.auth.admin.generateLink({
      type: "recovery",
      email,
      options: { redirectTo },
    });
    if (!recovery.error && recovery.data?.user && recovery.data.properties?.action_link) {
      return {
        result: { userId: recovery.data.user.id, url: recovery.data.properties.action_link } as AccountLink,
        error: null as string | null,
      };
    }
    return { result: null, error: recovery.error?.message ?? null };
  };

  let inviteError: string | null = null;
  let recoveryError: string | null = null;
  if (preferRecovery) {
    const recovery = await createRecovery();
    if (recovery.result) return recovery.result;
    recoveryError = recovery.error;
    const invite = await createInvite();
    if (invite.result) return invite.result;
    inviteError = invite.error;
  } else {
    const invite = await createInvite();
    if (invite.result) return invite.result;
    inviteError = invite.error;
    // The user may already exist in Supabase Auth; send a recovery link instead.
    const recovery = await createRecovery();
    if (recovery.result) return recovery.result;
    recoveryError = recovery.error;
  }

  console.error("[invitations] generateAccountLink failed", {
    email,
    inviteError,
    recoveryError,
  });
  return {
    error:
      recoveryError ||
      inviteError ||
      "Could not create an invitation link.",
  };
}
