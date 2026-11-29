import type {
  AccountStatus,
  AccountType,
  OrgUser,
  Role,
  StaffMember,
} from "./types";

/** Row shape returned by public.list_profiles()/list_organization_users(). */
export interface ProfileRow {
  id: string;
  email: string;
  role: Role;
  account_type?: AccountType;
  status?: AccountStatus;
  organization_id?: string | null;
  display_name?: string | null;
}

function rows(value: unknown): ProfileRow[] {
  return Array.isArray(value) ? (value as ProfileRow[]) : [];
}

export function mapStaffRows(value: unknown): StaffMember[] {
  return rows(value).map((row) => ({
    id: String(row.id),
    email: String(row.email),
    role: row.role,
    accountType: row.account_type ?? "staff",
    status: row.status ?? "active",
    organizationId: row.organization_id ?? null,
    displayName: row.display_name ?? null,
  }));
}

export function mapOrgUserRows(value: unknown): OrgUser[] {
  return rows(value).map((row) => ({
    id: String(row.id),
    email: String(row.email),
    role: row.role,
    status: row.status ?? "active",
    displayName: row.display_name ?? null,
    organizationId: row.organization_id ?? null,
  }));
}
