import type { SupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { supabaseServer } from "./supabase-server";
import {
  mapContractDocumentRow,
  mapContractVersionRow,
  mapInvoiceAdjustmentRow,
  mapInvoiceLineRow,
  mapInvoiceRow,
  mapAuditEventRow,
  mapClientDepartmentRow,
  mapClientLocationRow,
  mapEmailMessageRow,
  mapOrgUserRows,
  mapRateTermsRow,
  mapStaffRows,
  type ContractDocumentRow,
  type ContractVersionRow,
  type InvoiceAdjustmentRow,
  type InvoiceLineRow,
  type InvoiceRow,
  type AuditEventRow,
  type EmailMessageRow,
  type ClientDepartmentRow,
  type ClientLocationRow,
} from "./account-mapping";
import type { AccountStatus, AccountType, ClientEventAction, DbShape, Role } from "./types";

export interface CallerCtx {
  userId: string;
  role: Role;
  accountType: AccountType;
  status: AccountStatus;
  organizationId: string | null;
  driverIdx: number;
  clientIdx: number;
  email: string;
  displayName: string;
}

/** Resolve the signed-in caller (role comes from profiles, never the client). */
export async function callerContext(): Promise<
  { sb: SupabaseClient; ctx: CallerCtx } | { error: NextResponse }
> {
  const sb = supabaseServer();
  if (!sb) {
    return { error: NextResponse.json({ error: "Workspace isn't connected yet." }, { status: 503 }) };
  }
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) {
    return { error: NextResponse.json({ error: "Not signed in." }, { status: 401 }) };
  }
  const { data: profile, error } = await sb
    .from("profiles")
    .select("role,account_type,status,organization_id,email,display_name,driver_idx,client_idx")
    .eq("id", user.id)
    .single();
  if (error || !profile) {
    return { error: NextResponse.json({ error: "No workspace assigned." }, { status: 403 }) };
  }
  if (profile.status !== "active") {
    return {
      error: NextResponse.json(
        { error: `This account is ${profile.status}. Contact your administrator.` },
        { status: 403 }
      ),
    };
  }
  let orgSlot = profile.client_idx ?? 0;
  if (profile.account_type === "client" && profile.organization_id) {
    const { data: org } = await sb
      .from("clients")
      .select("status,slot")
      .eq("id", profile.organization_id)
      .maybeSingle();
    if (!org || org.status !== "active") {
      return {
        error: NextResponse.json(
          { error: "Your organization is awaiting approval." },
          { status: 403 }
        ),
      };
    }
    if (profile.client_idx === null || profile.client_idx === undefined) {
      orgSlot = Number(org.slot ?? 0);
    }
  }
  return {
    sb,
    ctx: {
      userId: user.id,
      role: profile.role as Role,
      accountType: (profile.account_type as AccountType) ?? "staff",
      status: (profile.status as AccountStatus) ?? "active",
      organizationId: (profile.organization_id as string | null) ?? null,
      driverIdx: Math.max(0, profile.driver_idx ?? 0),
      clientIdx: Math.max(0, orgSlot),
      email: profile.email || user.email || "",
      displayName: profile.display_name || "",
    },
  };
}

const num = (v: unknown, d = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
};

function isSetupError(message: string) {
  return /schema cache|does not exist|relation .* not found/i.test(message);
}

/**
 * Route wrapper: resolves the caller (401/403 on failure), parses the JSON
 * body, and maps unexpected errors to safe HTTP responses.
 */
export async function withCaller(
  req: Request,
  handler: (sb: SupabaseClient, ctx: CallerCtx, body: Record<string, unknown>) => Promise<NextResponse>
): Promise<NextResponse> {
  const c = await callerContext();
  if ("error" in c) return c.error;
  let body: Record<string, unknown> = {};
  if (req.method !== "GET") {
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    }
  }
  try {
    return await handler(c.sb, c.ctx, body);
  } catch (e) {
    const message = e instanceof Error ? e.message : "Request failed.";
    if (message.startsWith("setup:")) {
      return NextResponse.json({ error: message.slice("setup:".length) }, { status: 503 });
    }
    return NextResponse.json({ error: message || "Request failed." }, { status: 500 });
  }
}

