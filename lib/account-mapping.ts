import type {
  AccountStatus,
  AccountType,
  ContractDocument,
  ContractDocumentKind,
  ContractDocumentStatus,
  ContractVersion,
  ContractVersionStatus,
  Invoice,
  InvoiceAdjustment,
  InvoiceLine,
  InvoiceStatus,
  AuditEvent,
  EmailMessage,
  EmailStatus,
  ClientLocation,
  ClientDepartment,
  OrgUser,
  QuantityTier,
  RateTerms,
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

/** Row shape returned by public.client_rates (all Contract Rules columns). */
export interface RateTermsRow {
  base?: unknown;
  rate?: unknown;
  return_mode?: unknown;
  premium?: unknown;
  basis?: unknown;
  units?: unknown;
  tier?: unknown;
  discount?: unknown;
  pricing_model?: unknown;
  included_miles?: unknown;
  included_miles_scope?: unknown;
  excess_rate?: unknown;
  base_scope?: unknown;
  distance_method?: unknown;
  return_method?: unknown;
  return_miles?: unknown;
  quantity_mode?: unknown;
  tiers?: unknown;
  tier_reset?: unknown;
  stops_enabled?: unknown;
  included_stops?: unknown;
  extra_stop_fee?: unknown;
  stop_charge_basis?: unknown;
  stop_charge_scope?: unknown;
  waiting_enabled?: unknown;
  included_wait_minutes?: unknown;
  wait_increment_minutes?: unknown;
  wait_increment_rate?: unknown;
  partial_increment?: unknown;
  waiting_scope?: unknown;
  minimum_quantity?: unknown;
  minimum_affects_tiers?: unknown;
  minimum_charge?: unknown;
  minimum_charge_scope?: unknown;
  currency?: unknown;
  item_types?: unknown;
  locations?: unknown;
}

const num = (value: unknown, fallback = 0): number => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};

function toStringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const items = value.map((item) => String(item).trim()).filter(Boolean);
  return items.length ? items : undefined;
}

function mapTiers(value: unknown): QuantityTier[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const tiers = value
    .filter((tier): tier is Record<string, unknown> => !!tier && typeof tier === "object")
    .map((tier) => ({
      upTo: tier.upTo === null || tier.upTo === undefined ? null : num(tier.upTo),
      ...(tier.rate !== undefined ? { rate: num(tier.rate) } : {}),
      ...(tier.discountPct !== undefined ? { discountPct: num(tier.discountPct) } : {}),
    }));
  return tiers.length ? tiers : undefined;
}

/** Map a client_rates row into the app's RateTerms shape. */
export function mapRateTermsRow(row: RateTermsRow): RateTerms {
  return {
    base: num(row.base),
    rate: num(row.rate),
    returnMode: (row.return_mode as RateTerms["returnMode"]) ?? "One way",
    premium: num(row.premium),
    basis: (row.basis as RateTerms["basis"]) ?? "Previous stop",
    units: (row.units as RateTerms["units"]) ?? "Per item",
    tier: Math.trunc(num(row.tier)),
    discount: num(row.discount),
    pricingModel: (row.pricing_model as RateTerms["pricingModel"]) ?? undefined,
    includedMiles: num(row.included_miles),
    includedMilesScope: (row.included_miles_scope as RateTerms["includedMilesScope"]) ?? undefined,
    excessRate: row.excess_rate === null || row.excess_rate === undefined ? undefined : num(row.excess_rate),
    baseScope: (row.base_scope as RateTerms["baseScope"]) ?? undefined,
    distanceMethod: (row.distance_method as RateTerms["distanceMethod"]) ?? undefined,
    returnMethod: (row.return_method as RateTerms["returnMethod"]) ?? undefined,
    returnMiles: num(row.return_miles),
    quantityMode: (row.quantity_mode as RateTerms["quantityMode"]) ?? undefined,
    tiers: mapTiers(row.tiers),
    tierReset: (row.tier_reset as RateTerms["tierReset"]) ?? undefined,
    stopsEnabled: !!row.stops_enabled,
    includedStops: Math.trunc(num(row.included_stops)),
    extraStopFee: num(row.extra_stop_fee),
    stopChargeBasis: (row.stop_charge_basis as RateTerms["stopChargeBasis"]) ?? undefined,
    stopChargeScope: (row.stop_charge_scope as RateTerms["stopChargeScope"]) ?? undefined,
    waitingEnabled: !!row.waiting_enabled,
    includedWaitMinutes: Math.trunc(num(row.included_wait_minutes)),
    waitIncrementMinutes: Math.trunc(num(row.wait_increment_minutes, 10)),
    waitIncrementRate: num(row.wait_increment_rate),
    partialIncrement: (row.partial_increment as RateTerms["partialIncrement"]) ?? undefined,
    waitingScope: (row.waiting_scope as RateTerms["waitingScope"]) ?? undefined,
    minimumQuantity: Math.trunc(num(row.minimum_quantity)),
    minimumAffectsTiers: row.minimum_affects_tiers === undefined ? true : !!row.minimum_affects_tiers,
    minimumCharge: num(row.minimum_charge),
    minimumChargeScope: (row.minimum_charge_scope as RateTerms["minimumChargeScope"]) ?? undefined,
    currency: (row.currency as string) ?? "USD",
    itemTypes: toStringArray(row.item_types),
    locations: toStringArray(row.locations),
  };
}

