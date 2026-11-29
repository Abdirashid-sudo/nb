import type { Role } from "./types";

export interface Profile {
  id: string;
  email: string;
  role: Role;
  display_name: string | null;
  driver_idx: number | null;
  client_idx: number | null;
}

export const ROLE_LABEL: Record<Role, string> = {
  Dispatcher: "Dispatcher",
  Manager: "Manager",
  Admin: "Admin",
  Driver: "Driver",
  Client: "Client",
};

/** Tabs each role may see. Server layout + dashboard both use this. */
export function allowedTabs(role: Role, financial: boolean): string[] {
  if (role === "Driver")
    return ["My route", "Instructions", "My ledger", "Vehicle", "Team messages", "Driver benefits"];
  if (role === "Client") return [];
  const tabs = ["Dispatch board", "Fleet", "Exceptions", "Team messages", "Driver benefits"];
  if (role === "Admin" || (role === "Manager" && financial)) tabs.push("Financials");
  if (role === "Admin" || role === "Manager") tabs.push("Administration", "Customized Service Arrangements");
  tabs.push("Review checklist");
  return tabs;
}

export function can(role: Role, action: string, financial = false): boolean {
  switch (action) {
    case "assign":
    case "message-driver":
    case "review-proof":
    case "resolve-case":
    case "quick-order":
    case "new-request-ops":
      return role === "Dispatcher" || role === "Manager" || role === "Admin";
    case "financials":
      return role === "Admin" || (role === "Manager" && financial);
    case "admin":
    case "contracts":
      return role === "Admin" || role === "Manager";
    case "pickup":
    case "deliver":
    case "acknowledge":
      return role === "Driver";
    case "request-delivery":
      return role === "Client" || role === "Dispatcher" || role === "Manager" || role === "Admin";
    case "compose":
      return role !== "Driver";
    default:
      return false;
  }
}
