import type { SupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { supabaseServer } from "./supabase-server";
import { mapOrgUserRows, mapStaffRows } from "./account-mapping";
import type { AccountStatus, AccountType, DbShape, Role } from "./types";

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
  if (profile.account_type === "client" && profile.organization_id) {
    const { data: org } = await sb
      .from("clients")
      .select("status")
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
      clientIdx: Math.max(0, profile.client_idx ?? 0),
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
  const [driversRes, clientsRes, ratesRes, ordersRes, eventsRes, msgsRes, postsRes, readsRes, plansRes, settingsRes, staffRes, orgUsersRes] =
    await Promise.all([
      sb.from("drivers").select("slot,name,car,lift,cap,cool,online,uniform,clear").order("slot"),
      sb.from("clients").select("id,slot,name,contact,first_name,last_name,gender,company_address,phone,contact_name,contact_phone,contact_email,active,status,registration_email,registration_note").order("slot"),
      sb.from("client_rates").select("client_id,service,base,rate,return_mode,premium,basis,units,tier,discount"),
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

  for (const r of [driversRes, clientsRes, ratesRes, ordersRes, eventsRes, msgsRes, postsRes, readsRes, plansRes, settingsRes]) {
    if (r.error) {
      if (isSetupError(r.error.message)) {
        throw new Error("setup:Workspace data isn't ready yet. Ask an administrator to finish setup.");
      }
      throw new Error(r.error.message);
    }
  }

  const financial = settingsRes.data?.financial ?? true;
  const interval = settingsRes.data?.reminder_interval ?? 5;
  // Admins always see full values; managers only when the access-policy flag
  // is on; drivers see their 70% share; dispatchers see no values at all;
  // clients see full values on their own orders (already RLS-scoped).

  const clients = (clientsRes.data ?? []).map((c) => {
    const rates: Record<string, {
      base: number; rate: number; returnMode: "One way" | "Mileage premium" | "Round trip";
      premium: number; basis: "Previous stop" | "Original pickup";
      units: "Per item" | "Per trip"; tier: number; discount: number;
    }> = {};
    for (const r of ratesRes.data ?? []) {
      if (r.client_id === c.id) {
        rates[r.service] = {
          base: num(r.base), rate: num(r.rate),
          returnMode: r.return_mode, premium: num(r.premium),
          basis: r.basis, units: r.units,
          tier: Math.trunc(num(r.tier)), discount: num(r.discount),
        };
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
      active: !!c.active,
      status: (c.status as DbShape["clients"][number]["status"]) ?? (c.active ? "active" : "pending"),
      registrationEmail: (c.registration_email as string | null) ?? undefined,
      registrationNote: (c.registration_note as string | null) ?? undefined,
      rates,
    };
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
    if (ctx.role === "Dispatcher" || (ctx.role === "Manager" && !financial)) {
      value = 0;
      breakdown = undefined;
    } else if (ctx.role === "Driver") {
      value = Math.round(value * 0.7 * 100) / 100;
      breakdown = undefined;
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
      account: (o.account_slot as number | null) ?? undefined,
      request: (o.request_group as number | null) ?? undefined,
      failed: !!o.failed,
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
    team: { posts, plans, groups: [], saved: {}, muted: [], filter: "All" },
  };
}