/** Map a Supabase/PostgREST error from an rpc call to an HTTP response. */
export function rpcErrorResponse(error: { message: string }): NextResponse {
  const m = error?.message || "";
  if (isSetupError(m)) {
    return NextResponse.json(
      { error: "Workspace data isn't ready yet. Ask an administrator to finish setup." },
      { status: 503 }
    );
  }
  const status = /forbidden/.test(m)
    ? 403
    : /not_signed_in/.test(m)
      ? 401
      : /not_found|unknown/i.test(m)
        ? 404
        : /ineligible|conflict/i.test(m)
          ? 409
          : 400;
  const clean = m.replace(/^[a-z_]+:\s*/, "");
  return NextResponse.json({ error: clean || "Request failed." }, { status });
}

/**
 * Build the role-scoped workspace snapshot. Row visibility is enforced by RLS;
 * financial fields are additionally filtered here per role (T02: permissions
 * apply to every server response). Drivers receive their 70% share,
 * dispatchers receive no values, and managers receive values only when the
 * access policy flag is on.
 */
export async function scopedState(sb: SupabaseClient, ctx: CallerCtx): Promise<DbShape> {
  const [driversRes, clientsRes, ratesRes, clientEventsRes, contractVersionsRes, contractDocumentsRes, invoicesRes, invoiceLinesRes, invoiceAdjustmentsRes, auditEventsRes, emailMessagesRes, clientLocationsRes, clientDepartmentsRes, ordersRes, eventsRes, msgsRes, postsRes, readsRes, plansRes, settingsRes, staffRes, orgUsersRes] =
    await Promise.all([
      sb.from("drivers").select("slot,name,car,lift,cap,cool,online,uniform,clear").order("slot"),
      sb.from("clients").select("id,slot,name,contact,first_name,last_name,gender,company_address,phone,contact_name,contact_phone,contact_email,account_number,company_identifier,tax_id,billing_contact_name,billing_contact_email,billing_contact_phone,active,status,registration_email,registration_note").order("slot"),
      sb.from("client_rates").select("client_id,service,base,rate,return_mode,premium,basis,units,tier,discount,pricing_model,included_miles,included_miles_scope,excess_rate,base_scope,distance_method,return_method,return_miles,quantity_mode,tiers,tier_reset,stops_enabled,included_stops,extra_stop_fee,stop_charge_basis,stop_charge_scope,waiting_enabled,included_wait_minutes,wait_increment_minutes,wait_increment_rate,partial_increment,waiting_scope,minimum_quantity,minimum_affects_tiers,minimum_charge,minimum_charge_scope,currency,item_types,locations"),
      sb.from("client_events").select("client_id,action,reason,actor,created_at").order("created_at"),
      sb.from("contract_versions").select("id,client_id,service,contract_number,version,status,currency,effective_date,expiration_date,terms,created_by_name,approved_by_name,approved_at,created_at").order("created_at"),
      sb.from("contract_documents").select("id,client_id,service,kind,file_name,storage_path,mime_type,size_bytes,version,status,effective_date,notes,uploaded_by_name,uploaded_at").order("uploaded_at"),
      sb.from("invoices").select("id,client_id,period_start,period_end,status,currency,subtotal,adjustments,total,order_count,notes,due_date,published_at,created_by_name,created_at,finalized_by_name,finalized_at").order("period_start", { ascending: false }),
      sb.from("invoice_lines").select("id,invoice_id,order_id,service_date,order_number,service,quantity,from_site,to_site,mileage,mileage_basis,mileage_rate,base_fee,mileage_charge,waiting_charge,adjustment,line_total").order("service_date"),
      sb.from("invoice_adjustments").select("id,invoice_id,order_id,amount,reason,created_by_name,created_at").order("created_at"),
      sb.from("audit_events").select("id,created_at,actor_email,actor_name,actor_role,action,entity_type,entity_id,client_id,result,reason,old_values,new_values,metadata,ip,user_agent").order("created_at", { ascending: false }).limit(500),
      sb.from("email_messages").select("id,created_at,purpose,recipient,subject,status,channel,provider_id,error,attempts,client_id,entity_type,entity_id,sent_at,delivered_at,last_attempt_at").order("created_at", { ascending: false }).limit(200),
      sb.from("client_locations").select("id,client_id,name,label,address,street,suite,city,state,zip,phone,contact,notes,active").order("name"),
      sb.from("client_departments").select("id,client_id,name,contact_name,contact_email,phone,notes,active").order("name"),
      sb.from("orders").select("*").order("id"),
      sb.from("order_events").select("order_id,actor,event,created_at").order("created_at"),
      sb.from("instructions").select("id,driver_slot,order_id,body,ack,created_at").order("id"),
      sb.from("team_posts").select("id,kind,audience_key,label,recipients,body,sender,created_at").order("created_at", { ascending: false }),
      sb.from("team_reads").select("post_id,reader"),
      sb.from("team_plans").select("id,audience,label,body,kind,sender"),
      sb.from("app_settings").select("financial,reminder_interval").eq("id", "global").maybeSingle(),
      sb.rpc("list_profiles"),
      sb.rpc("list_organization_users"),
    ]);

  for (const r of [driversRes, clientsRes, ratesRes, contractVersionsRes, contractDocumentsRes, invoicesRes, invoiceLinesRes, invoiceAdjustmentsRes, auditEventsRes, emailMessagesRes, clientLocationsRes, clientDepartmentsRes, ordersRes, eventsRes, msgsRes, postsRes, readsRes, plansRes, settingsRes]) {
    if (r.error) {
      if (isSetupError(r.error.message)) {
        throw new Error("setup:Workspace data isn't ready yet. Ask an administrator to finish setup.");
      }
      throw new Error(r.error.message);
    }
  }
  // The event log is additive; tolerate a database that predates the migration
  // instead of taking down the whole workspace snapshot.
  if (clientEventsRes.error && !isSetupError(clientEventsRes.error.message)) {
    throw new Error(clientEventsRes.error.message);
  }

  const financial = settingsRes.data?.financial ?? true;
  const interval = settingsRes.data?.reminder_interval ?? 5;
  // Admins always see full values; managers only when the access-policy flag
  // is on; drivers see their 70% share; dispatchers see no values at all;
  // clients see full values on their own orders (already RLS-scoped).

  const eventsByClient = new Map<string, { action: string; reason: string | null; actor: string | null; at: string }[]>();
  for (const e of clientEventsRes.data ?? []) {
    const id = String(e.client_id);
    if (!eventsByClient.has(id)) eventsByClient.set(id, []);
    eventsByClient.get(id)!.push({
      action: String(e.action),
      reason: (e.reason as string | null) ?? null,
      actor: (e.actor as string | null) ?? null,
      at: String(e.created_at),
    });
  }

  const clients = (clientsRes.data ?? []).map((c) => {
    const events = eventsByClient.get(String(c.id)) ?? [];
    const latest = events.length ? events[events.length - 1] : undefined;
    const rates: DbShape["clients"][number]["rates"] = {};
    for (const r of ratesRes.data ?? []) {
      if (r.client_id === c.id) {
        rates[r.service] = mapRateTermsRow(r);
      }
    }
    return {
      id: c.id as string,
      slot: Number(c.slot),
      name: c.name as string,
      contact: (c.contact as string | null) ?? undefined,
      firstName: (c.first_name as string | null) ?? undefined,
      lastName: (c.last_name as string | null) ?? undefined,
      gender: (c.gender as string | null) ?? undefined,
      companyAddress: (c.company_address as string | null) ?? undefined,
      phone: (c.phone as string | null) ?? undefined,
      contactName: (c.contact_name as string | null) ?? undefined,
      contactPhone: (c.contact_phone as string | null) ?? undefined,
      contactEmail: (c.contact_email as string | null) ?? undefined,
      accountNumber: (c.account_number as string | null) ?? undefined,
      companyIdentifier: (c.company_identifier as string | null) ?? undefined,
      // The tax ID has its own access rule: staff administration only.
      taxId:
        ctx.role === "Admin" || ctx.role === "Manager"
          ? (c.tax_id as string | null) ?? undefined
          : undefined,
      billingContactName: (c.billing_contact_name as string | null) ?? undefined,
      billingContactEmail: (c.billing_contact_email as string | null) ?? undefined,
      billingContactPhone: (c.billing_contact_phone as string | null) ?? undefined,
      active: !!c.active,
      status: (c.status as DbShape["clients"][number]["status"]) ?? (c.active ? "active" : "pending"),
      registrationEmail: (c.registration_email as string | null) ?? undefined,
      registrationNote: (c.registration_note as string | null) ?? undefined,
      statusReason: latest?.reason ?? undefined,
      statusBy: latest?.actor ?? undefined,
      statusAt: latest?.at ?? undefined,
      events: events.map((e) => ({
        action: e.action as ClientEventAction,
        reason: e.reason ?? undefined,
        actor: e.actor ?? undefined,
        at: e.at,
      })),
      rates,
    };
  });

  const clientIndexBySlot = new Map<number, number>();
  clients.forEach((client, index) => {
    if (client.slot !== undefined) clientIndexBySlot.set(client.slot, index);
  });

  const eventsByOrder = new Map<number, string[]>();
  for (const e of eventsRes.data ?? []) {
    const id = Number(e.order_id);
    if (!eventsByOrder.has(id)) eventsByOrder.set(id, []);
    eventsByOrder.get(id)!.push(e.event as string);
  }

  const orders = (ordersRes.data ?? []).map((o) => {
    let value = num(o.value);
    let breakdown = (o.breakdown as string | null) ?? undefined;
    let pricingSnapshot = (o.pricing_snapshot as DbShape["orders"][number]["pricingSnapshot"]) ?? undefined;
    let pricingHistory = (o.pricing_history as DbShape["orders"][number]["pricingHistory"]) ?? undefined;
    let waitingCharge = (o.waiting_charge as number | null) ?? undefined;
    if (ctx.role === "Dispatcher" || (ctx.role === "Manager" && !financial)) {
      value = 0;
      breakdown = undefined;
      pricingSnapshot = undefined;
      pricingHistory = undefined;
      waitingCharge = undefined;
    } else if (ctx.role === "Driver") {
      value = Math.round(value * 0.7 * 100) / 100;
      breakdown = undefined;
      pricingSnapshot = undefined;
      pricingHistory = undefined;
      waitingCharge = undefined;
    }
    return {
      id: Number(o.id),
      from: o.from_site as string,
      to: o.to_site as string,
      cargo: o.cargo as string,
      cool: !!o.cool,
      weight: num(o.weight),
      qty: num(o.qty, 1),
      driver: (o.driver_slot as number | null) ?? null,
      status: o.status as DbShape["orders"][number]["status"],
      due: num(o.due_mins),
      mins: num(o.route_mins),
      mi: num(o.route_mi),
      value,
      urgent: !!o.urgent,
      issue: (o.issue as string) || "",
      history: eventsByOrder.get(Number(o.id)) ?? [],
      instructions: (o.instructions as string) || "",
      contact: (o.contact as string | null) ?? undefined,
      phone: (o.phone as string | null) ?? undefined,
      description: (o.description as string | null) ?? undefined,
      photo: (o.photo_url as string | null) ?? undefined,
      breakdown,
      account: o.account_slot == null
        ? undefined
        : clientIndexBySlot.get(Number(o.account_slot)) ?? Number(o.account_slot),
      request: (o.request_group as number | null) ?? undefined,
      failed: !!o.failed,
      fromAddress: (o.from_address as string | null) ?? undefined,
      toAddress: (o.to_address as string | null) ?? undefined,
      fromAddressLabel: (o.from_address_label as string | null) ?? undefined,
      toAddressLabel: (o.to_address_label as string | null) ?? undefined,
      fromLocationId: (o.from_location_id as string | null) ?? undefined,
      toLocationId: (o.to_location_id as string | null) ?? undefined,
      fromCustomAddress: !!o.from_custom_address,
      toCustomAddress: !!o.to_custom_address,
      deliveredAt: (o.delivered_at as string | null) ?? undefined,
      invoiceId: (o.invoice_id as string | null) ?? undefined,
      createdAt: (o.created_at as string | null) ?? undefined,
      contractVersionId: (o.contract_version_id as string | null) ?? undefined,
      pricingVersion: o.pricing_version == null ? undefined : Number(o.pricing_version),
      pricingRevision: o.pricing_revision == null ? undefined : Number(o.pricing_revision),
      pricingSnapshot,
      pricingHistory,
      waitArrival: (o.wait_arrival as string | null) ?? undefined,
      waitStart: (o.wait_start as string | null) ?? undefined,
      waitEnd: (o.wait_end as string | null) ?? undefined,
      waitMinutes: o.wait_minutes == null ? undefined : Number(o.wait_minutes),
      waitReason: (o.wait_reason as string | null) ?? undefined,
      waitingCharge,
      waitRecordedBy: (o.wait_recorded_by_name as string | null) ?? undefined,
      waitRecordedAt: (o.wait_recorded_at as string | null) ?? undefined,
      waitingHistory: (o.waiting_history as DbShape["orders"][number]["waitingHistory"]) ?? undefined,
    };
  });

  const msgs = (msgsRes.data ?? []).map((m) => ({
    key: Number(m.id),
    driver: (m.driver_slot as number | null) ?? null,
    id: Number(m.order_id),
    text: m.body as string,
    ack: !!m.ack,
    last: Date.parse(m.created_at as string) || Date.now(),
  }));

  const readsByPost = new Map<string, string[]>();
  for (const r of readsRes.data ?? []) {
    const k = String(r.post_id);
    if (!readsByPost.has(k)) readsByPost.set(k, []);
    readsByPost.get(k)!.push(r.reader as string);
  }
  const posts = (postsRes.data ?? []).map((p) => ({
    key: String(p.id),
    body: p.body as string,
    kind: p.kind as string,
    group: (p.label as string) || "",
    sender: p.sender as string,
    to: (p.recipients as string[]) ?? [],
    read: readsByPost.get(String(p.id)) ?? [],
    day: String(p.created_at).slice(0, 10),
  }));
  const plans = (plansRes.data ?? []).map((p) => ({
    id: String(p.id),
    to: p.audience as string,
    label: p.label as string,
    body: p.body as string,
    kind: p.kind as string,
    sender: p.sender as string,
  }));

  // The RPCs return jsonb with snake_case keys; map them to the client shape.
  const staff = mapStaffRows(staffRes.data);
  const orgUsers = mapOrgUserRows(orgUsersRes.data);

  const buildInvoices = () => {
    const linesByInvoice = new Map<string, ReturnType<typeof mapInvoiceLineRow>[]>();
    for (const row of invoiceLinesRes.data ?? []) {
      const id = String(row.invoice_id);
      if (!linesByInvoice.has(id)) linesByInvoice.set(id, []);
      linesByInvoice.get(id)!.push(mapInvoiceLineRow(row as unknown as InvoiceLineRow));
    }
    const adjustmentsByInvoice = new Map<string, ReturnType<typeof mapInvoiceAdjustmentRow>[]>();
    for (const row of invoiceAdjustmentsRes.data ?? []) {
      const id = String(row.invoice_id);
      if (!adjustmentsByInvoice.has(id)) adjustmentsByInvoice.set(id, []);
      adjustmentsByInvoice.get(id)!.push(mapInvoiceAdjustmentRow(row as unknown as InvoiceAdjustmentRow));
    }
    return (invoicesRes.data ?? []).map((row) => {
      const invoice = mapInvoiceRow(row as unknown as InvoiceRow);
      invoice.lines = linesByInvoice.get(invoice.id) ?? [];
      invoice.adjustmentEntries = adjustmentsByInvoice.get(invoice.id) ?? [];
      return invoice;
    });
  };

  return {
    staff,
    orgUsers,
    drivers: (driversRes.data ?? []).map((d) => ({
      name: d.name as string,
      car: d.car as string,
      lift: num(d.lift),
      cap: num(d.cap),
      cool: !!d.cool,
      online: !!d.online,
      uniform: !!d.uniform,
      clear: !!d.clear,
    })),
    orders,
    msgs,
    notes: {},
    interval: num(interval, 5),
    financial,
    clients,
    contractVersions: (contractVersionsRes.data ?? []).map((row) =>
      mapContractVersionRow(row as unknown as ContractVersionRow)
    ),
    contractDocuments: (contractDocumentsRes.data ?? []).map((row) =>
      mapContractDocumentRow(row as unknown as ContractDocumentRow)
    ),
    invoices: buildInvoices(),
    auditEvents: (auditEventsRes.data ?? []).map((row) =>
      mapAuditEventRow(row as unknown as AuditEventRow)
    ),
    emailMessages: (emailMessagesRes.data ?? []).map((row) =>
      mapEmailMessageRow(row as unknown as EmailMessageRow)
    ),
    clientLocations: (clientLocationsRes.data ?? []).map((row) =>
      mapClientLocationRow(row as unknown as ClientLocationRow)
    ),
    clientDepartments: (clientDepartmentsRes.data ?? []).map((row) =>
      mapClientDepartmentRow(row as unknown as ClientDepartmentRow)
    ),
    team: { posts, plans, groups: [], saved: {}, muted: [], filter: "All" },
  };
}

