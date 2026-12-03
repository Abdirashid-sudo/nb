export const STAFF_ROLES = ["Admin", "Manager", "Dispatcher", "Driver"] as const;
export const CLIENT_ROLES = [
  "Account Manager",
  "Account Supervisor",
  "Operational User",
] as const;

export type StaffRole = (typeof STAFF_ROLES)[number];
export type ClientRole = (typeof CLIENT_ROLES)[number];
/** "Client" is kept as a legacy alias for the original single client role. */
export type Role = StaffRole | ClientRole | "Client";

export type AccountType = "staff" | "client";
export type AccountStatus = "active" | "pending" | "suspended" | "deactivated";

export const ACCOUNT_STATUSES: AccountStatus[] = [
  "active",
  "pending",
  "suspended",
  "deactivated",
];

export function isClientRole(role: Role): boolean {
  return role === "Client" || (CLIENT_ROLES as readonly string[]).includes(role);
}

export function isStaffRole(role: Role): boolean {
  return !isClientRole(role);
}

export type OrderStatus =
  | "Unassigned"
  | "Assigned"
  | "In transit"
  | "Delivered"
  | "Pending review";

export interface Driver {
  id?: string;
  name: string;
  car: string;
  lift: number;
  cap: number;
  cool: boolean;
  online: boolean;
  uniform: boolean;
  clear: boolean;
}

export interface Order {
  id: number;
  from: string;
  to: string;
  cargo: string;
  cool: boolean;
  weight: number;
  qty: number;
  driver: number | null;
  status: OrderStatus;
  due: number; // minutes since midnight
  mins: number;
  mi: number;
  value: number;
  urgent: boolean;
  issue: string;
  history: string[];
  instructions: string;
  contact?: string;
  phone?: string;
  description?: string;
  photo?: string;
  breakdown?: string;
  account?: number;
  request?: number;
  failed?: boolean;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  terms?: any;
}

export interface InstructionMsg {
  key: number;
  driver: number | null;
  id: number;
  text: string;
  ack: boolean;
  last: number;
}

export interface RateTerms {
  base: number;
  rate: number;
  returnMode: "One way" | "Mileage premium" | "Round trip";
  premium: number;
  basis: "Previous stop" | "Original pickup";
  units: "Per item" | "Per trip";
  tier: number;
  discount: number;
}

export interface Client {
  id?: string;
  slot?: number;
  name: string;
  contact?: string;
  firstName?: string;
  lastName?: string;
  gender?: string;
  companyAddress?: string;
  phone?: string;
  contactName?: string;
  contactPhone?: string;
  contactEmail?: string;
  active: boolean;
  status?: AccountStatus;
  registrationEmail?: string;
  registrationNote?: string;
  rates: Record<string, RateTerms>;
}

export interface TeamPost {
  key: string;
  body: string;
  kind: string;
  group: string;
  sender: string;
  to: string[];
  read: string[];
  day: string;
}

export interface TeamPlan {
  id: string;
  to: string;
  label: string;
  body: string;
  kind: string;
  sender: string;
}

export interface TeamGroup {
  id: string;
  name: string;
  members: string[];
}

export interface TeamState {
  posts: TeamPost[];
  plans: TeamPlan[];
  groups: TeamGroup[];
  saved: Record<string, string[]>;
  muted: string[];
  filter: string;
}

export interface StaffMember {
  id: string;
  email: string;
  role: Role;
  accountType: AccountType;
  status: AccountStatus;
  organizationId: string | null;
  displayName: string | null;
  firstName?: string | null;
  lastName?: string | null;
  middleInitial?: string | null;
  staffKind?: "individual" | "company" | null;
  companyName?: string | null;
  ssn?: string | null;
  tin?: string | null;
  address1?: string | null;
  address2?: string | null;
  city?: string | null;
  state?: string | null;
  zip?: string | null;
}

export interface OrgUser {
  id: string;
  email: string;
  role: Role;
  status: AccountStatus;
  displayName: string | null;
  organizationId?: string | null;
}

export interface DbShape {
  staff?: StaffMember[];
  orgUsers?: OrgUser[];
  drivers: Driver[];
  orders: Order[];
  msgs: InstructionMsg[];
  notes: Record<string, [string, string]>;
  interval: number;
  financial: boolean;
  clients: Client[];
  team: TeamState;
}