/** Row shape returned by public.contract_documents. */
export interface ContractDocumentRow {
  id: string;
  client_id: string;
  service?: string | null;
  kind?: string | null;
  file_name: string;
  storage_path?: string | null;
  mime_type?: string | null;
  size_bytes?: unknown;
  version?: number | null;
  status?: string | null;
  effective_date?: string | null;
  notes?: string | null;
  uploaded_by_name?: string | null;
  uploaded_at?: string | null;
}

export function mapContractDocumentRow(row: ContractDocumentRow): ContractDocument {
  return {
    id: String(row.id),
    clientId: String(row.client_id),
    service: row.service ?? undefined,
    kind: (row.kind as ContractDocumentKind) ?? "Agreement",
    fileName: row.file_name,
    storagePath: row.storage_path ?? undefined,
    mimeType: row.mime_type ?? undefined,
    sizeBytes: row.size_bytes == null ? undefined : Number(row.size_bytes),
    version: Math.trunc(num(row.version, 1)),
    status: (row.status as ContractDocumentStatus) ?? "Uploaded",
    effectiveDate: row.effective_date ?? undefined,
    notes: row.notes ?? undefined,
    uploadedBy: row.uploaded_by_name ?? undefined,
    uploadedAt: row.uploaded_at ?? undefined,
  };
}

/** Row shape returned by public.contract_versions. */
export interface ContractVersionRow {
  id: string;
  client_id?: string | null;
  service: string;
  contract_number?: string | null;
  version?: number | null;
  status?: string | null;
  currency?: string | null;
  effective_date?: string | null;
  expiration_date?: string | null;
  terms?: unknown;
  created_by_name?: string | null;
  approved_by_name?: string | null;
  approved_at?: string | null;
  created_at?: string | null;
}

/** Merge a stored camelCase terms object with the legacy required fields. */
export function mapRateTermsJson(value: unknown): RateTerms {
  const terms = (value && typeof value === "object" ? value : {}) as Partial<RateTerms>;
  return {
    base: 0,
    rate: 0,
    returnMode: "One way",
    premium: 0,
    basis: "Previous stop",
    units: "Per item",
    tier: 0,
    discount: 0,
    ...terms,
  };
}

