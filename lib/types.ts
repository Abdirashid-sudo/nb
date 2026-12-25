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
  | "Draft"
  | "Unassigned"
  | "Assigned"
  | "In transit"
  | "Delivered"
  | "Pending review"
  | "Cancelled";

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
  // Address snapshots captured when the order was submitted. Later edits to a
  // client's saved locations never change a submitted order.
  fromAddress?: string;
  toAddress?: string;
  fromAddressLabel?: string;
  toAddressLabel?: string;
  fromLocationId?: string;
  toLocationId?: string;
  fromCustomAddress?: boolean;
  toCustomAddress?: boolean;
  deliveredAt?: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  terms?: any;
  invoiceId?: string;
  createdAt?: string;
  contractVersionId?: string;
  pricingVersion?: number;
  pricingRevision?: number;
  pricingSnapshot?: PricingSnapshot;
  pricingHistory?: PricingRevision[];
  waitArrival?: string;
  waitStart?: string;
  waitEnd?: string;
  waitMinutes?: number;
  waitReason?: string;
  waitingCharge?: number;
  waitRecordedBy?: string;
  waitRecordedAt?: string;
  waitingHistory?: WaitingHistoryEntry[];
}

export interface WaitingHistoryEntry {
  at: string;
  actor?: string;
  explanation?: string;
  waitStart?: string;
  waitEnd?: string;
  waitMinutes?: number;
  waitReason?: string;
  waitingCharge?: number;
}

export interface InstructionMsg {
  key: number;
  driver: number | null;
  id: number;
  text: string;
  ack: boolean;
  last: number;
}

export type PricingModel = "Base fee with included mileage" | "Mileage from first mile";
export type BaseFeeScope = "Entire request" | "Each destination" | "Each item";
export type DistanceMethod =
  | "Original pickup to each destination"
  | "Consecutive segments by destination quantity"
  | "Consecutive segments by onboard quantity";
export type ReturnMethod = "One way" | "Double mileage" | "Defined return leg";
export type IncludedMileageScope = "Entire request" | "Each destination" | "Each segment";
export type QuantityMode = "None" | "Per item" | "Tiered per item";
export type TierReset = "Entire request" | "Each destination" | "Each segment";
export type StopChargeBasis = "Delivery visits" | "Pickup visits" | "Both";
export type StopChargeScope = "Entire request" | "Each destination";
export type WaitingAllowanceScope = "Per order" | "Per stop";
export type PartialIncrement = "Round up" | "Proportional" | "Full increments only";
export type MinimumChargeScope = "Transportation only" | "Final total";

export interface QuantityTier {
  /** Inclusive last item position this tier covers; null means "and onward". */
  upTo: number | null;
  /** Explicit per-mile, per-item rate. */
  rate?: number;
  /** Percentage discount from the contract's standard rate. */
  discountPct?: number;
}

export interface RateTerms {
  // Legacy fields (still required so older rows and seeds keep working).
  base: number;
  rate: number;
  returnMode: "One way" | "Mileage premium" | "Round trip";
  premium: number;
  basis: "Previous stop" | "Original pickup";
  units: "Per item" | "Per trip";
  tier: number;
  discount: number;

  // Contract Rules fields. When omitted, the engine mirrors the legacy rules.
  pricingModel?: PricingModel;
  includedMiles?: number;
  includedMilesScope?: IncludedMileageScope;
  excessRate?: number;
  baseScope?: BaseFeeScope;
  distanceMethod?: DistanceMethod;
  returnMethod?: ReturnMethod;
  /** Miles from the final stop back to the contract's return location. */
  returnMiles?: number;
  quantityMode?: QuantityMode;
  tiers?: QuantityTier[];
  tierReset?: TierReset;
  stopsEnabled?: boolean;
  includedStops?: number;
  extraStopFee?: number;
  stopChargeBasis?: StopChargeBasis;
  stopChargeScope?: StopChargeScope;
  waitingEnabled?: boolean;
  includedWaitMinutes?: number;
  waitIncrementMinutes?: number;
  waitIncrementRate?: number;
  partialIncrement?: PartialIncrement;
  waitingScope?: WaitingAllowanceScope;
  minimumQuantity?: number;
  minimumAffectsTiers?: boolean;
  minimumCharge?: number;
  minimumChargeScope?: MinimumChargeScope;
  currency?: string;

  // Contract metadata carried with a saved rule set.
  contractNumber?: string;
  effectiveDate?: string;
  expirationDate?: string;

  // Applicability of the rule set.
  itemTypes?: string[];
  locations?: string[];
}

export type ContractVersionStatus = "Draft" | "Active" | "Superseded" | "Expired";

export interface ContractVersion {
  id: string;
  clientId?: string;
  service: string;
  contractNumber?: string;
  version: number;
  status: ContractVersionStatus;
  currency: string;
  effectiveDate?: string;
  expirationDate?: string;
  createdBy?: string;
  approvedBy?: string;
  approvedAt?: string;
  createdAt?: string;
  terms: RateTerms;
}

export interface PricingSnapshotLine {
  index: number;
  dest: string;
  qty: number;
  distance: number;
  billableMiles: number;
  coveredMiles: number;
  excessMiles: number;
  quantityBasis: number;
  combinedRate: number;
  baseFee: number;
  mileageCharge: number;
  stopFee: number;
  waitingCharge: number;
  minimumAdjustment: number;
  value: number;
  breakdown: string;
}

export interface PricingSnapshotTotals {
  base: number;
  mileage: number;
  stops: number;
  waiting: number;
  minimumAdjustment: number;
  total: number;
}

