import type { AccountStatus, AccountType, Role } from "./types";
import { CLIENT_ROLES, STAFF_ROLES, isClientRole } from "./types";

export interface Profile {
  id: string;
  email: string;
  role: Role;
  account_type: AccountType;
  status: AccountStatus;
  organization_id: string | null;
  display_name: string | null;
  driver_idx: number | null;
  client_idx: number | null;
}

export const ROLE_LABEL: Record<Role, string> = {
  Dispatcher: "Dispatcher",
  Manager: "Manager",
  Admin: "Administrator",
  Driver: "Driver",
  "Account Manager": "Account Manager",
  "Account Supervisor": "Account Supervisor",
  "Operational User": "Operational User",
  Client: "Client",
};

/**
 * Permission keys are the single source of truth for both the UI map below and
 * the `public.role_permissions` table. Add a key here, seed it in the database,
 * and grant it to roles without rewriting authorization checks.
 */
export const PERMISSIONS = {
  assign: "Assign a driver to an order",
  "message-driver": "Send instructions to drivers",
  "review-proof": "Approve or reject delivery confirmation",
  "resolve-case": "Resolve operational exceptions",
  "quick-order": "Create an operations quick order",
  "new-request-ops": "Create a request on behalf of a client",
  financials: "View order values and financials",
  admin: "Manage fleet and access policy",
  contracts: "Manage client service arrangements",
  pickup: "Confirm a pickup",
  deliver: "Confirm a delivery",
  acknowledge: "Acknowledge instructions",
  "request-delivery": "Create and track delivery requests",
  compose: "Compose team messages",
  "manage-org-users": "Manage users in your own organization",
  "approve-organizations": "Approve or reject client organization registrations",
  "manage-staff": "Create, suspend or deactivate staff accounts",
  "edit-order": "Edit order details",
  "delete-order": "Delete orders",
  "view-org": "View own organization records",
} as const;

export type PermissionKey = keyof typeof PERMISSIONS;

const OPS_PERMISSIONS: PermissionKey[] = [
  "assign",
  "message-driver",
  "review-proof",
  "resolve-case",
  "quick-order",
  "new-request-ops",
  "request-delivery",
  "compose",
];

/** Defaults mirror `public.role_permissions`. The database is authoritative
 *  at runtime; this map keeps the UI responsive before the snapshot loads. */
export const DEFAULT_ROLE_PERMISSIONS: Record<Role, PermissionKey[]> = {
  Admin: [...Object.keys(PERMISSIONS) as PermissionKey[]],
  Manager: [...OPS_PERMISSIONS, "financials", "admin", "contracts", "approve-organizations"],
  Dispatcher: [...OPS_PERMISSIONS],
  Driver: ["pickup", "deliver", "acknowledge"],
  "Account Manager": ["request-delivery", "compose", "manage-org-users", "view-org"],
  "Account Supervisor": ["request-delivery", "compose", "view-org"],
  "Operational User": ["request-delivery", "view-org"],
  Client: ["request-delivery", "view-org"],
};

/** Effective permissions for a role. `financial` gates the dynamic financial
 *  access flag that only an Administrator can grant to Managers. */
export function permissionsFor(role: Role, financial = false): Set<PermissionKey> {
  const granted = DEFAULT_ROLE_PERMISSIONS[role] ?? [];
  return new Set(
    granted.filter((p) => p !== "financials" || financial || role === "Admin")
  );
}

export function can(role: Role, action: string, financial = false): boolean {
  if (action === "financials") {
    return role === "Admin" || (role === "Manager" && financial);
  }
  return permissionsFor(role, financial).has(action as PermissionKey);
}

/** Tabs each role may see. Server layout + dashboard both use this. */
export function allowedTabs(role: Role, financial: boolean): string[] {
  if (role === "Driver")
    return ["My route", "Instructions", "My ledger", "Vehicle", "Team messages", "Driver benefits"];
  if (isClientRole(role)) return [];
  const tabs = ["Dispatch board", "Fleet", "Exceptions", "Team messages", "Driver benefits"];
  if (role === "Admin" || (role === "Manager" && financial)) tabs.push("Financials", "Invoices");
  if (role === "Admin" || role === "Manager") tabs.push("Administration", "Client Management", "Customized Service Arrangements", "Audit log");
  tabs.push("Review checklist");
  return tabs;
}

export const ALL_ROLES: Role[] = [...STAFF_ROLES, ...CLIENT_ROLES, "Client"];
