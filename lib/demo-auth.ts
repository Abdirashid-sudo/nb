import type { AccountStatus, AccountType, Role } from "./types";
import { isClientRole } from "./types";

export const DEMO_COOKIE = "nb_demo_account";

export interface DemoAccount {
  id: string;
  role: Role;
  accountType: AccountType;
  status: AccountStatus;
  organizationId: string | null;
  email: string;
  displayName: string;
  driverIdx: number | null;
  clientIdx: number | null;
  blurb: string;
}

/**
 * Fixed accounts for local review only. Demo mode is opt-in via
 * NEXT_PUBLIC_DEMO_MODE=1 and is never used when Supabase Auth is the source
 * of truth.
 */
export const DEMO_ACCOUNTS: DemoAccount[] = [
  {
    id: "dispatcher",
    role: "Dispatcher",
    accountType: "staff",
    status: "active",
    organizationId: null,
    email: "dispatcher@nbmed.test",
    displayName: "Taylor · Dispatcher",
    driverIdx: null,
    clientIdx: null,
    blurb: "Live queue, fleet, exceptions",
  },
  {
    id: "manager",
    role: "Manager",
    accountType: "staff",
    status: "active",
    organizationId: null,
    email: "manager@nbmed.test",
    displayName: "Morgan · Manager",
    driverIdx: null,
    clientIdx: null,
    blurb: "Dispatch, customized arrangements, financials",
  },
  {
    id: "admin",
    role: "Admin",
    accountType: "staff",
    status: "active",
    organizationId: null,
    email: "admin@nbmed.test",
    displayName: "Jamie · Admin",
    driverIdx: null,
    clientIdx: null,
    blurb: "Full operations and policy",
  },
  {
    id: "driver-jordan",
    role: "Driver",
    accountType: "staff",
    status: "active",
    organizationId: null,
    email: "jordan@nbmed.test",
    displayName: "Jordan Lee",
    driverIdx: 0,
    clientIdx: null,
    blurb: "Route, instructions, ledger",
  },
  {
    id: "client-north-valley",
    role: "Account Manager",
    accountType: "client",
    status: "active",
    organizationId: "demo-north-valley",
    email: "client@nbmed.test",
    displayName: "North Valley Health",
    driverIdx: null,
    clientIdx: 0,
    blurb: "Account Manager · request and track",
  },
  {
    id: "client-supervisor",
    role: "Account Supervisor",
    accountType: "client",
    status: "active",
    organizationId: "demo-north-valley",
    email: "supervisor@nbmed.test",
    displayName: "North Valley Health",
    driverIdx: null,
    clientIdx: 0,
    blurb: "Account Supervisor · coordinate and track",
  },
  {
    id: "client-operations",
    role: "Operational User",
    accountType: "client",
    status: "active",
    organizationId: "demo-north-valley",
    email: "operations@nbmed.test",
    displayName: "North Valley Health",
    driverIdx: null,
    clientIdx: 0,
    blurb: "Operational User · create requests",
  },
  {
    id: "client-legacy",
    role: "Client",
    accountType: "client",
    status: "active",
    organizationId: "demo-north-valley",
    email: "legacy@nbmed.test",
    displayName: "North Valley Health",
    driverIdx: null,
    clientIdx: 0,
    blurb: "Legacy client · request and track",
  },
];

export function demoAccountById(id: string | null | undefined) {
  return DEMO_ACCOUNTS.find((a) => a.id === id) ?? null;
}

export function demoTabFor(account: Pick<DemoAccount, "role">) {
  if (account.role === "Driver") return "My route";
  if (isClientRole(account.role)) return "Client portal";
  return "Dispatch board";
}
