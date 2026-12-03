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
  first_name?: string | null;
  last_name?: string | null;
  middle_initial?: string | null;
  staff_kind?: "individual" | "company" | null;
  company_name?: string | null;
  ssn?: string | null;
  tin?: string | null;
  address_1?: string | null;
  address_2?: string | null;
  city?: string | null;
  state?: string | null;
  zip?: string | null;
}

function rows(value: unknown): ProfileRow[] {
  return Array.isArray(value) ? (value as ProfileRow[]) : [];
}

export function mapStaffRows(value: unknown): StaffMember[] {
  return rows(value).map((row) => {
    const member: StaffMember = {
      id: String(row.id),
      email: String(row.email),
      role: row.role,
      accountType: row.account_type ?? "staff",
      status: row.status ?? "active",
      organizationId: row.organization_id ?? null,
      displayName: row.display_name ?? null,
    };
    if (row.first_name !== undefined) member.firstName = row.first_name ?? null;
    if (row.last_name !== undefined) member.lastName = row.last_name ?? null;
    if (row.middle_initial !== undefined) member.middleInitial = row.middle_initial ?? null;
    if (row.staff_kind !== undefined) member.staffKind = row.staff_kind ?? null;
    if (row.company_name !== undefined) member.companyName = row.company_name ?? null;
    if (row.ssn !== undefined) member.ssn = row.ssn ?? null;
    if (row.tin !== undefined) member.tin = row.tin ?? null;
    if (row.address_1 !== undefined) member.address1 = row.address_1 ?? null;
    if (row.address_2 !== undefined) member.address2 = row.address_2 ?? null;
    if (row.city !== undefined) member.city = row.city ?? null;
    if (row.state !== undefined) member.state = row.state ?? null;
    if (row.zip !== undefined) member.zip = row.zip ?? null;
    return member;
  });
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