export function mapContractVersionRow(row: ContractVersionRow): ContractVersion {
  const terms = mapRateTermsJson(row.terms);
  return {
    id: String(row.id),
    clientId: row.client_id ?? undefined,
    service: row.service,
    contractNumber: row.contract_number ?? undefined,
    version: Math.trunc(num(row.version)),
    status: (row.status as ContractVersionStatus) ?? "Active",
    currency: (row.currency as string) ?? terms.currency ?? "USD",
    effectiveDate: row.effective_date ?? undefined,
    expirationDate: row.expiration_date ?? undefined,
    createdBy: row.created_by_name ?? undefined,
    approvedBy: row.approved_by_name ?? undefined,
    approvedAt: row.approved_at ?? undefined,
    createdAt: row.created_at ?? undefined,
    terms,
  };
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

export interface InvoiceRow {
  id: string;
  client_id: string;
  period_start: string;
  period_end: string;
  status?: string | null;
  currency?: string | null;
  subtotal?: unknown;
  adjustments?: unknown;
  total?: unknown;
  order_count?: unknown;
  notes?: string | null;
  due_date?: string | null;
  published_at?: string | null;
  created_by_name?: string | null;
  created_at?: string | null;
  finalized_by_name?: string | null;
  finalized_at?: string | null;
}

export function mapInvoiceRow(row: InvoiceRow): Invoice {
  return {
    id: String(row.id),
    clientId: String(row.client_id),
    periodStart: row.period_start,
    periodEnd: row.period_end,
    status: (row.status as InvoiceStatus) ?? "Draft",
    currency: (row.currency as string) ?? "USD",
    subtotal: num(row.subtotal),
    adjustments: num(row.adjustments),
    total: num(row.total),
    orderCount: Math.trunc(num(row.order_count)),
    notes: row.notes ?? undefined,
    dueDate: row.due_date ?? undefined,
    publishedAt: row.published_at ?? undefined,
    createdBy: row.created_by_name ?? undefined,
    createdAt: row.created_at ?? undefined,
    finalizedBy: row.finalized_by_name ?? undefined,
    finalizedAt: row.finalized_at ?? undefined,
  };
}

export interface InvoiceLineRow {
  id: string;
  order_id?: unknown;
  service_date?: string | null;
  order_number?: unknown;
  service?: string | null;
  quantity?: unknown;
  from_site?: string | null;
  to_site?: string | null;
  mileage?: unknown;
  mileage_basis?: string | null;
  mileage_rate?: unknown;
  base_fee?: unknown;
  mileage_charge?: unknown;
  waiting_charge?: unknown;
  adjustment?: unknown;
  line_total?: unknown;
}

export function mapInvoiceLineRow(row: InvoiceLineRow): InvoiceLine {
  return {
    id: String(row.id),
    orderId: row.order_id == null ? undefined : Number(row.order_id),
    serviceDate: row.service_date ?? undefined,
    orderNumber: row.order_number == null ? undefined : Number(row.order_number),
    service: row.service ?? undefined,
    quantity: Math.trunc(num(row.quantity, 1)),
    fromSite: row.from_site ?? undefined,
    toSite: row.to_site ?? undefined,
    mileage: num(row.mileage),
    mileageBasis: row.mileage_basis ?? undefined,
    mileageRate: row.mileage_rate == null ? undefined : num(row.mileage_rate),
    baseFee: num(row.base_fee),
    mileageCharge: num(row.mileage_charge),
    waitingCharge: num(row.waiting_charge),
    adjustment: num(row.adjustment),
    lineTotal: num(row.line_total),
  };
}

export interface InvoiceAdjustmentRow {
  id: string;
  order_id?: unknown;
  amount?: unknown;
  reason?: string | null;
  created_by_name?: string | null;
  created_at?: string | null;
}

export function mapInvoiceAdjustmentRow(row: InvoiceAdjustmentRow): InvoiceAdjustment {
  return {
    id: String(row.id),
    orderId: row.order_id == null ? undefined : Number(row.order_id),
    amount: num(row.amount),
    reason: row.reason ?? "",
    createdBy: row.created_by_name ?? undefined,
    createdAt: row.created_at ?? undefined,
  };
}

export interface AuditEventRow {
  id: string;
  created_at?: string | null;
  actor_email?: string | null;
  actor_name?: string | null;
  actor_role?: string | null;
  action?: string | null;
  entity_type?: string | null;
  entity_id?: string | null;
  client_id?: string | null;
  result?: string | null;
  reason?: string | null;
  old_values?: unknown;
  new_values?: unknown;
  metadata?: unknown;
  ip?: string | null;
  user_agent?: string | null;
}

export function mapAuditEventRow(row: AuditEventRow): AuditEvent {
  return {
    id: String(row.id),
    createdAt: row.created_at ?? new Date().toISOString(),
    actorEmail: row.actor_email ?? undefined,
    actorName: row.actor_name ?? undefined,
    actorRole: row.actor_role ?? undefined,
    action: row.action ?? "",
    entityType: row.entity_type ?? "",
    entityId: row.entity_id ?? undefined,
    clientId: row.client_id ?? undefined,
    result: row.result ?? "success",
    reason: row.reason ?? undefined,
    oldValues: row.old_values ?? undefined,
    newValues: row.new_values ?? undefined,
    metadata: row.metadata ?? undefined,
    ip: row.ip ?? undefined,
    userAgent: row.user_agent ?? undefined,
  };
}

export interface EmailMessageRow {
  id: string;
  created_at?: string | null;
  purpose?: string | null;
  recipient?: string | null;
  subject?: string | null;
  status?: string | null;
  channel?: string | null;
  provider_id?: string | null;
  error?: string | null;
  attempts?: unknown;
  client_id?: string | null;
  entity_type?: string | null;
  entity_id?: string | null;
  sent_at?: string | null;
  delivered_at?: string | null;
  last_attempt_at?: string | null;
}

export function mapEmailMessageRow(row: EmailMessageRow): EmailMessage {
  return {
    id: String(row.id),
    createdAt: row.created_at ?? new Date().toISOString(),
    purpose: row.purpose ?? "",
    recipient: row.recipient ?? "",
    subject: row.subject ?? "",
    status: (row.status as EmailStatus) ?? "queued",
    channel: row.channel ?? "email",
    providerId: row.provider_id ?? undefined,
    error: row.error ?? undefined,
    attempts: Math.trunc(num(row.attempts, 1)),
    clientId: row.client_id ?? undefined,
    entityType: row.entity_type ?? undefined,
    entityId: row.entity_id ?? undefined,
    sentAt: row.sent_at ?? undefined,
    deliveredAt: row.delivered_at ?? undefined,
    lastAttemptAt: row.last_attempt_at ?? undefined,
  };
}

export interface ClientLocationRow {
  id: string;
  client_id: string;
  name?: string | null;
  label?: string | null;
  address?: string | null;
  street?: string | null;
  suite?: string | null;
  city?: string | null;
  state?: string | null;
  zip?: string | null;
  phone?: string | null;
  contact?: string | null;
  notes?: string | null;
  active?: boolean | null;
}

export function mapClientLocationRow(row: ClientLocationRow): ClientLocation {
  return {
    id: String(row.id),
    clientId: String(row.client_id),
    name: row.name ?? "",
    label: row.label ?? undefined,
    address: row.address ?? undefined,
    street: row.street ?? undefined,
    suite: row.suite ?? undefined,
    city: row.city ?? undefined,
    state: row.state ?? undefined,
    zip: row.zip ?? undefined,
    phone: row.phone ?? undefined,
    contact: row.contact ?? undefined,
    notes: row.notes ?? undefined,
    active: row.active !== false,
  };
}

export interface ClientDepartmentRow {
  id: string;
  client_id: string;
  name?: string | null;
  contact_name?: string | null;
  contact_email?: string | null;
  phone?: string | null;
  notes?: string | null;
  active?: boolean | null;
}

export function mapClientDepartmentRow(row: ClientDepartmentRow): ClientDepartment {
  return {
    id: String(row.id),
    clientId: String(row.client_id),
    name: row.name ?? "",
    contactName: row.contact_name ?? undefined,
    contactEmail: row.contact_email ?? undefined,
    phone: row.phone ?? undefined,
    notes: row.notes ?? undefined,
    active: row.active !== false,
  };
}
