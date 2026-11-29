import type { Role } from "./types";

export const DEMO_COOKIE = "nb_demo_account";

export interface DemoAccount {
  id: string;
  role: Role;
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
    email: "dispatcher@nbmed.test",
    displayName: "Taylor · Dispatcher",
    driverIdx: null,
    clientIdx: null,
    blurb: "Live queue, fleet, exceptions",
  },
  {
    id: "manager",
    role: "Manager",
    email: "manager@nbmed.test",
    displayName: "Morgan · Manager",
    driverIdx: null,
    clientIdx: null,
    blurb: "Dispatch, customized arrangements, financials",
  },
  {
    id: "admin",
    role: "Admin",
    email: "admin@nbmed.test",
    displayName: "Jamie · Admin",
    driverIdx: null,
    clientIdx: null,
    blurb: "Full operations and policy",
  },
  {
    id: "driver-jordan",
    role: "Driver",
    email: "jordan@nbmed.test",
    displayName: "Jordan Lee",
    driverIdx: 0,
    clientIdx: null,
    blurb: "Route, instructions, ledger",
  },
  {
    id: "client-north-valley",
    role: "Client",
    email: "client@nbmed.test",
    displayName: "North Valley Health",
    driverIdx: null,
    clientIdx: 0,
    blurb: "Request and track deliveries",
  },
];

export function demoAccountById(id: string | null | undefined) {
  return DEMO_ACCOUNTS.find((a) => a.id === id) ?? null;
}

export function demoTabFor(account: Pick<DemoAccount, "role">) {
  if (account.role === "Driver") return "My route";
  if (account.role === "Client") return "Client portal";
  return "Dispatch board";
}