export interface PricingSnapshot {
  contractVersionId?: string;
  contractNumber?: string;
  version?: number;
  currency: string;
  pricingEffectiveDate?: string;
  calculatedAt: string;
  rounding: string;
  distanceSource: string;
  sequence: string[];
  items: { dest: string; qty: number }[];
  lines: PricingSnapshotLine[];
  totals: PricingSnapshotTotals;
  settings: Record<string, unknown>;
  steps: string[];
}

export type ContractDocumentKind = "Agreement" | "Signed agreement" | "Amendment";
export type ContractDocumentStatus = "Uploaded" | "Signed" | "Superseded";

export interface ContractDocument {
  id: string;
  clientId: string;
  service?: string;
  kind: ContractDocumentKind;
  fileName: string;
  storagePath?: string;
  mimeType?: string;
  sizeBytes?: number;
  version: number;
  status: ContractDocumentStatus;
  effectiveDate?: string;
  notes?: string;
  uploadedBy?: string;
  uploadedAt?: string;
}

export type EmailStatus = "queued" | "success" | "delivered" | "failed" | "skipped";

export interface EmailMessage {
  id: string;
  createdAt: string;
  purpose: string;
  recipient: string;
  subject: string;
  status: EmailStatus;
  channel?: string;
  error?: string;
  attempts: number;
  clientId?: string;
  entityType?: string;
  entityId?: string;
  sentAt?: string;
  deliveredAt?: string;
  lastAttemptAt?: string;
  providerId?: string;
}

export interface AuditEvent {
  id: string;
  createdAt: string;
  actorEmail?: string;
  actorName?: string;
  actorRole?: string;
  action: string;
  entityType: string;
  entityId?: string;
  clientId?: string;
  result: string;
  reason?: string;
  oldValues?: unknown;
  newValues?: unknown;
  metadata?: unknown;
  ip?: string;
  userAgent?: string;
}

export type InvoiceStatus = "Draft" | "Finalized" | "Void";

export interface InvoiceLine {
  id: string;
  orderId?: number;
  serviceDate?: string;
  orderNumber?: number;
  service?: string;
  quantity: number;
  fromSite?: string;
  toSite?: string;
  mileage: number;
  mileageBasis?: string;
  mileageRate?: number;
  baseFee: number;
  mileageCharge: number;
  waitingCharge: number;
  adjustment: number;
  lineTotal: number;
}

export interface InvoiceAdjustment {
  id: string;
  orderId?: number;
  amount: number;
  reason: string;
  createdBy?: string;
  createdAt?: string;
}

export interface Invoice {
  id: string;
  clientId: string;
  periodStart: string;
  periodEnd: string;
  status: InvoiceStatus;
  currency: string;
  subtotal: number;
  adjustments: number;
  total: number;
  orderCount: number;
  notes?: string;
  dueDate?: string;
  publishedAt?: string;
  createdBy?: string;
  createdAt?: string;
  finalizedBy?: string;
  finalizedAt?: string;
  lines?: InvoiceLine[];
  adjustmentEntries?: InvoiceAdjustment[];
}

/** A prior calculation retained after an order was repriced. */
export interface PricingRevision {
  revision: number;
  snapshot: PricingSnapshot;
  reason: string;
  actor?: string;
  at: string;
}

export type ClientEventAction =
  | "approved"
  | "rejected"
  | "suspended"
  | "reactivated"
  | "reapproved"
  | "deactivated"
  | "activated"
  | "updated";

export interface ClientEvent {
  action: ClientEventAction;
  reason?: string;
  actor?: string;
  at?: string;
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
  accountNumber?: string;
  companyIdentifier?: string;
  taxId?: string;
  billingContactName?: string;
  billingContactEmail?: string;
  billingContactPhone?: string;
  active: boolean;
  status?: AccountStatus;
  registrationEmail?: string;
  registrationNote?: string;
  /** Latest lifecycle decision, mirrored from the event log for quick display. */
  statusReason?: string;
  statusBy?: string;
  statusAt?: string;
  /** Approvals, rejections, suspensions and reactivations in order. */
  events?: ClientEvent[];
  rates: Record<string, RateTerms>;
}

export interface ClientLocation {
  id: string;
  clientId: string;
  name: string;
  /** Address label when a site has several entrances/addresses. */
  label?: string;
  address?: string;
  street?: string;
  suite?: string;
  city?: string;
  state?: string;
  zip?: string;
  phone?: string;
  contact?: string;
  notes?: string;
  active: boolean;
}

/** Full address for display, prefer structured fields but honor legacy text. */
export function locationAddress(location: Pick<ClientLocation, "address" | "street" | "suite" | "city" | "state" | "zip">): string {
  const parts = [
    location.street,
    location.suite,
    [location.city, location.state, location.zip].filter(Boolean).join(" "),
  ]
    .map((part) => (part ?? "").trim())
    .filter(Boolean);
  if (parts.length) return parts.join(", ");
  return (location.address ?? "").trim();
}

export interface ClientDepartment {
  id: string;
  clientId: string;
  name: string;
  contactName?: string;
  contactEmail?: string;
  phone?: string;
  notes?: string;
  active: boolean;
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
  contractVersions?: ContractVersion[];
  contractDocuments?: ContractDocument[];
  invoices?: Invoice[];
  auditEvents?: AuditEvent[];
  emailMessages?: EmailMessage[];
  clientLocations?: ClientLocation[];
  clientDepartments?: ClientDepartment[];
  team: TeamState;
}