/** Request context captured alongside audit events. */
export function requestMeta(req: Request): { ip: string | null; userAgent: string | null } {
  const forwarded = req.headers.get("x-forwarded-for") ?? "";
  const ip = forwarded.split(",")[0].trim() || req.headers.get("x-real-ip") || null;
  return { ip, userAgent: req.headers.get("user-agent") };
}

/**
 * Write a central audit event. Best-effort: auditing never fails the business
 * action, and the actor is always derived from the caller's session by the RPC.
 */
export async function audit(
  sb: SupabaseClient,
  _ctx: CallerCtx,
  req: Request,
  event: {
    action: string;
    entityType?: string;
    entityId?: string | number | null;
    clientId?: string | null;
    result?: string;
    reason?: string;
    oldValues?: unknown;
    newValues?: unknown;
    metadata?: unknown;
  }
): Promise<void> {
  try {
    const { ip, userAgent } = requestMeta(req);
    await sb.rpc("record_audit_event", {
      p_action: event.action,
      p_entity_type: event.entityType ?? "",
      p_entity_id: event.entityId == null ? null : String(event.entityId),
      p_client_id: event.clientId ?? null,
      p_result: event.result ?? "success",
      p_reason: event.reason ?? "",
      p_old: event.oldValues ?? null,
      p_new: event.newValues ?? null,
      p_metadata: event.metadata ?? null,
      p_ip: ip,
      p_user_agent: userAgent,
    });
  } catch {
    // Auditing is best-effort.
  }
}
