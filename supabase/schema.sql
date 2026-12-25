-- NB Courier — Supabase schema (Auth + RLS + server-enforced operations)
-- Run this in the Supabase SQL editor (or `supabase db push`).
-- Safe to re-run: every statement is idempotent. Databases created by the
-- earliest version of this file are migrated in place (text role column,
-- unused v1 production tables).
--
-- Data model notes (mirrors the app's local model so both behave identically):
-- - Drivers and clients are addressed by stable integer SLOTs, matching the
--   app's driver_idx / client_idx in public.profiles. Slots never get reused.
-- - All business writes go through the SECURITY DEFINER functions below, which
--   resolve the caller from auth.uid(), enforce the role from profiles, and
--   re-check every business rule inside one transaction. Authenticated users
--   have NO direct insert/update/delete on business tables — the API routes
--   call these functions, so eligibility, pricing and state machines cannot
--   be bypassed from the browser. Reads are scoped by RLS; financial values
--   are additionally filtered per role by the API layer.
-- - public.app_state (the old shared snapshot) is left untouched for backward
--   compatibility but is no longer used by the app once these tables exist.

-- 0a) Role enum — the dashboard Table Editor renders enum columns as a
-- dropdown, and invalid roles are rejected by the database itself.
do $$ begin
  create type user_role as enum ('Dispatcher','Manager','Admin','Driver','Client');
exception when duplicate_object then null;
end $$;

-- 0b) Profiles — one row per auth user, role is assigned by an admin.
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  role user_role not null,
  display_name text,
  driver_idx integer,
  client_idx integer,
  created_at timestamptz not null default now()
);

-- Migrate databases created before the enum existed. Fails loudly if an
-- existing row holds a value outside the enum (e.g. lowercase 'dispatcher')
-- so bad data is fixed instead of silently kept.
do $$ begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'profiles'
      and column_name = 'role'
      and data_type = 'text'
  ) then
    alter table public.profiles drop constraint if exists profiles_role_check;
    alter table public.profiles alter column role type user_role using role::user_role;
  end if;
end $$;

alter table public.profiles enable row level security;

-- A user can read their own profile; admins/managers read all via service role.
drop policy if exists "profiles self read" on public.profiles;
create policy "profiles self read"
  on public.profiles for select to authenticated using (auth.uid() = id);

-- Roles are fixed by an administrator: do not let users update their own
-- profiles (a self-update policy would allow role escalation). Manage profiles
-- with the service role / Supabase dashboard. This also removes the policy
-- shipped in the very first version of this file.
drop policy if exists "profiles self update limited" on public.profiles;

-- Seed example (replace UUIDs with real auth.users ids from Auth > Users).
-- Five rows: one per fixed role. driver_idx / client_idx pin a Driver or
-- Client account to its slot in the data (null for everyone else).
-- insert into public.profiles (id, email, role, display_name, driver_idx, client_idx) values
--   ('<dispatcher-uuid>', 'dispatcher@nbmed.test', 'Dispatcher', 'Taylor · Dispatcher', null, null),
--   ('<manager-uuid>',    'manager@nbmed.test',    'Manager',    'Morgan · Manager',       null, null),
--   ('<admin-uuid>',       'admin@nbmed.test',      'Admin',      'Jamie · Admin',          null, null),
--   ('<driver-uuid>',      'jordan@nbmed.test',     'Driver',     'Jordan Lee',             0,    null),
--   ('<client-uuid>',      'client@nbmed.test',     'Client',     'North Valley Health',    null, 0);

-- 0c) Caller helpers — read the signed-in user's fixed role/slots from
-- profiles. Used by every policy and function below.
create or replace function public.my_role()
returns text language sql stable security definer set search_path = public as
$$ select role::text from public.profiles where id = auth.uid() $$;

create or replace function public.my_driver_slot()
returns integer language sql stable security definer set search_path = public as
$$ select driver_idx from public.profiles where id = auth.uid() $$;

create or replace function public.my_client_slot()
returns integer language sql stable security definer set search_path = public as
$$ select client_idx from public.profiles where id = auth.uid() $$;

create or replace function public.is_ops()
returns boolean language sql stable security definer set search_path = public as
$$ select public.my_role() in ('Dispatcher', 'Manager', 'Admin') $$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as
$$ select public.my_role() = 'Admin' $$;

-- Team inbox key for the caller: drivers are addressed d<slot>, everyone
-- else by lowercase role (mirrors the app's addressing).
create or replace function public.my_key()
returns text language sql stable security definer set search_path = public as $$
  select case
    when public.my_role() = 'Driver' then 'd' || public.my_driver_slot()::text
    else lower(public.my_role())
  end
  where public.my_role() is not null
$$;

-- 1) Reshape the unused v1 production tables exactly once. Those tables were
-- never written by the app, so dropping them loses no business data. After
-- the slot columns exist this block is a no-op forever.
do $$ begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'orders'
      and column_name = 'account_id'
  ) then
    drop table if exists
      public.team_reads, public.team_posts, public.team_plans,
      public.instructions, public.order_events, public.orders,
      public.client_rates, public.clients, public.drivers cascade;
  end if;
end $$;

create table if not exists public.drivers (
  id uuid primary key default gen_random_uuid(),
  slot integer not null unique,
  name text not null,
  car text not null default '',
  lift numeric not null default 0,
  cap numeric not null default 0,
  cool boolean not null default false,
  online boolean not null default true,
  uniform boolean not null default true,
  clear boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  slot integer not null unique,
  name text unique not null,
  contact text,
  active boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.client_rates (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  service text not null,
  base numeric not null default 0,
  rate numeric not null default 0,
  return_mode text not null default 'One way',
  premium numeric not null default 0,
  basis text not null default 'Previous stop',
  units text not null default 'Per item',
  tier integer not null default 20,
  discount numeric not null default 0,
  unique(client_id, service)
);

create table if not exists public.orders (
  id bigint generated always as identity primary key,
  request_group bigint,
  account_slot integer,
  from_site text not null,
  to_site text not null,
  cargo text not null,
  description text,
  contact text,
  phone text,
  instructions text,
  qty integer not null default 1,
  weight numeric not null default 0,
  cool boolean not null default false,
  due_mins integer,
  route_mins integer default 0,
  route_mi numeric default 0,
  value numeric default 0,
  breakdown text,
  driver_slot integer,
  status text not null default 'Unassigned',
  urgent boolean not null default false,
  issue text default '',
  failed boolean not null default false,
  photo_url text,
  created_at timestamptz not null default now()
);

create table if not exists public.order_events (
  id uuid primary key default gen_random_uuid(),
  order_id bigint not null references public.orders(id) on delete cascade,
  actor text not null,
  event text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.instructions (
  id bigint generated always as identity primary key,
  driver_slot integer,
  order_id bigint references public.orders(id) on delete cascade,
  body text not null,
  ack boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.team_posts (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'Encouragement',
  audience_key text not null default 'all',
  label text not null default '',
  recipients text[] not null default '{}',
  body text not null,
  sender text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.team_reads (
  post_id uuid not null references public.team_posts(id) on delete cascade,
  reader text not null,
  read_at timestamptz not null default now(),
  primary key (post_id, reader)
);

create table if not exists public.team_plans (
  id uuid primary key default gen_random_uuid(),
  audience text not null default 'all',
  label text not null default '',
  body text not null,
  kind text not null default 'Encouragement',
  sender text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.app_settings (
  id text primary key,
  financial boolean not null default true,
  reminder_interval integer not null default 5,
  created_at timestamptz not null default now()
);

alter table public.drivers enable row level security;
alter table public.clients enable row level security;
alter table public.client_rates enable row level security;
alter table public.orders enable row level security;
alter table public.order_events enable row level security;
alter table public.instructions enable row level security;
alter table public.team_posts enable row level security;
alter table public.team_reads enable row level security;
alter table public.team_plans enable row level security;
alter table public.app_settings enable row level security;

-- 2) Read policies. Authenticated users see exactly their scope; anon sees
-- nothing. There are deliberately NO direct insert/update/delete policies on
-- business tables: every write goes through the functions in section 3, which
-- enforce role and business rules inside one transaction.

drop policy if exists "drivers scoped read" on public.drivers;
create policy "drivers scoped read" on public.drivers for select to authenticated
  using (public.is_ops() or slot = public.my_driver_slot());
drop policy if exists "drivers scoped update" on public.drivers;
create policy "drivers scoped update" on public.drivers for update to authenticated
  using (public.is_ops() or slot = public.my_driver_slot())
  with check (public.is_ops() or slot = public.my_driver_slot());

drop policy if exists "clients scoped read" on public.clients;
create policy "clients scoped read" on public.clients for select to authenticated
  using (public.is_ops() or slot = public.my_client_slot());
drop policy if exists "clients manager write" on public.clients;
create policy "clients manager write" on public.clients for update to authenticated
  using (public.my_role() in ('Manager', 'Admin'))
  with check (public.my_role() in ('Manager', 'Admin'));

drop policy if exists "rates scoped read" on public.client_rates;
create policy "rates scoped read" on public.client_rates for select to authenticated
  using (
    public.is_ops()
    or client_id in (select id from public.clients where slot = public.my_client_slot())
  );
drop policy if exists "rates manager write" on public.client_rates;
create policy "rates manager write" on public.client_rates for all to authenticated
  using (public.my_role() in ('Manager', 'Admin'))
  with check (public.my_role() in ('Manager', 'Admin'));

drop policy if exists "orders scoped read" on public.orders;
create policy "orders scoped read" on public.orders for select to authenticated
  using (
    public.is_ops()
    or driver_slot = public.my_driver_slot()
    or account_slot = public.my_client_slot()
  );

drop policy if exists "events scoped read" on public.order_events;
create policy "events scoped read" on public.order_events for select to authenticated
  using (
    exists (
      select 1 from public.orders o
      where o.id = public.order_events.order_id
        and (
          public.is_ops()
          or o.driver_slot = public.my_driver_slot()
          or o.account_slot = public.my_client_slot()
        )
    )
  );

drop policy if exists "instructions scoped read" on public.instructions;
create policy "instructions scoped read" on public.instructions for select to authenticated
  using (public.is_ops() or driver_slot = public.my_driver_slot());

drop policy if exists "posts scoped read" on public.team_posts;
create policy "posts scoped read" on public.team_posts for select to authenticated
  using (
    public.is_ops()
    or 'all' = any (recipients)
    or public.my_key() = any (recipients)
  );

drop policy if exists "reads own" on public.team_reads;
create policy "reads own" on public.team_reads for select to authenticated
  using (reader = public.my_key() or public.is_ops());

drop policy if exists "plans ops read" on public.team_plans;
create policy "plans ops read" on public.team_plans for select to authenticated
  using (public.is_ops());

drop policy if exists "settings readable" on public.app_settings;
create policy "settings readable" on public.app_settings for select to authenticated
  using (true);
drop policy if exists "settings admin write" on public.app_settings;
create policy "settings admin write" on public.app_settings for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- 3) Server-enforced operations. Every function resolves the caller from
-- auth.uid(), enforces the fixed role, re-checks business rules and writes
-- the change plus an audit event atomically. The app's API routes call these;
-- browsers can never write business tables directly.

-- Eligibility mirror of the app's assignment check: '' means the driver can
-- take the order, otherwise a short operational reason.
create or replace function public.driver_block_reason(p_order_id bigint, p_driver_slot integer)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  v_ord public.orders%rowtype;
  v_drv public.drivers%rowtype;
  v_open_qty integer;
  v_t integer := 630; -- demo operations clock 10:30
  v_stop record;
begin
  select * into v_ord from public.orders where id = p_order_id;
  if not found then return 'Unknown order'; end if;
  select * into v_drv from public.drivers where slot = p_driver_slot;
  if not found then return 'Unknown driver'; end if;
  if not v_drv.online then return 'Offline'; end if;
  if not (v_drv.uniform and v_drv.clear) then return 'Readiness or clearance missing'; end if;
  if v_ord.cool and not v_drv.cool then return 'Coolant missing'; end if;
  if v_ord.weight > v_drv.lift then return 'Individual lift exceeded'; end if;
  select coalesce(sum(qty), 0) into v_open_qty from public.orders
    where driver_slot = p_driver_slot and status <> 'Delivered' and id <> p_order_id;
  if v_ord.qty + v_open_qty > v_drv.cap then return 'Vehicle capacity exceeded'; end if;
  for v_stop in
    select q.leg_mins, q.due, q.status from (
      select route_mins as leg_mins, due_mins as due, status from public.orders
        where driver_slot = p_driver_slot and status <> 'Delivered' and id <> p_order_id
      union all
      select v_ord.route_mins, v_ord.due_mins, v_ord.status
    ) as q
    order by (q.status = 'In transit') desc, q.due asc
  loop
    v_t := v_t + v_stop.leg_mins;
    if v_t > v_stop.due then return 'Deadline conflict'; end if;
  end loop;
  return '';
end;
$$;

-- Ops-only assignment with atomic eligibility recheck + audit event.
create or replace function public.assign_order(p_order_id bigint, p_driver_slot integer)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_role text := public.my_role();
  v_reason text;
  v_name text;
begin
  if v_role is null then raise exception 'not_signed_in'; end if;
  if v_role not in ('Dispatcher', 'Manager', 'Admin') then raise exception 'forbidden'; end if;
  perform 1 from public.orders where id = p_order_id for update;
  if not found then raise exception 'order_not_found'; end if;
  if exists (select 1 from public.orders where id = p_order_id and status not in ('Unassigned', 'Assigned')) then
    raise exception 'bad_status';
  end if;
  v_reason := public.driver_block_reason(p_order_id, p_driver_slot);
  if v_reason <> '' then raise exception 'ineligible:%', v_reason; end if;
  select name into v_name from public.drivers where slot = p_driver_slot;
  update public.orders set driver_slot = p_driver_slot, status = 'Assigned' where id = p_order_id;
  insert into public.order_events (order_id, actor, event)
    values (p_order_id, v_role, 'Assigned to ' || v_name);
  return jsonb_build_object('ok', true);
end;
$$;

-- Facility distances mirror the app's pricing matrix (sites: Main depot,
-- North clinic, Valley hospital, Central lab).
create or replace function public.site_index(p_site text)
returns integer language plpgsql immutable as $$
begin
  case p_site
    when 'Main depot' then return 0;
    when 'North clinic' then return 1;
    when 'Valley hospital' then return 2;
    when 'Central lab' then return 3;
    else raise exception 'bad_request:Unknown facility';
  end case;
end;
$$;

create or replace function public.site_miles(p_from text, p_to text)
returns integer language plpgsql immutable set search_path = public as $$
declare
  matrix integer[][] := '{{0,12,20,25},{12,0,11,17},{20,11,0,8},{25,17,0,8}}';
begin
  return matrix[public.site_index(p_from) + 1][public.site_index(p_to) + 1];
end;
$$;

create or replace function public.money_fmt(p_amount numeric)
returns text language plpgsql immutable as $$
begin
  return '$' || to_char(p_amount, 'FM999999990.00');
end;
$$;

create or replace function public.num_fmt(p_amount numeric)
returns text language plpgsql immutable as $$
declare v text := p_amount::text;
begin
  if position('.' in v) > 0 then
    v := rtrim(rtrim(v, '0'), '.');
  end if;
  return v;
end;
$$;

-- Client request (multi-stop) or ops request, priced server-side from the
-- client's contracted terms. Returns the created order ids.
-- Drop the earlier signature so re-running the schema does not leave a stale
-- overload that skips pricing snapshots.
drop function if exists public.create_request(integer, text, text, jsonb, text, text, text, text, numeric, integer, boolean);
create or replace function public.create_request(
  p_account_slot integer, p_service text, p_origin text, p_stops jsonb,
  p_contents text, p_contact text, p_phone text, p_instructions text,
  p_weight numeric, p_due integer, p_cool boolean,
  p_pricing jsonb default null,
  p_snapshot jsonb default null,
  p_contract_version_id uuid default null,
  p_pricing_version integer default null
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_role text := public.my_role();
  v_client_id uuid;
  v_terms record;
  v_prev text := p_origin;
  v_stop jsonb;
  v_dest text;
  v_qty integer;
  v_idx integer := 0;
  v_leg integer;
  v_bill numeric;
  v_units numeric;
  v_factor numeric;
  v_value numeric;
  v_base numeric;
  v_line jsonb;
  v_breakdown text;
  v_priced boolean;
  v_ids bigint[] := '{}';
  v_first bigint;
  v_n integer;
begin
  if v_role is null then raise exception 'not_signed_in'; end if;
  select id into v_client_id from public.clients where slot = p_account_slot and active;
  if not found then raise exception 'bad_request:Unknown or inactive client'; end if;
  if v_role = 'Client' and p_account_slot <> public.my_client_slot() then
    raise exception 'forbidden';
  end if;
  if not public.has_permission('request-delivery') then
    raise exception 'forbidden';
  end if;
  select * into v_terms from public.client_rates where client_id = v_client_id and service = p_service;
  if not found then raise exception 'bad_request:Service is not contracted'; end if;
  v_n := jsonb_array_length(p_stops);
  if v_n is null or v_n < 1 then raise exception 'bad_request:At least one stop is required'; end if;
  v_priced := false;
  if p_pricing is not null and jsonb_typeof(p_pricing) = 'array' then
    v_priced := jsonb_array_length(p_pricing) = v_n;
  end if;
  for v_idx in 0 .. v_n - 1 loop
    v_stop := p_stops -> v_idx;
    v_dest := v_stop ->> 'dest';
    v_qty := coalesce((v_stop ->> 'qty')::integer, 1);
    if v_qty < 1 then raise exception 'bad_request:Stop quantity must be at least 1'; end if;
    v_leg := public.site_miles(v_prev, v_dest);
    if v_leg = 0 then raise exception 'bad_request:Consecutive stops must differ'; end if;
    if v_priced then
      -- Prices are calculated by the shared Contract Rules engine in the API
      -- layer (same code path as the preview) and recorded here verbatim.
      v_line := p_pricing -> v_idx;
      v_bill := coalesce((v_line ->> 'miles')::numeric, v_leg);
      v_value := coalesce((v_line ->> 'value')::numeric, 0);
      v_breakdown := coalesce(v_line ->> 'breakdown', '');
    else
      if v_terms.basis = 'Previous stop' then v_bill := v_leg;
      else v_bill := public.site_miles(p_origin, v_dest); end if;
      if v_terms.units = 'Per trip' then v_units := 1;
      else v_units := least(v_qty, v_terms.tier) + greatest(v_qty - v_terms.tier, 0) * (1 - v_terms.discount / 100); end if;
      if v_terms.return_mode = 'Round trip' then v_factor := 2;
      elsif v_terms.return_mode = 'Mileage premium' then v_factor := 1 + v_terms.premium / 100;
      else v_factor := 1; end if;
      if v_idx = 0 then v_base := v_terms.base; else v_base := 0; end if;
      v_value := round((v_base + v_bill * v_terms.rate * v_factor * v_units) * 100) / 100;
      v_breakdown := 'Base ' || public.money_fmt(v_base) || ' + ' || v_bill || ' mi × $' || public.num_fmt(v_terms.rate)
        || '/mi × ' || public.num_fmt(v_factor) || ' return factor × ' || public.num_fmt(v_units)
        || ' billable units = ' || public.money_fmt(v_value);
    end if;
    insert into public.orders (
      account_slot, organization_id, from_site, to_site, cargo, description, contact, phone,
      instructions, qty, weight, cool, due_mins, route_mins, route_mi,
      value, breakdown, driver_slot, status, urgent, issue, failed,
      contract_version_id, pricing_version, pricing_snapshot
    ) values (
      p_account_slot, v_client_id, v_prev, v_dest, p_service, nullif(p_contents, ''), nullif(p_contact, ''),
      nullif(p_phone, ''), nullif(p_instructions, ''), v_qty, p_weight, p_cool,
      p_due, greatest(5, v_leg * 2), v_leg, v_value, v_breakdown,
      null, 'Unassigned', false, '', false,
      p_contract_version_id, p_pricing_version, p_snapshot
    ) returning id into v_first;
    v_ids := v_ids || v_first;
    insert into public.order_events (order_id, actor, event)
      values (v_first, v_role, 'Request ' || v_first || ' · Stop ' || (v_idx + 1) || ' of ' || v_n || ' · Contract price recorded');
    v_prev := v_dest;
  end loop;
  update public.orders set request_group = v_ids[1] where id = any (v_ids);
  return jsonb_build_object('ok', true, 'ids', to_jsonb(v_ids));
end;
$$;

-- Single-stop quick order (ops only, no contract pricing).
create or replace function public.create_quick_order(
  p_from text, p_to text, p_cargo text, p_qty integer, p_weight numeric,
  p_due integer, p_mins integer, p_cool boolean
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_role text := public.my_role();
  v_id bigint;
begin
  if v_role is null then raise exception 'not_signed_in'; end if;
  if v_role not in ('Dispatcher', 'Manager', 'Admin') then raise exception 'forbidden'; end if;
  if p_from = '' or p_to = '' or p_cargo = '' then raise exception 'bad_request:Missing order details'; end if;
  if p_qty < 1 or p_weight < 0 or p_mins < 1 then raise exception 'bad_request:Invalid quantities'; end if;
  insert into public.orders (
    from_site, to_site, cargo, qty, weight, cool, due_mins, route_mins,
    route_mi, value, driver_slot, status, instructions, urgent, issue, failed
  ) values (
    p_from, p_to, p_cargo, p_qty, p_weight, p_cool, p_due, p_mins,
    0, 0, null, 'Unassigned', '', false, '', false
  ) returning id into v_id;
  insert into public.order_events (order_id, actor, event)
    values (v_id, v_role, 'Order received · Portal');
  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

-- Role-aware order state machine. One function, every driver/ops transition.
create or replace function public.transition_order(
  p_order_id bigint, p_action text, p_note text default '', p_loc text default ''
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_role text := public.my_role();
  v_ord public.orders%rowtype;
  v_is_driver boolean := v_role = 'Driver';
  v_is_ops boolean := v_role in ('Dispatcher', 'Manager', 'Admin');
  v_mine boolean;
begin
  if v_role is null then raise exception 'not_signed_in'; end if;
  select * into v_ord from public.orders where id = p_order_id for update;
  if not found then raise exception 'order_not_found'; end if;
  v_mine := v_ord.driver_slot = public.my_driver_slot();

  if p_action = 'pickup' then
    if not (v_is_driver and v_mine and v_ord.status = 'Assigned') then raise exception 'forbidden'; end if;
    if p_note = '' then raise exception 'bad_request:Pickup note is required'; end if;
    update public.orders set status = 'In transit' where id = p_order_id;
    insert into public.order_events (order_id, actor, event)
      values (p_order_id, v_role, 'Pickup confirmed · ' || p_note);

  elsif p_action = 'deliver' then
    if not (v_is_driver and v_mine and v_ord.status = 'In transit') then raise exception 'forbidden'; end if;
    if p_loc <> 'At approved stop' then raise exception 'bad_request:Proof location is not approved'; end if;
    update public.orders set status = 'Delivered', failed = false where id = p_order_id;
    insert into public.order_events (order_id, actor, event)
      values (p_order_id, v_role, 'Simulated at-stop proof captured and verified');

  elsif p_action = 'offline_proof' then
    if not (v_is_driver and v_mine and v_ord.status = 'In transit') then raise exception 'forbidden'; end if;
    update public.orders set status = 'Pending review', failed = false where id = p_order_id;
    insert into public.order_events (order_id, actor, event)
      values (p_order_id, v_role, 'Offline proof queued · simulated sync required');

  elsif p_action = 'wrong_address' then
    if not (v_is_driver and v_mine and v_ord.status = 'In transit') then raise exception 'forbidden'; end if;
    update public.orders set failed = false, issue = p_loc where id = p_order_id;
    insert into public.order_events (order_id, actor, event)
      values (p_order_id, v_role, 'Location mismatch · ordinary proof blocked');

  elsif p_action = 'camera_failed' then
    if not (v_is_driver and v_mine and v_ord.status = 'In transit') then raise exception 'forbidden'; end if;
    update public.orders set failed = true, issue = p_loc where id = p_order_id;
    insert into public.order_events (order_id, actor, event)
      values (p_order_id, v_role, 'Camera failed · fallback offered');

  elsif p_action = 'assist' then
    if not (v_is_driver and v_mine and v_ord.status <> 'Delivered') then raise exception 'forbidden'; end if;
    update public.orders set issue = 'Driver requests dispatch assistance' where id = p_order_id;
    insert into public.order_events (order_id, actor, event)
      values (p_order_id, v_role, 'Assistance requested');

  elsif p_action = 'resolve' then
    if not v_is_ops then raise exception 'forbidden'; end if;
    update public.orders set issue = '' where id = p_order_id;
    insert into public.order_events (order_id, actor, event)
      values (p_order_id, v_role, 'Case resolved');

  elsif p_action = 'approve' then
    if not (v_is_ops and v_ord.status = 'Pending review') then raise exception 'forbidden'; end if;
    update public.orders set status = 'Delivered', failed = false where id = p_order_id;
    insert into public.order_events (order_id, actor, event)
      values (p_order_id, v_role, 'Evidence approved');

  elsif p_action = 'reject' then
    if not (v_is_ops and v_ord.status = 'Pending review') then raise exception 'forbidden'; end if;
    update public.orders set status = 'In transit', failed = false where id = p_order_id;
    insert into public.order_events (order_id, actor, event)
      values (p_order_id, v_role, 'Evidence rejected');

  else
    raise exception 'bad_request:Unknown action';
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- Ops → driver instruction (message). Drivers can never send these.
create or replace function public.send_instruction(p_order_id bigint, p_text text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_role text := public.my_role();
  v_driver integer;
  v_status text;
  v_id bigint;
begin
  if v_role is null then raise exception 'not_signed_in'; end if;
  if v_role not in ('Dispatcher', 'Manager', 'Admin') then raise exception 'forbidden'; end if;
  if p_text = '' or length(p_text) > 1200 then raise exception 'bad_request:Instruction text is required'; end if;
  select driver_slot, status into v_driver, v_status from public.orders where id = p_order_id;
  if not found then raise exception 'order_not_found'; end if;
  if v_driver is null or v_status = 'Delivered' then raise exception 'bad_request:Order has no active driver'; end if;
  insert into public.instructions (driver_slot, order_id, body)
    values (v_driver, p_order_id, p_text) returning id into v_id;
  insert into public.order_events (order_id, actor, event)
    values (p_order_id, v_role, 'Instruction sent: ' || p_text);
  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

-- Driver acknowledges their own instruction; stops the reminder loop and
-- records the acknowledgement on the order timeline.
create or replace function public.ack_instruction(p_instruction_id bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_role text := public.my_role();
  v_body text;
  v_order bigint;
begin
  if v_role is null then raise exception 'not_signed_in'; end if;
  if v_role <> 'Driver' then raise exception 'forbidden'; end if;
  update public.instructions set ack = true
    where id = p_instruction_id and driver_slot = public.my_driver_slot()
    returning body, order_id into v_body, v_order;
  if not found then raise exception 'not_found'; end if;
  insert into public.order_events (order_id, actor, event)
    values (v_order, v_role, 'Driver acknowledged: ' || v_body);
  return jsonb_build_object('ok', true);
end;
$$;

-- Staff directory for team targeting: driver slot keys plus fixed staff ids.
create or replace function public.team_directory()
returns table (key text, label text) language sql stable security definer set search_path = public as $$
  select q.key, q.label from (
    select 0 as s, 'd' || slot::text as key, name as label from public.drivers
    union all
    values (1, 'dispatcher', 'Taylor · Dispatcher'),
           (1, 'manager', 'Morgan · Manager'),
           (1, 'admin', 'Jamie · Admin')
  ) as q(s, key, label)
  order by q.s, q.key;
$$;

-- Ops team broadcast. Recipients resolve server-side from the audience key so
-- a caller cannot smuggle extra recipients into the post.
create or replace function public.compose_team_post(
  p_kind text, p_audience text, p_body text, p_daily boolean
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_role text := public.my_role();
  v_to text[];
  v_label text;
  v_post uuid;
begin
  if v_role is null then raise exception 'not_signed_in'; end if;
  if v_role not in ('Dispatcher', 'Manager', 'Admin') then raise exception 'forbidden'; end if;
  if p_body = '' or length(p_body) > 1200 then raise exception 'bad_request:Message text is required'; end if;
  if p_kind not in ('Encouragement', 'General announcement', 'Weather advisory') then
    raise exception 'bad_request:Unknown message type';
  end if;
  if p_audience = 'all' then
    select array_agg(key), 'All staff' into v_to, v_label from public.team_directory();
  elsif p_audience = 'drivers' then
    select array_agg(key), 'All drivers' into v_to, v_label from public.team_directory() where key ~ '^d[0-9]+$';
  elsif p_audience = 'dispatchers' then
    v_to := array['dispatcher']; v_label := 'All dispatchers';
  elsif p_audience = 'managers' then
    v_to := array['manager']; v_label := 'All managers';
  else
    select array_agg(key), string_agg(label, ', ') into v_to, v_label
      from public.team_directory() where key = p_audience;
    if v_to is null then raise exception 'bad_request:Unknown audience'; end if;
  end if;
  insert into public.team_posts (kind, audience_key, label, recipients, body, sender)
    values (p_kind, p_audience, v_label, v_to, p_body, v_role) returning id into v_post;
  if p_daily then
    insert into public.team_plans (id, audience, label, body, kind, sender)
      values (v_post, p_audience, v_label, p_body, p_kind, v_role);
  end if;
  -- Read-state rows are created lazily on first read (mark_team_read).
  return jsonb_build_object('ok', true, 'id', v_post);
end;
$$;

create or replace function public.mark_team_read(p_post_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_key text := public.my_key();
begin
  if v_key is null then raise exception 'not_signed_in'; end if;
  insert into public.team_reads (post_id, reader) values (p_post_id, v_key)
    on conflict do nothing;
  return jsonb_build_object('ok', true);
end;
$$;

-- Fleet readiness: ops may edit anyone, a driver only their own slot.
create or replace function public.set_driver_online(p_slot integer, p_online boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_role text := public.my_role();
begin
  if v_role is null then raise exception 'not_signed_in'; end if;
  if not (public.is_ops() or (v_role = 'Driver' and p_slot = public.my_driver_slot())) then
    raise exception 'forbidden';
  end if;
  update public.drivers set online = p_online where slot = p_slot;
  if not found then raise exception 'driver_not_found'; end if;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.save_readiness(
  p_slot integer, p_lift numeric, p_cap numeric,
  p_cool boolean, p_uniform boolean, p_clear boolean
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_role text := public.my_role();
begin
  if v_role is null then raise exception 'not_signed_in'; end if;
  if not (public.is_ops() or (v_role = 'Driver' and p_slot = public.my_driver_slot())) then
    raise exception 'forbidden';
  end if;
  if p_lift < 1 or p_cap < 1 then raise exception 'bad_request:Limits must be at least 1'; end if;
  update public.drivers
    set lift = p_lift, cap = p_cap, cool = p_cool, uniform = p_uniform, clear = p_clear
    where slot = p_slot;
  if not found then raise exception 'driver_not_found'; end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- Client administration: Manager and Admin only.
create or replace function public.set_client_active(p_slot integer, p_active boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if public.my_role() not in ('Manager', 'Admin') then raise exception 'forbidden'; end if;
  update public.clients
    set active = p_active,
        status = case when p_active then 'active' else 'suspended' end
    where slot = p_slot;
  if not found then raise exception 'client_not_found'; end if;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.save_rate_terms(p_slot integer, p_service text, p_terms jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_client uuid;
  v_base numeric := coalesce((p_terms ->> 'base')::numeric, 0);
  v_rate numeric := coalesce((p_terms ->> 'rate')::numeric, 0);
  v_return text := p_terms ->> 'returnMode';
  v_premium numeric := coalesce((p_terms ->> 'premium')::numeric, 0);
  v_basis text := p_terms ->> 'basis';
  v_units text := p_terms ->> 'units';
  v_tier integer := coalesce((p_terms ->> 'tier')::integer, 0);
  v_discount numeric := coalesce((p_terms ->> 'discount')::numeric, 0);
  v_pricing_model text := nullif(btrim(coalesce(p_terms ->> 'pricingModel', '')), '');
  v_included_miles numeric := coalesce((p_terms ->> 'includedMiles')::numeric, 0);
  v_included_miles_scope text := nullif(btrim(coalesce(p_terms ->> 'includedMilesScope', '')), '');
  v_excess_rate numeric := nullif(btrim(coalesce(p_terms ->> 'excessRate', '')), '')::numeric;
  v_base_scope text := nullif(btrim(coalesce(p_terms ->> 'baseScope', '')), '');
  v_distance_method text := nullif(btrim(coalesce(p_terms ->> 'distanceMethod', '')), '');
  v_return_method text := nullif(btrim(coalesce(p_terms ->> 'returnMethod', '')), '');
  v_return_miles numeric := coalesce((p_terms ->> 'returnMiles')::numeric, 0);
  v_quantity_mode text := nullif(btrim(coalesce(p_terms ->> 'quantityMode', '')), '');
  v_tiers jsonb := case when jsonb_typeof(p_terms -> 'tiers') = 'array' then p_terms -> 'tiers' else null end;
  v_tier_reset text := nullif(btrim(coalesce(p_terms ->> 'tierReset', '')), '');
  v_stops_enabled boolean := coalesce((p_terms ->> 'stopsEnabled')::boolean, false);
  v_included_stops integer := coalesce((p_terms ->> 'includedStops')::integer, 0);
  v_extra_stop_fee numeric := coalesce((p_terms ->> 'extraStopFee')::numeric, 0);
  v_stop_charge_basis text := nullif(btrim(coalesce(p_terms ->> 'stopChargeBasis', '')), '');
  v_stop_charge_scope text := nullif(btrim(coalesce(p_terms ->> 'stopChargeScope', '')), '');
  v_waiting_enabled boolean := coalesce((p_terms ->> 'waitingEnabled')::boolean, false);
  v_included_wait_minutes integer := coalesce((p_terms ->> 'includedWaitMinutes')::integer, 0);
  v_wait_increment_minutes integer := coalesce((p_terms ->> 'waitIncrementMinutes')::integer, 10);
  v_wait_increment_rate numeric := coalesce((p_terms ->> 'waitIncrementRate')::numeric, 0);
  v_partial_increment text := nullif(btrim(coalesce(p_terms ->> 'partialIncrement', '')), '');
  v_waiting_scope text := nullif(btrim(coalesce(p_terms ->> 'waitingScope', '')), '');
  v_minimum_quantity integer := coalesce((p_terms ->> 'minimumQuantity')::integer, 0);
  v_minimum_affects_tiers boolean := coalesce((p_terms ->> 'minimumAffectsTiers')::boolean, true);
  v_minimum_charge numeric := coalesce((p_terms ->> 'minimumCharge')::numeric, 0);
  v_minimum_charge_scope text := nullif(btrim(coalesce(p_terms ->> 'minimumChargeScope', '')), '');
  v_currency text := coalesce(nullif(btrim(coalesce(p_terms ->> 'currency', '')), ''), 'USD');
  v_contract_number text := nullif(btrim(coalesce(p_terms ->> 'contractNumber', '')), '');
  v_item_types jsonb := case when jsonb_typeof(p_terms -> 'itemTypes') = 'array' then p_terms -> 'itemTypes' else null end;
  v_locations jsonb := case when jsonb_typeof(p_terms -> 'locations') = 'array' then p_terms -> 'locations' else null end;
  v_effective date := nullif(btrim(coalesce(p_terms ->> 'effectiveDate', '')), '')::date;
  v_expiration date := nullif(btrim(coalesce(p_terms ->> 'expirationDate', '')), '')::date;
  v_version integer;
  v_version_id uuid;
  v_actor text;
begin
  if public.my_role() not in ('Manager', 'Admin') then raise exception 'forbidden'; end if;
  if p_service = '' then raise exception 'bad_request:Service name is required'; end if;
  if v_base < 0 or v_rate < 0 or v_premium < 0 or v_tier < 0
     or v_discount < 0 or v_discount > 100
     or v_included_miles < 0 or v_return_miles < 0 or v_included_stops < 0
     or v_extra_stop_fee < 0 or v_included_wait_minutes < 0
     or v_wait_increment_minutes < 1 or v_wait_increment_rate < 0
     or v_minimum_quantity < 0 or v_minimum_charge < 0 then
    raise exception 'bad_request:Invalid terms';
  end if;
  if v_return not in ('One way', 'Mileage premium', 'Round trip')
     or v_basis not in ('Previous stop', 'Original pickup')
     or v_units not in ('Per item', 'Per trip') then
    raise exception 'bad_request:Unknown terms option';
  end if;
  if v_pricing_model is not null
     and v_pricing_model not in ('Base fee with included mileage', 'Mileage from first mile') then
    raise exception 'bad_request:Unknown pricing model';
  end if;
  if v_included_miles_scope is not null
     and v_included_miles_scope not in ('Entire request', 'Each destination', 'Each segment') then
    raise exception 'bad_request:Unknown included-mileage scope';
  end if;
  if v_base_scope is not null
     and v_base_scope not in ('Entire request', 'Each destination', 'Each item') then
    raise exception 'bad_request:Unknown base-fee scope';
  end if;
  if v_distance_method is not null
     and v_distance_method not in ('Original pickup to each destination',
       'Consecutive segments by destination quantity',
       'Consecutive segments by onboard quantity') then
    raise exception 'bad_request:Unknown distance method';
  end if;
  if v_return_method is not null
     and v_return_method not in ('One way', 'Double mileage', 'Defined return leg') then
    raise exception 'bad_request:Unknown return method';
  end if;
  if v_quantity_mode is not null
     and v_quantity_mode not in ('None', 'Per item', 'Tiered per item') then
    raise exception 'bad_request:Unknown quantity mode';
  end if;
  if v_tier_reset is not null
     and v_tier_reset not in ('Entire request', 'Each destination', 'Each segment') then
    raise exception 'bad_request:Unknown tier reset scope';
  end if;
  if v_stop_charge_basis is not null
     and v_stop_charge_basis not in ('Delivery visits', 'Pickup visits', 'Both') then
    raise exception 'bad_request:Unknown stop basis';
  end if;
  if v_stop_charge_scope is not null
     and v_stop_charge_scope not in ('Entire request', 'Each destination') then
    raise exception 'bad_request:Unknown stop scope';
  end if;
  if v_partial_increment is not null
     and v_partial_increment not in ('Round up', 'Proportional', 'Full increments only') then
    raise exception 'bad_request:Unknown waiting increment treatment';
  end if;
  if v_waiting_scope is not null
     and v_waiting_scope not in ('Per order', 'Per stop') then
    raise exception 'bad_request:Unknown waiting scope';
  end if;
  if v_minimum_charge_scope is not null
     and v_minimum_charge_scope not in ('Transportation only', 'Final total') then
    raise exception 'bad_request:Unknown minimum charge scope';
  end if;
  select id into v_client from public.clients where slot = p_slot;
  if not found then raise exception 'client_not_found'; end if;
  if v_effective is not null and v_expiration is not null and v_expiration < v_effective then
    raise exception 'bad_request:Expiration date must be on or after the effective date';
  end if;
  -- Record an immutable version and supersede the previous active rule.
  select coalesce(max(version), 0) + 1 into v_version
    from public.contract_versions where client_id = v_client and service = p_service;
  update public.contract_versions set status = 'Superseded'
    where client_id = v_client and service = p_service and status = 'Active';
  select coalesce(nullif(display_name, ''), email) into v_actor
    from public.profiles where id = auth.uid();
  insert into public.contract_versions
    (client_id, service, contract_number, version, status, currency,
     effective_date, expiration_date, terms, created_by, created_by_name,
     approved_by, approved_by_name, approved_at)
    values (v_client, p_service, v_contract_number, v_version, 'Active', v_currency,
      v_effective, v_expiration, p_terms, auth.uid(), v_actor,
      auth.uid(), v_actor, now())
    returning id into v_version_id;
  insert into public.client_rates
    (client_id, service, base, rate, return_mode, premium, basis, units, tier, discount,
     pricing_model, included_miles, included_miles_scope, excess_rate, base_scope,
     distance_method, return_method, return_miles, quantity_mode, tiers, tier_reset,
     stops_enabled, included_stops, extra_stop_fee, stop_charge_basis, stop_charge_scope,
     waiting_enabled, included_wait_minutes, wait_increment_minutes, wait_increment_rate,
     partial_increment, waiting_scope, minimum_quantity, minimum_affects_tiers,
     minimum_charge, minimum_charge_scope, currency, item_types, locations)
    values (v_client, p_service, v_base, v_rate, v_return, v_premium, v_basis, v_units,
      v_tier, v_discount, v_pricing_model, v_included_miles, v_included_miles_scope,
      v_excess_rate, v_base_scope, v_distance_method, v_return_method, v_return_miles,
      v_quantity_mode, v_tiers, v_tier_reset, v_stops_enabled, v_included_stops,
      v_extra_stop_fee, v_stop_charge_basis, v_stop_charge_scope, v_waiting_enabled,
      v_included_wait_minutes, v_wait_increment_minutes, v_wait_increment_rate,
      v_partial_increment, v_waiting_scope, v_minimum_quantity, v_minimum_affects_tiers,
      v_minimum_charge, v_minimum_charge_scope, v_currency, v_item_types, v_locations)
    on conflict (client_id, service) do update set
      base = excluded.base, rate = excluded.rate, return_mode = excluded.return_mode,
      premium = excluded.premium, basis = excluded.basis, units = excluded.units,
      tier = excluded.tier, discount = excluded.discount,
      pricing_model = excluded.pricing_model,
      included_miles = excluded.included_miles,
      included_miles_scope = excluded.included_miles_scope,
      excess_rate = excluded.excess_rate,
      base_scope = excluded.base_scope,
      distance_method = excluded.distance_method,
      return_method = excluded.return_method,
      return_miles = excluded.return_miles,
      quantity_mode = excluded.quantity_mode,
      tiers = excluded.tiers,
      tier_reset = excluded.tier_reset,
      stops_enabled = excluded.stops_enabled,
      included_stops = excluded.included_stops,
      extra_stop_fee = excluded.extra_stop_fee,
      stop_charge_basis = excluded.stop_charge_basis,
      stop_charge_scope = excluded.stop_charge_scope,
      waiting_enabled = excluded.waiting_enabled,
      included_wait_minutes = excluded.included_wait_minutes,
      wait_increment_minutes = excluded.wait_increment_minutes,
      wait_increment_rate = excluded.wait_increment_rate,
      partial_increment = excluded.partial_increment,
      waiting_scope = excluded.waiting_scope,
      minimum_quantity = excluded.minimum_quantity,
      minimum_affects_tiers = excluded.minimum_affects_tiers,
      minimum_charge = excluded.minimum_charge,
      minimum_charge_scope = excluded.minimum_charge_scope,
      currency = excluded.currency,
      item_types = excluded.item_types,
      locations = excluded.locations;
  return jsonb_build_object(
    'ok', true,
    'contract_version_id', v_version_id,
    'version', v_version,
    'status', 'Active'
  );
end;
$$;

drop function if exists public.add_client(text, text);
drop function if exists public.add_client(text, text, text, text, text, text, text, text, text);
create or replace function public.add_client(
  p_name text,
  p_first_name text default '',
  p_last_name text default '',
  p_gender text default '',
  p_company_address text default '',
  p_phone text default '',
  p_contact_name text default '',
  p_contact_phone text default '',
  p_contact_email text default '',
  p_company_identifier text default '',
  p_tax_id text default '',
  p_billing_contact_name text default '',
  p_billing_contact_email text default '',
  p_billing_contact_phone text default ''
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_slot integer;
begin
  if public.my_role() not in ('Manager', 'Admin') then raise exception 'forbidden'; end if;
  if length(btrim(coalesce(p_name, ''))) < 2 then
    raise exception 'bad_request:Organization name is required';
  end if;
  if btrim(coalesce(p_first_name, '')) = '' or btrim(coalesce(p_last_name, '')) = '' then
    raise exception 'bad_request:First and last name are required';
  end if;
  if p_gender not in ('male','female','undisclosed') then
    raise exception 'bad_request:Select a gender option';
  end if;
  if btrim(coalesce(p_company_address, '')) = '' then
    raise exception 'bad_request:Company address is required';
  end if;
  if btrim(coalesce(p_phone, '')) = '' then
    raise exception 'bad_request:Phone number is required';
  end if;
  if btrim(coalesce(p_contact_name, '')) = ''
     or btrim(coalesce(p_contact_phone, '')) = ''
     or btrim(coalesce(p_contact_email, '')) = '' then
    raise exception 'bad_request:Contact name, phone and email are required';
  end if;
  if exists (select 1 from public.clients where lower(name) = lower(btrim(p_name))) then
    raise exception 'bad_request:Enter a unique organization name';
  end if;
  select coalesce(max(slot), -1) + 1 into v_slot from public.clients;
  insert into public.clients (
    slot, name, contact, first_name, last_name, gender, company_address, phone,
    contact_name, contact_phone, contact_email, registration_email, active, status,
    account_number, company_identifier, tax_id, billing_contact_name,
    billing_contact_email, billing_contact_phone
  )
    values (
      v_slot, btrim(p_name), nullif(btrim(p_contact_name), ''),
      nullif(btrim(p_first_name), ''), nullif(btrim(p_last_name), ''),
      p_gender, nullif(btrim(p_company_address), ''), nullif(btrim(p_phone), ''),
      nullif(btrim(p_contact_name), ''), nullif(btrim(p_contact_phone), ''),
      nullif(btrim(p_contact_email), ''), nullif(btrim(p_contact_email), ''),
      false, 'pending', 'NB-' || lpad(v_slot::text, 5, '0'),
      nullif(btrim(coalesce(p_company_identifier, '')), ''),
      nullif(btrim(coalesce(p_tax_id, '')), ''),
      nullif(btrim(coalesce(p_billing_contact_name, '')), ''),
      nullif(btrim(coalesce(p_billing_contact_email, '')), ''),
      nullif(btrim(coalesce(p_billing_contact_phone, '')), '')
    );
  return jsonb_build_object('ok', true, 'slot', v_slot);
end;
$$;

-- Access & alert policy: Admin only.
create or replace function public.set_financial(p_value boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  insert into public.app_settings (id, financial) values ('global', p_value)
    on conflict (id) do update set financial = excluded.financial;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.set_reminder_interval(p_minutes integer)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if p_minutes not in (3, 5, 10) then raise exception 'bad_request:Unknown interval'; end if;
  insert into public.app_settings (id, reminder_interval) values ('global', p_minutes)
    on conflict (id) do update set reminder_interval = excluded.reminder_interval;
  return jsonb_build_object('ok', true);
end;
$$;

-- Demo seed + reset (Manager/Admin). Mirrors the app's local seed exactly so
-- server and demo modes behave identically. Slots are stable by construction.
create or replace function public.reset_demo()
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if public.my_role() not in ('Manager', 'Admin') then raise exception 'forbidden'; end if;

  delete from public.team_reads;
  delete from public.team_posts;
  delete from public.team_plans;
  delete from public.instructions;
  delete from public.order_events;
  delete from public.orders;
  delete from public.client_rates;
  delete from public.clients;
  delete from public.drivers;

  insert into public.drivers (slot, name, car, lift, cap, cool, online, uniform, clear) values
    (0, 'Jordan Lee', 'Cargo van', 80, 20, true, true, true, true),
    (1, 'Avery Cole', 'Sedan', 25, 5, false, true, true, true),
    (2, 'Sam Rivera', 'SUV', 45, 10, true, false, true, true);

  insert into public.clients (slot, name, contact, active) values
    (0, 'North Valley Health', null, true),
    (1, 'National Diagnostics', null, true);

  insert into public.client_rates (client_id, service, base, rate, return_mode, premium, basis, units, tier, discount)
  select c.id, s.service, 10, case when s.service = 'Specimen tubes' and c.slot = 1 then 2 else 1.5 end,
    'One way', 25, 'Previous stop',
    case when s.service = 'Specimen tubes' and c.slot = 1 then 'Per trip' else 'Per item' end,
    20, 25
  from public.clients c
  cross join (values ('Surgical trays'), ('Specimen tubes'), ('Test kits'),
                     ('Medical equipment'), ('Sealed results')) as s(service)
  where c.slot = 0 or (c.slot = 1 and s.service = 'Specimen tubes');

  insert into public.orders (
    id, account_slot, from_site, to_site, cargo, cool, weight, qty,
    driver_slot, status, due_mins, route_mins, route_mi, value,
    urgent, issue, instructions
  ) overriding system value values
    (4101, 0, 'North depot', 'Riverside surgical center', 'Surgical trays', false, 30, 6, null, 'Unassigned', 790, 80, 68, 160, false, '', 'Use the receiving entrance. Confirm the tote count with the receiving clerk.'),
    (4102, 1, 'Central clinic', 'Central laboratory', 'Specimen tubes', true, 5, 1, 0, 'In transit', 665, 25, 12, 70, true, 'Receiving desk requested an updated ETA.', 'Use the receiving entrance. Confirm the tote count with the receiving clerk.'),
    (4103, 0, 'Riverfront clinic', 'Eastside hospital', 'Test kits', false, 8, 2, 1, 'Assigned', 720, 30, 16, 80, false, '', 'Use the receiving entrance. Confirm the tote count with the receiving clerk.'),
    (4104, 0, 'West depot', 'Lakeside clinic', 'Medical equipment', false, 20, 1, 0, 'Assigned', 810, 40, 20, 95, false, '', 'Use the receiving entrance. Confirm the tote count with the receiving clerk.'),
    (4105, 0, 'Central clinic', 'Central laboratory', 'Sealed results', false, 2, 1, 1, 'Delivered', 660, 20, 9, 50, false, '', 'Use the receiving entrance. Confirm the tote count with the receiving clerk.'),
    (4106, 0, 'North depot', 'Riverfront clinic', 'Surgical trays', false, 10, 3, null, 'Unassigned', 880, 40, 18, 85, false, '', 'Use the receiving entrance. Confirm the tote count with the receiving clerk.');

  insert into public.order_events (order_id, actor, event)
    select o.id, 'Portal', 'Order received · Portal' from public.orders o;

  update public.clients set status = case when active then 'active' else 'pending' end;
  update public.clients set account_number = 'NB-' || lpad(slot::text, 5, '0')
    where account_number is null;
  update public.orders o set organization_id = c.id
    from public.clients c where c.slot = o.account_slot;

  insert into public.app_settings (id, financial, reminder_interval)
    values ('global', true, 5)
    on conflict (id) do update set financial = true, reminder_interval = 5;

  perform setval(pg_get_serial_sequence('public.orders', 'id'), (select max(id) from public.orders));
  perform setval(pg_get_serial_sequence('public.instructions', 'id'), 1, false);
  return jsonb_build_object('ok', true);
end;
$$;

-- 4) Demo snapshot (legacy local sync; kept for backward compatibility).
-- The app no longer uses this table once the tables above exist.
create table if not exists public.app_state (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.app_state enable row level security;
drop policy if exists "Allow all for demo (replace in prod)" on public.app_state;
create policy "Allow all for demo (replace in prod)"
  on public.app_state for all using (true) with check (true);

-- Storage for proof photos (private). Add storage policies once uploads go live;
-- until then nothing can read or write this bucket through the API.
insert into storage.buckets (id, name, public)
values ('proofs', 'proofs', false)
on conflict (id) do nothing;

-- =====================================================================
-- 5) Account structure, organization tenancy and configurable RBAC
--    Adds staff/client account types, client sub-roles, account status,
--    organization_id tenancy, permission tables and the registration and
--    approval workflow. Safe to re-run.
-- =====================================================================

-- 5a) Client-organization roles. "Client" remains a legacy alias.
alter type user_role add value if not exists 'Account Manager';
alter type user_role add value if not exists 'Account Supervisor';
alter type user_role add value if not exists 'Operational User';

-- 5b) Account type, lifecycle and tenancy columns.
alter table public.profiles add column if not exists account_type text not null default 'staff';
alter table public.profiles add column if not exists status text not null default 'active';
alter table public.profiles add column if not exists organization_id uuid;

alter table public.clients add column if not exists status text not null default 'pending';
alter table public.clients add column if not exists registration_email text;
alter table public.clients add column if not exists registration_note text;
alter table public.clients add column if not exists approved_at timestamptz;
alter table public.clients add column if not exists approved_by uuid;

alter table public.orders add column if not exists organization_id uuid;

-- 5b.1) Full client-organization registration details.
alter table public.clients add column if not exists first_name text;
alter table public.clients add column if not exists last_name text;
alter table public.clients add column if not exists gender text;
alter table public.clients add column if not exists company_address text;
alter table public.clients add column if not exists phone text;
alter table public.clients add column if not exists contact_name text;
alter table public.clients add column if not exists contact_phone text;
alter table public.clients add column if not exists contact_email text;

-- Contract record identifiers and billing contact. The account number is
-- generated per client; the client-provided identifier and tax ID are kept
-- distinct so a tax ID can carry its own access rules.
alter table public.clients add column if not exists account_number text;
alter table public.clients add column if not exists company_identifier text;
alter table public.clients add column if not exists tax_id text;
alter table public.clients add column if not exists billing_contact_name text;
alter table public.clients add column if not exists billing_contact_email text;
alter table public.clients add column if not exists billing_contact_phone text;

update public.clients
  set account_number = 'NB-' || lpad(slot::text, 5, '0')
  where account_number is null;

create unique index if not exists clients_account_number_idx
  on public.clients(account_number);

-- 5b.1.1) Contract Rules pricing fields on client_rates. Legacy columns
-- (base, rate, return_mode, basis, units, tier, discount) stay authoritative
-- when the new fields are null, so older rows keep their original pricing.
alter table public.client_rates add column if not exists pricing_model text;
alter table public.client_rates add column if not exists included_miles numeric not null default 0;
alter table public.client_rates add column if not exists included_miles_scope text;
alter table public.client_rates add column if not exists excess_rate numeric;
alter table public.client_rates add column if not exists base_scope text;
alter table public.client_rates add column if not exists distance_method text;
alter table public.client_rates add column if not exists return_method text;
alter table public.client_rates add column if not exists return_miles numeric not null default 0;
alter table public.client_rates add column if not exists quantity_mode text;
alter table public.client_rates add column if not exists tiers jsonb;
alter table public.client_rates add column if not exists tier_reset text;
alter table public.client_rates add column if not exists stops_enabled boolean not null default false;
alter table public.client_rates add column if not exists included_stops integer not null default 0;
alter table public.client_rates add column if not exists extra_stop_fee numeric not null default 0;
alter table public.client_rates add column if not exists stop_charge_basis text;
alter table public.client_rates add column if not exists stop_charge_scope text;
alter table public.client_rates add column if not exists waiting_enabled boolean not null default false;
alter table public.client_rates add column if not exists included_wait_minutes integer not null default 0;
alter table public.client_rates add column if not exists wait_increment_minutes integer not null default 10;
alter table public.client_rates add column if not exists wait_increment_rate numeric not null default 0;
alter table public.client_rates add column if not exists partial_increment text;
alter table public.client_rates add column if not exists waiting_scope text;
alter table public.client_rates add column if not exists minimum_quantity integer not null default 0;
alter table public.client_rates add column if not exists minimum_affects_tiers boolean not null default true;
alter table public.client_rates add column if not exists minimum_charge numeric not null default 0;
alter table public.client_rates add column if not exists minimum_charge_scope text;
alter table public.client_rates add column if not exists currency text not null default 'USD';
alter table public.client_rates add column if not exists item_types jsonb;
alter table public.client_rates add column if not exists locations jsonb;

-- 5b.2) Staff identity, tax and mailing details.
alter table public.profiles add column if not exists first_name text;
alter table public.profiles add column if not exists last_name text;
alter table public.profiles add column if not exists middle_initial text;
alter table public.profiles add column if not exists staff_kind text not null default 'individual';
alter table public.profiles add column if not exists company_name text;
alter table public.profiles add column if not exists ssn text;
alter table public.profiles add column if not exists tin text;
alter table public.profiles add column if not exists address_1 text;
alter table public.profiles add column if not exists address_2 text;
alter table public.profiles add column if not exists city text;
alter table public.profiles add column if not exists state text;
alter table public.profiles add column if not exists zip text;

update public.clients set contact_name = contact
  where contact_name is null and contact is not null;

-- Backfill rows created before this section existed.
update public.profiles
  set account_type = 'client'
  where role::text in ('Client','Account Manager','Account Supervisor','Operational User')
    and account_type = 'staff';
update public.profiles p
  set organization_id = c.id
  from public.clients c
  where p.organization_id is null and p.client_idx is not null
    and c.slot = p.client_idx and p.account_type = 'client';
update public.clients set status = 'active' where active and status = 'pending';
update public.orders o
  set organization_id = c.id
  from public.clients c
  where o.organization_id is null and o.account_slot is not null
    and c.slot = o.account_slot;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'clients_gender_check') then
    alter table public.clients add constraint clients_gender_check
      check (gender is null or gender in ('male','female','undisclosed'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_staff_kind_check') then
    alter table public.profiles add constraint profiles_staff_kind_check
      check (staff_kind in ('individual','company'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_account_type_check') then
    alter table public.profiles add constraint profiles_account_type_check
      check (account_type in ('staff','client'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_status_check') then
    alter table public.profiles add constraint profiles_status_check
      check (status in ('active','pending','suspended','deactivated'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'clients_status_check') then
    alter table public.clients add constraint clients_status_check
      check (status in ('active','pending','suspended','deactivated'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_organization_fk') then
    alter table public.profiles add constraint profiles_organization_fk
      foreign key (organization_id) references public.clients(id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'orders_organization_fk') then
    alter table public.orders add constraint orders_organization_fk
      foreign key (organization_id) references public.clients(id) on delete set null;
  end if;
end $$;

create index if not exists profiles_organization_idx on public.profiles(organization_id);
create index if not exists clients_status_idx on public.clients(status);
create index if not exists orders_organization_idx on public.orders(organization_id);

-- 5c) Configurable RBAC: permission catalogue + role grants.
create table if not exists public.permissions (
  key text primary key,
  description text not null default ''
);
create table if not exists public.role_permissions (
  role text not null,
  permission text not null references public.permissions(key) on delete cascade,
  allowed boolean not null default true,
  primary key (role, permission)
);
alter table public.permissions enable row level security;
alter table public.role_permissions enable row level security;

drop policy if exists "permissions readable" on public.permissions;
create policy "permissions readable" on public.permissions
  for select to authenticated using (true);
drop policy if exists "role permissions readable" on public.role_permissions;
create policy "role permissions readable" on public.role_permissions
  for select to authenticated using (true);

insert into public.permissions (key, description) values
  ('assign','Assign a driver to an order'),
  ('message-driver','Send instructions to drivers'),
  ('review-proof','Approve or reject delivery confirmation'),
  ('resolve-case','Resolve operational exceptions'),
  ('quick-order','Create an operations quick order'),
  ('new-request-ops','Create a request on behalf of a client'),
  ('financials','View order values and financials'),
  ('admin','Manage fleet and access policy'),
  ('contracts','Manage client service arrangements'),
  ('pickup','Confirm a pickup'),
  ('deliver','Confirm a delivery'),
  ('acknowledge','Acknowledge instructions'),
  ('request-delivery','Create and track delivery requests'),
  ('compose','Compose team messages'),
  ('manage-org-users','Manage users in your own organization'),
  ('approve-organizations','Approve or reject client organization registrations'),
  ('manage-staff','Create, suspend or deactivate staff accounts'),
  ('edit-order','Edit order details'),
  ('delete-order','Delete orders'),
  ('view-org','View own organization records')
on conflict (key) do update set description = excluded.description;

-- Administrator: every permission.
insert into public.role_permissions (role, permission, allowed)
  select 'Admin', key, true from public.permissions
on conflict (role, permission) do update set allowed = excluded.allowed;

-- Manager: operations, arrangements and approval (no staff administration).
insert into public.role_permissions (role, permission, allowed)
  select 'Manager', key, true from public.permissions
  where key in ('assign','message-driver','review-proof','resolve-case','quick-order',
    'new-request-ops','financials','admin','contracts','request-delivery','compose',
    'approve-organizations')
on conflict (role, permission) do update set allowed = excluded.allowed;

-- Dispatcher: delivery coordination only.
insert into public.role_permissions (role, permission, allowed)
  select 'Dispatcher', key, true from public.permissions
  where key in ('assign','message-driver','review-proof','resolve-case','quick-order',
    'new-request-ops','request-delivery','compose')
on conflict (role, permission) do update set allowed = excluded.allowed;

-- Driver: execute assigned deliveries.
insert into public.role_permissions (role, permission, allowed)
  select 'Driver', key, true from public.permissions
  where key in ('pickup','deliver','acknowledge')
on conflict (role, permission) do update set allowed = excluded.allowed;

-- Client organization roles.
insert into public.role_permissions (role, permission, allowed)
  select 'Account Manager', key, true from public.permissions
  where key in ('request-delivery','compose','manage-org-users','view-org')
on conflict (role, permission) do update set allowed = excluded.allowed;

insert into public.role_permissions (role, permission, allowed)
  select 'Account Supervisor', key, true from public.permissions
  where key in ('request-delivery','compose','view-org')
on conflict (role, permission) do update set allowed = excluded.allowed;

insert into public.role_permissions (role, permission, allowed)
  select 'Operational User', key, true from public.permissions
  where key in ('request-delivery','view-org')
on conflict (role, permission) do update set allowed = excluded.allowed;

insert into public.role_permissions (role, permission, allowed)
  select 'Client', key, true from public.permissions
  where key in ('request-delivery','view-org')
on conflict (role, permission) do update set allowed = excluded.allowed;

-- Only Administrators may edit or delete orders, even if a legacy grant exists.
delete from public.role_permissions
  where permission in ('edit-order', 'delete-order') and role <> 'Admin';

-- 5d) Caller helpers. my_role() returns null unless the user is active AND,
-- for client accounts, the organization is active. Every RLS policy and
-- server function therefore denies suspended/pending accounts automatically.
create or replace function public.my_role()
returns text language sql stable security definer set search_path = public as $$
  select case
    when p.status <> 'active' then null
    when p.account_type = 'client' and p.organization_id is not null
      and (c.id is null or c.status <> 'active') then null
    else p.role::text
  end
  from public.profiles p
  left join public.clients c on c.id = p.organization_id
  where p.id = auth.uid()
$$;

create or replace function public.my_account_type()
returns text language sql stable security definer set search_path = public as $$
  select p.account_type from public.profiles p
  where p.id = auth.uid() and p.status = 'active'
$$;

create or replace function public.my_organization_id()
returns uuid language sql stable security definer set search_path = public as $$
  select case when p.status = 'active' and c.status = 'active' then p.organization_id else null end
  from public.profiles p
  left join public.clients c on c.id = p.organization_id
  where p.id = auth.uid() and p.account_type = 'client'
$$;

create or replace function public.my_client_slot()
returns integer language sql stable security definer set search_path = public as $$
  select coalesce(p.client_idx, c.slot)
  from public.profiles p
  left join public.clients c on c.id = p.organization_id
  where p.id = auth.uid() and p.account_type = 'client'
    and p.status = 'active'
    and (p.organization_id is null or c.status = 'active')
$$;

-- Returns the caller's organization id regardless of approval status so a
-- pending organization can read its own registration row only.
create or replace function public.my_org_id_any_status()
returns uuid language sql stable security definer set search_path = public as $$
  select organization_id from public.profiles
  where id = auth.uid() and account_type = 'client'
$$;

create or replace function public.is_ops()
returns boolean language sql stable security definer set search_path = public as $$
  select public.my_role() in ('Dispatcher', 'Manager', 'Admin')
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select public.my_role() = 'Admin'
$$;

create or replace function public.is_active_user()
returns boolean language sql stable security definer set search_path = public as $$
  select public.my_role() is not null
$$;

create or replace function public.has_permission(p_permission text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select rp.allowed from public.role_permissions rp
    where rp.role = public.my_role() and rp.permission = p_permission
  ), false)
$$;

-- 5e) Re-scope the client-facing read policies to organization_id. This adds
-- tenant isolation even when several users share one organization, and keeps
-- the slot-based checks for older databases.
drop policy if exists "clients scoped read" on public.clients;
create policy "clients scoped read" on public.clients for select to authenticated
  using (
    public.is_ops()
    or slot = public.my_client_slot()
    or id = public.my_org_id_any_status()
  );

drop policy if exists "rates scoped read" on public.client_rates;
create policy "rates scoped read" on public.client_rates for select to authenticated
  using (
    public.is_ops()
    or client_id = public.my_organization_id()
    or client_id in (select id from public.clients where slot = public.my_client_slot())
  );

drop policy if exists "orders scoped read" on public.orders;
create policy "orders scoped read" on public.orders for select to authenticated
  using (
    public.is_ops()
    or driver_slot = public.my_driver_slot()
    or account_slot = public.my_client_slot()
    or organization_id = public.my_organization_id()
  );

drop policy if exists "events scoped read" on public.order_events;
create policy "events scoped read" on public.order_events for select to authenticated
  using (
    exists (
      select 1 from public.orders o
      where o.id = public.order_events.order_id
        and (
          public.is_ops()
          or o.driver_slot = public.my_driver_slot()
          or o.account_slot = public.my_client_slot()
          or o.organization_id = public.my_organization_id()
        )
    )
  );

-- 5e.1) Client lifecycle audit log. Records who approved, rejected,
-- suspended or reactivated an organization and the reason they gave.
create table if not exists public.client_events (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  action text not null,
  reason text,
  actor_id uuid,
  actor text,
  created_at timestamptz not null default now()
);

alter table public.client_events enable row level security;

drop policy if exists "client events scoped read" on public.client_events;
create policy "client events scoped read" on public.client_events for select to authenticated
  using (
    public.my_role() in ('Admin', 'Manager')
    or client_id = public.my_org_id_any_status()
  );

create index if not exists client_events_client_idx on public.client_events(client_id, created_at);

-- 5e.2) Immutable contract rule versions. Each save of a service's terms adds
-- a new version and supersedes the previous active one, so an order priced
-- under a version stays traceable after the contract changes. The order also
-- stores a full pricing snapshot, but the version row is the contract record.
create table if not exists public.contract_versions (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  service text not null,
  contract_number text,
  version integer not null default 1,
  status text not null default 'Active',
  currency text not null default 'USD',
  effective_date date,
  expiration_date date,
  terms jsonb not null default '{}'::jsonb,
  created_by uuid,
  created_by_name text,
  approved_by uuid,
  approved_by_name text,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  unique (client_id, service, version)
);

alter table public.contract_versions enable row level security;

drop policy if exists "contract versions scoped read" on public.contract_versions;
create policy "contract versions scoped read" on public.contract_versions for select to authenticated
  using (
    public.my_role() in ('Admin', 'Manager')
    or client_id = public.my_org_id_any_status()
  );

create index if not exists contract_versions_client_idx
  on public.contract_versions(client_id, service, version);

-- 5e.3) Contract documents: the agreement sent to the client and the signed
-- copy, retained by version. Files live in the private `contracts` bucket;
-- this table records the metadata, status and uploader.
create table if not exists public.contract_documents (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  service text,
  kind text not null default 'Agreement',
  file_name text not null,
  storage_path text,
  mime_type text,
  size_bytes bigint,
  version integer not null default 1,
  status text not null default 'Uploaded',
  effective_date date,
  notes text,
  uploaded_by uuid,
  uploaded_by_name text,
  uploaded_at timestamptz not null default now()
);

alter table public.contract_documents enable row level security;

drop policy if exists "contract documents scoped read" on public.contract_documents;
create policy "contract documents scoped read" on public.contract_documents for select to authenticated
  using (
    public.my_role() in ('Admin', 'Manager')
    or client_id = public.my_org_id_any_status()
  );

create index if not exists contract_documents_client_idx
  on public.contract_documents(client_id, uploaded_at desc);

insert into storage.buckets (id, name, public)
values ('contracts', 'contracts', false)
on conflict (id) do nothing;

-- Record a document version (metadata). Files are uploaded to storage by the
-- server; staff only can add documents, clients read their own.
create or replace function public.add_contract_document(
  p_client_id uuid,
  p_service text,
  p_kind text,
  p_file_name text,
  p_storage_path text,
  p_mime_type text default null,
  p_size_bytes bigint default null,
  p_effective_date date default null,
  p_notes text default ''
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_version integer; v_id uuid; v_actor text;
begin
  if not public.has_permission('approve-organizations') then raise exception 'forbidden'; end if;
  if p_kind not in ('Agreement', 'Signed agreement', 'Amendment') then
    raise exception 'bad_request:Unknown document type';
  end if;
  if btrim(coalesce(p_file_name, '')) = '' then
    raise exception 'bad_request:A file name is required';
  end if;
  select coalesce(max(version), 0) + 1 into v_version
    from public.contract_documents where client_id = p_client_id;
  select coalesce(nullif(display_name, ''), email) into v_actor
    from public.profiles where id = auth.uid();
  insert into public.contract_documents
    (client_id, service, kind, file_name, storage_path, mime_type, size_bytes,
     version, status, effective_date, notes, uploaded_by, uploaded_by_name)
    values (p_client_id, nullif(btrim(coalesce(p_service, '')), ''), p_kind,
      btrim(p_file_name), p_storage_path, p_mime_type, p_size_bytes, v_version,
      case when p_kind = 'Signed agreement' then 'Signed' else 'Uploaded' end,
      p_effective_date, nullif(btrim(coalesce(p_notes, '')), ''), auth.uid(), v_actor)
    returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id, 'version', v_version);
end;
$$;

grant execute on function public.add_contract_document(uuid, text, text, text, text, text, bigint, date, text) to authenticated;

-- 5e.4) Monthly invoices. A draft captures the delivered orders in a period;
-- finalizing locks them (orders.invoice_id) so an order can never be billed
-- twice. Adjustments after finalization are recorded without altering the
-- original invoice lines or subtotal.
create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  period_start date not null,
  period_end date not null,
  status text not null default 'Draft',
  currency text not null default 'USD',
  subtotal numeric not null default 0,
  adjustments numeric not null default 0,
  total numeric not null default 0,
  order_count integer not null default 0,
  notes text,
  created_by uuid,
  created_by_name text,
  created_at timestamptz not null default now(),
  finalized_by uuid,
  finalized_by_name text,
  finalized_at timestamptz,
  voided_at timestamptz
);

create unique index if not exists invoices_period_unique
  on public.invoices(client_id, period_start, period_end)
  where status <> 'Void';

create table if not exists public.invoice_lines (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  order_id bigint,
  service_date date,
  order_number bigint,
  service text,
  quantity integer not null default 1,
  from_site text,
  to_site text,
  mileage numeric not null default 0,
  mileage_basis text,
  mileage_rate numeric,
  base_fee numeric not null default 0,
  mileage_charge numeric not null default 0,
  waiting_charge numeric not null default 0,
  adjustment numeric not null default 0,
  line_total numeric not null default 0,
  snapshot jsonb
);

create table if not exists public.invoice_adjustments (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  order_id bigint,
  amount numeric not null,
  reason text not null,
  created_by uuid,
  created_by_name text,
  created_at timestamptz not null default now()
);

alter table public.invoices enable row level security;
alter table public.invoice_lines enable row level security;
alter table public.invoice_adjustments enable row level security;

drop policy if exists "invoices scoped read" on public.invoices;
create policy "invoices scoped read" on public.invoices for select to authenticated
  using (
    public.my_role() in ('Admin', 'Manager')
    or client_id = public.my_org_id_any_status()
  );

drop policy if exists "invoice lines scoped read" on public.invoice_lines;
create policy "invoice lines scoped read" on public.invoice_lines for select to authenticated
  using (
    exists (
      select 1 from public.invoices i
      where i.id = public.invoice_lines.invoice_id
        and (public.my_role() in ('Admin', 'Manager')
             or i.client_id = public.my_org_id_any_status())
    )
  );

drop policy if exists "invoice adjustments scoped read" on public.invoice_adjustments;
create policy "invoice adjustments scoped read" on public.invoice_adjustments for select to authenticated
  using (
    exists (
      select 1 from public.invoices i
      where i.id = public.invoice_adjustments.invoice_id
        and (public.my_role() in ('Admin', 'Manager')
             or i.client_id = public.my_org_id_any_status())
    )
  );

alter table public.orders add column if not exists invoice_id uuid;

create index if not exists invoices_client_period_idx
  on public.invoices(client_id, period_start desc);
create index if not exists invoice_lines_invoice_idx on public.invoice_lines(invoice_id);
create index if not exists orders_invoice_idx on public.orders(invoice_id);

-- Pricing audit fields on orders. The snapshot is the exact calculation used
-- when the order was priced; the version links back to the contract record.
alter table public.orders add column if not exists contract_version_id uuid;
alter table public.orders add column if not exists pricing_version integer;
alter table public.orders add column if not exists pricing_snapshot jsonb;
alter table public.orders add column if not exists pricing_revision integer not null default 1;
alter table public.orders add column if not exists pricing_history jsonb not null default '[]'::jsonb;

-- Driver-recorded waiting time and its billable charge.
alter table public.orders add column if not exists wait_arrival timestamptz;
alter table public.orders add column if not exists wait_start timestamptz;
alter table public.orders add column if not exists wait_end timestamptz;
alter table public.orders add column if not exists wait_minutes integer;
alter table public.orders add column if not exists wait_reason text;
alter table public.orders add column if not exists waiting_charge numeric not null default 0;
alter table public.orders add column if not exists wait_recorded_by_name text;
alter table public.orders add column if not exists wait_recorded_at timestamptz;
alter table public.orders add column if not exists waiting_history jsonb not null default '[]'::jsonb;

-- 5f) Registration + approval workflow.
drop function if exists public.register_organization(text, text, text, text);
create or replace function public.register_organization(
  p_name text,
  p_first_name text default '',
  p_last_name text default '',
  p_gender text default '',
  p_company_address text default '',
  p_phone text default '',
  p_contact_name text default '',
  p_contact_phone text default '',
  p_contact_email text default '',
  p_email text default '',
  p_note text default ''
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_slot integer;
  v_id uuid;
  v_registration_email text;
begin
  if length(btrim(coalesce(p_name, ''))) < 2 then
    raise exception 'bad_request:Organization name is required';
  end if;
  if btrim(coalesce(p_first_name, '')) = '' or btrim(coalesce(p_last_name, '')) = '' then
    raise exception 'bad_request:First and last name are required';
  end if;
  if p_gender not in ('male','female','undisclosed') then
    raise exception 'bad_request:Select a gender option';
  end if;
  if btrim(coalesce(p_company_address, '')) = '' then
    raise exception 'bad_request:Company address is required';
  end if;
  if btrim(coalesce(p_phone, '')) = '' then
    raise exception 'bad_request:Phone number is required';
  end if;
  if btrim(coalesce(p_contact_name, '')) = ''
     or btrim(coalesce(p_contact_phone, '')) = ''
     or btrim(coalesce(p_contact_email, '')) = '' then
    raise exception 'bad_request:Contact name, phone and email are required';
  end if;
  if exists (select 1 from public.clients where lower(name) = lower(btrim(p_name))) then
    raise exception 'bad_request:That organization already has an account or pending request';
  end if;
  v_registration_email := coalesce(
    nullif(btrim(coalesce(p_email, '')), ''),
    nullif(btrim(coalesce(p_contact_email, '')), '')
  );
  select coalesce(max(slot), -1) + 1 into v_slot from public.clients;
  insert into public.clients (
    slot, name, contact, first_name, last_name, gender, company_address, phone,
    contact_name, contact_phone, contact_email, active, status,
    registration_email, registration_note, account_number
  )
    values (
      v_slot, btrim(p_name), nullif(btrim(p_contact_name), ''),
      nullif(btrim(p_first_name), ''), nullif(btrim(p_last_name), ''),
      p_gender, nullif(btrim(p_company_address), ''), nullif(btrim(p_phone), ''),
      nullif(btrim(p_contact_name), ''), nullif(btrim(p_contact_phone), ''),
      nullif(btrim(p_contact_email), ''), false, 'pending',
      v_registration_email, nullif(btrim(coalesce(p_note, '')), ''),
      'NB-' || lpad(v_slot::text, 5, '0')
    )
    returning id into v_id;
  return jsonb_build_object('ok', true, 'organization_id', v_id, 'status', 'pending');
end;
$$;
grant execute on function public.register_organization(text, text, text, text, text, text, text, text, text, text, text) to anon, authenticated;

-- Single lifecycle entry point: approve, reject, suspend, deactivate,
-- reactivate or reapprove an organization. Every transition is written to
-- public.client_events with the acting profile and the supplied reason.
drop function if exists public.review_organization(uuid, boolean);
create or replace function public.set_client_status(
  p_client_id uuid,
  p_status text,
  p_reason text default ''
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_old text;
  v_action text;
  v_actor text;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if not public.has_permission('approve-organizations') then raise exception 'forbidden'; end if;
  if p_status not in ('active', 'suspended', 'deactivated') then
    raise exception 'bad_request:Unknown organization status';
  end if;
  select status into v_old from public.clients where id = p_client_id;
  if v_old is null then raise exception 'not_found:Organization not found'; end if;
  if p_status <> 'active' and v_reason is null then
    raise exception 'bad_request:A reason is required';
  end if;
  v_action := case
    when p_status = 'suspended' then 'suspended'
    when p_status = 'deactivated' and v_old = 'pending' then 'rejected'
    when p_status = 'deactivated' then 'deactivated'
    when p_status = 'active' and v_old = 'pending' then 'approved'
    when p_status = 'active' and v_old = 'suspended' then 'reactivated'
    when p_status = 'active' and v_old = 'deactivated' then 'reapproved'
    else 'activated'
  end;
  select coalesce(nullif(p.display_name, ''), p.email, '') into v_actor
    from public.profiles p where p.id = auth.uid();
  update public.clients
    set status = p_status,
        active = (p_status = 'active'),
        approved_at = case when p_status = 'active' then now() else approved_at end,
        approved_by = case when p_status = 'active' then auth.uid() else approved_by end
    where id = p_client_id;
  insert into public.client_events (client_id, action, reason, actor_id, actor)
    values (p_client_id, v_action, v_reason, auth.uid(), nullif(v_actor, ''));
  return jsonb_build_object(
    'ok', true, 'status', p_status, 'action', v_action,
    'reason', v_reason, 'actor', v_actor
  );
end;
$$;

grant execute on function public.set_client_status(uuid, text, text) to authenticated;

-- Backwards-compatible approval entry point used by earlier clients.
create or replace function public.review_organization(
  p_organization_id uuid,
  p_approve boolean,
  p_reason text default ''
)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  return public.set_client_status(
    p_organization_id,
    case when p_approve then 'active' else 'deactivated' end,
    p_reason
  );
end;
$$;

-- Edit an organization's registration details. Recorded as an audit event.
drop function if exists public.update_client_details(uuid, text, text, text, text, text, text, text, text, text);
create or replace function public.update_client_details(
  p_client_id uuid,
  p_name text,
  p_company_address text default '',
  p_phone text default '',
  p_contact_name text default '',
  p_contact_phone text default '',
  p_contact_email text default '',
  p_first_name text default '',
  p_last_name text default '',
  p_gender text default '',
  p_company_identifier text default '',
  p_tax_id text default '',
  p_billing_contact_name text default '',
  p_billing_contact_email text default '',
  p_billing_contact_phone text default ''
)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.has_permission('approve-organizations') then raise exception 'forbidden'; end if;
  if length(btrim(coalesce(p_name, ''))) < 2 then
    raise exception 'bad_request:Organization name is required';
  end if;
  if btrim(coalesce(p_gender, '')) <> ''
     and p_gender not in ('male', 'female', 'undisclosed') then
    raise exception 'bad_request:Select a gender option';
  end if;
  if btrim(coalesce(p_billing_contact_email, '')) <> ''
     and p_billing_contact_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'bad_request:Enter a valid billing email address';
  end if;
  if exists (
    select 1 from public.clients
    where lower(name) = lower(btrim(p_name)) and id <> p_client_id
  ) then
    raise exception 'bad_request:Enter a unique organization name';
  end if;
  update public.clients
    set name = btrim(p_name),
        contact = nullif(btrim(coalesce(p_contact_name, '')), ''),
        company_address = nullif(btrim(coalesce(p_company_address, '')), ''),
        phone = nullif(btrim(coalesce(p_phone, '')), ''),
        contact_name = nullif(btrim(coalesce(p_contact_name, '')), ''),
        contact_phone = nullif(btrim(coalesce(p_contact_phone, '')), ''),
        contact_email = nullif(btrim(coalesce(p_contact_email, '')), ''),
        first_name = nullif(btrim(coalesce(p_first_name, '')), ''),
        last_name = nullif(btrim(coalesce(p_last_name, '')), ''),
        gender = nullif(btrim(coalesce(p_gender, '')), ''),
        company_identifier = nullif(btrim(coalesce(p_company_identifier, '')), ''),
        tax_id = nullif(btrim(coalesce(p_tax_id, '')), ''),
        billing_contact_name = nullif(btrim(coalesce(p_billing_contact_name, '')), ''),
        billing_contact_email = nullif(btrim(coalesce(p_billing_contact_email, '')), ''),
        billing_contact_phone = nullif(btrim(coalesce(p_billing_contact_phone, '')), '')
    where id = p_client_id;
  if not found then raise exception 'not_found:Organization not found'; end if;
  insert into public.client_events (client_id, action, reason, actor_id, actor)
    values (p_client_id, 'updated', 'Organization details updated', auth.uid(),
      (select coalesce(nullif(display_name, ''), email) from public.profiles where id = auth.uid()));
  return jsonb_build_object('ok', true);
end;
$$;

grant execute on function public.update_client_details(uuid, text, text, text, text, text, text, text, text, text, text, text, text, text, text) to authenticated;

-- 5g) Staff account lifecycle. Auth users are created in Supabase Auth; an
-- administrator then provisions the profile and its staff role here.
drop function if exists public.upsert_staff_profile(uuid, text, text);
drop function if exists public.upsert_staff_profile(uuid, text, text, integer);
create or replace function public.upsert_staff_profile(
  p_user_id uuid,
  p_role text,
  p_display_name text default '',
  p_driver_idx integer default null,
  p_first_name text default '',
  p_last_name text default '',
  p_middle_initial text default '',
  p_staff_kind text default 'individual',
  p_company_name text default '',
  p_ssn text default '',
  p_tin text default '',
  p_address_1 text default '',
  p_address_2 text default '',
  p_city text default '',
  p_state text default '',
  p_zip text default ''
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_email text; v_exists boolean;
begin
  if not public.has_permission('manage-staff') then raise exception 'forbidden'; end if;
  if p_role not in ('Admin', 'Manager', 'Dispatcher', 'Driver') then
    raise exception 'bad_request:Invalid staff role';
  end if;
  if p_role = 'Driver' and p_driver_idx is not null
     and not exists (select 1 from public.drivers where slot = p_driver_idx) then
    raise exception 'bad_request:Unknown driver slot';
  end if;
  if p_staff_kind not in ('individual', 'company') then
    raise exception 'bad_request:Invalid staff type';
  end if;
  select exists(select 1 from public.profiles where id = p_user_id) into v_exists;
  if not v_exists then
    if btrim(coalesce(p_first_name, '')) = '' or btrim(coalesce(p_last_name, '')) = '' then
      raise exception 'bad_request:First and last name are required';
    end if;
    if p_staff_kind = 'company' and btrim(coalesce(p_tin, '')) = '' then
      raise exception 'bad_request:Company TIN is required';
    end if;
    if p_staff_kind = 'individual' and btrim(coalesce(p_ssn, '')) = '' then
      raise exception 'bad_request:Social Security Number is required';
    end if;
    if btrim(coalesce(p_address_1, '')) = '' or btrim(coalesce(p_city, '')) = ''
       or btrim(coalesce(p_state, '')) = '' or btrim(coalesce(p_zip, '')) = '' then
      raise exception 'bad_request:Mailing address, city, state and ZIP are required';
    end if;
  end if;
  select email into v_email from auth.users where id = p_user_id;
  if v_email is null then raise exception 'not_found:Auth user not found'; end if;
  insert into public.profiles
    (id, email, role, account_type, status, display_name, driver_idx, client_idx, organization_id,
     first_name, last_name, middle_initial, staff_kind, company_name, ssn, tin,
     address_1, address_2, city, state, zip)
    values (p_user_id, v_email, p_role::user_role, 'staff', 'active',
      nullif(btrim(coalesce(p_display_name, '')), ''),
      case when p_role = 'Driver' then p_driver_idx else null end, null, null,
      nullif(btrim(coalesce(p_first_name, '')), ''),
      nullif(btrim(coalesce(p_last_name, '')), ''),
      nullif(btrim(coalesce(p_middle_initial, '')), ''),
      p_staff_kind,
      nullif(btrim(coalesce(p_company_name, '')), ''),
      nullif(btrim(coalesce(p_ssn, '')), ''),
      nullif(btrim(coalesce(p_tin, '')), ''),
      nullif(btrim(coalesce(p_address_1, '')), ''),
      nullif(btrim(coalesce(p_address_2, '')), ''),
      nullif(btrim(coalesce(p_city, '')), ''),
      nullif(btrim(coalesce(p_state, '')), ''),
      nullif(btrim(coalesce(p_zip, '')), ''))
    on conflict (id) do update set
      role = excluded.role,
      account_type = 'staff',
      status = 'active',
      display_name = coalesce(excluded.display_name, profiles.display_name),
      driver_idx = case when excluded.role = 'Driver'
        then coalesce(p_driver_idx, profiles.driver_idx) else null end,
      client_idx = null,
      organization_id = null,
      first_name = coalesce(excluded.first_name, profiles.first_name),
      last_name = coalesce(excluded.last_name, profiles.last_name),
      middle_initial = coalesce(excluded.middle_initial, profiles.middle_initial),
      staff_kind = coalesce(excluded.staff_kind, profiles.staff_kind),
      company_name = coalesce(excluded.company_name, profiles.company_name),
      ssn = coalesce(excluded.ssn, profiles.ssn),
      tin = coalesce(excluded.tin, profiles.tin),
      address_1 = coalesce(excluded.address_1, profiles.address_1),
      address_2 = coalesce(excluded.address_2, profiles.address_2),
      city = coalesce(excluded.city, profiles.city),
      state = coalesce(excluded.state, profiles.state),
      zip = coalesce(excluded.zip, profiles.zip);
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.update_staff_profile(
  p_user_id uuid,
  p_role text,
  p_display_name text default '',
  p_driver_idx integer default null,
  p_first_name text default '',
  p_last_name text default '',
  p_middle_initial text default '',
  p_staff_kind text default 'individual',
  p_company_name text default '',
  p_ssn text default '',
  p_tin text default '',
  p_address_1 text default '',
  p_address_2 text default '',
  p_city text default '',
  p_state text default '',
  p_zip text default ''
)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.has_permission('manage-staff') then raise exception 'forbidden'; end if;
  if p_role not in ('Admin', 'Manager', 'Dispatcher', 'Driver') then
    raise exception 'bad_request:Invalid staff role';
  end if;
  if p_role = 'Driver' and p_driver_idx is not null
     and not exists (select 1 from public.drivers where slot = p_driver_idx) then
    raise exception 'bad_request:Unknown driver slot';
  end if;
  if p_staff_kind not in ('individual', 'company') then
    raise exception 'bad_request:Invalid staff type';
  end if;
  if btrim(coalesce(p_first_name, '')) = '' or btrim(coalesce(p_last_name, '')) = '' then
    raise exception 'bad_request:First and last name are required';
  end if;
  if p_staff_kind = 'company' and btrim(coalesce(p_tin, '')) = '' then
    raise exception 'bad_request:Company TIN is required';
  end if;
  if p_staff_kind = 'individual' and btrim(coalesce(p_ssn, '')) = '' then
    raise exception 'bad_request:Social Security Number is required';
  end if;
  if btrim(coalesce(p_address_1, '')) = '' or btrim(coalesce(p_city, '')) = ''
     or btrim(coalesce(p_state, '')) = '' or btrim(coalesce(p_zip, '')) = '' then
    raise exception 'bad_request:Mailing address, city, state and ZIP are required';
  end if;
  update public.profiles set
    role = p_role::user_role,
    display_name = coalesce(nullif(btrim(coalesce(p_display_name, '')), ''), display_name),
    driver_idx = case when p_role = 'Driver'
      then coalesce(p_driver_idx, driver_idx) else null end,
    account_type = 'staff',
    client_idx = null,
    organization_id = null,
    first_name = nullif(btrim(coalesce(p_first_name, '')), ''),
    last_name = nullif(btrim(coalesce(p_last_name, '')), ''),
    middle_initial = nullif(btrim(coalesce(p_middle_initial, '')), ''),
    staff_kind = p_staff_kind,
    company_name = nullif(btrim(coalesce(p_company_name, '')), ''),
    ssn = nullif(btrim(coalesce(p_ssn, '')), ''),
    tin = nullif(btrim(coalesce(p_tin, '')), ''),
    address_1 = nullif(btrim(coalesce(p_address_1, '')), ''),
    address_2 = nullif(btrim(coalesce(p_address_2, '')), ''),
    city = nullif(btrim(coalesce(p_city, '')), ''),
    state = nullif(btrim(coalesce(p_state, '')), ''),
    zip = nullif(btrim(coalesce(p_zip, '')), '')
  where id = p_user_id and account_type = 'staff';
  if not found then raise exception 'not_found:Staff account not found'; end if;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.assign_organization_user(
  p_user_id uuid, p_organization_id uuid, p_role text
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_slot integer; v_status text;
begin
  if not public.has_permission('manage-staff') then raise exception 'forbidden'; end if;
  if p_role not in ('Account Manager', 'Account Supervisor', 'Operational User') then
    raise exception 'bad_request:Invalid client role';
  end if;
  select slot, status into v_slot, v_status from public.clients where id = p_organization_id;
  if not found then raise exception 'not_found:Organization not found'; end if;
  if v_status <> 'active' then raise exception 'bad_request:Organization is not active'; end if;
  update public.profiles
    set role = p_role::user_role, account_type = 'client', status = 'active',
        organization_id = p_organization_id, client_idx = v_slot, driver_idx = null
    where id = p_user_id;
  if not found then raise exception 'not_found:User not found'; end if;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.set_profile_status(p_user_id uuid, p_status text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.has_permission('manage-staff') then raise exception 'forbidden'; end if;
  if p_status not in ('active', 'pending', 'suspended', 'deactivated') then
    raise exception 'bad_request:Unknown account status';
  end if;
  if p_user_id = auth.uid() and p_status <> 'active' then
    raise exception 'bad_request:You cannot suspend or deactivate your own account';
  end if;
  update public.profiles set status = p_status where id = p_user_id;
  if not found then raise exception 'not_found:User not found'; end if;
  return jsonb_build_object('ok', true, 'status', p_status);
end;
$$;

-- Edit a client-organization user's display name, role and status. Staff-side
-- counterpart to manage_organization_user (which is limited to an Account
-- Manager editing their own organization).
create or replace function public.update_client_user(
  p_user_id uuid,
  p_role text,
  p_status text,
  p_display_name text default ''
)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.has_permission('manage-staff') then raise exception 'forbidden'; end if;
  if p_role not in ('Account Manager', 'Account Supervisor', 'Operational User') then
    raise exception 'bad_request:Invalid client role';
  end if;
  if p_status not in ('active', 'pending', 'suspended', 'deactivated') then
    raise exception 'bad_request:Invalid account status';
  end if;
  if p_user_id = auth.uid() and p_status <> 'active' then
    raise exception 'bad_request:You cannot suspend or deactivate your own account';
  end if;
  update public.profiles
    set role = p_role::user_role,
        status = p_status,
        display_name = nullif(btrim(coalesce(p_display_name, '')), '')
    where id = p_user_id and account_type = 'client';
  if not found then raise exception 'not_found:Client user not found'; end if;
  return jsonb_build_object('ok', true);
end;
$$;

grant execute on function public.update_client_user(uuid, text, text, text) to authenticated;

create or replace function public.list_profiles()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id,
    'email', p.email,
    'role', p.role::text,
    'account_type', p.account_type,
    'status', p.status,
    'organization_id', p.organization_id,
    'display_name', p.display_name,
    'first_name', p.first_name,
    'last_name', p.last_name,
    'middle_initial', p.middle_initial,
    'staff_kind', p.staff_kind,
    'company_name', p.company_name,
    'ssn', p.ssn,
    'tin', p.tin,
    'address_1', p.address_1,
    'address_2', p.address_2,
    'city', p.city,
    'state', p.state,
    'zip', p.zip
  ) order by p.email), '[]'::jsonb)
  from public.profiles p
  where public.has_permission('manage-staff')
$$;

-- Organization-scoped user administration: an Account Manager may change
-- roles/status only for users that already belong to their own organization.
create or replace function public.list_organization_users()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id,
    'email', p.email,
    'role', p.role::text,
    'status', p.status,
    'organization_id', p.organization_id,
    'display_name', p.display_name
  ) order by p.email), '[]'::jsonb)
  from public.profiles p
  where public.has_permission('view-org')
    and p.organization_id = public.my_organization_id()
$$;

create or replace function public.manage_organization_user(
  p_user_id uuid, p_role text, p_status text
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_org uuid := public.my_organization_id();
begin
  if not public.has_permission('manage-org-users') then raise exception 'forbidden'; end if;
  if v_org is null then raise exception 'forbidden'; end if;
  if p_role not in ('Account Manager', 'Account Supervisor', 'Operational User') then
    raise exception 'bad_request:Invalid client role';
  end if;
  if p_status not in ('active', 'suspended') then
    raise exception 'bad_request:Invalid account status';
  end if;
  if p_user_id = auth.uid() and p_status <> 'active' then
    raise exception 'bad_request:You cannot suspend your own account';
  end if;
  if p_user_id = auth.uid() and p_role <> 'Account Manager' then
    raise exception 'bad_request:You cannot change your own role';
  end if;
  update public.profiles
    set role = p_role::user_role, status = p_status
    where id = p_user_id and organization_id = v_org;
  if not found then raise exception 'not_found:User not found in your organization'; end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- Driver slot is only exposed for an active staff Driver, so a suspended or
-- deactivated driver cannot read their former route through RLS.
create or replace function public.my_driver_slot()
returns integer language sql stable security definer set search_path = public as $$
  select case when p.status = 'active' and p.role = 'Driver' then p.driver_idx else null end
  from public.profiles p
  where p.id = auth.uid() and p.account_type = 'staff'
$$;

-- Delete an order (Administrator only). Order events and instructions are
-- removed by their ON DELETE CASCADE foreign keys.
create or replace function public.delete_order(p_order_id bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.has_permission('delete-order') then raise exception 'forbidden'; end if;
  delete from public.orders where id = p_order_id;
  if not found then raise exception 'not_found:Order not found'; end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- Edit operational order details (Administrator only). Pricing, status and
-- driver assignment are intentionally left untouched.
create or replace function public.update_order(
  p_order_id bigint,
  p_from text,
  p_to text,
  p_cargo text,
  p_description text,
  p_contact text,
  p_phone text,
  p_instructions text,
  p_qty integer,
  p_weight numeric,
  p_cool boolean,
  p_due integer,
  p_urgent boolean
)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.has_permission('edit-order') then raise exception 'forbidden'; end if;
  if btrim(coalesce(p_from, '')) = '' or btrim(coalesce(p_to, '')) = ''
     or btrim(coalesce(p_cargo, '')) = '' then
    raise exception 'bad_request:Origin, destination and cargo are required';
  end if;
  if p_qty is null or p_qty < 1 or p_weight is null or p_weight < 0
     or p_due is null or p_due < 0 or p_due > 1439 then
    raise exception 'bad_request:Invalid quantity, weight or due time';
  end if;
  update public.orders set
    from_site = btrim(p_from),
    to_site = btrim(p_to),
    cargo = btrim(p_cargo),
    description = nullif(btrim(coalesce(p_description, '')), ''),
    contact = nullif(btrim(coalesce(p_contact, '')), ''),
    phone = nullif(btrim(coalesce(p_phone, '')), ''),
    instructions = nullif(btrim(coalesce(p_instructions, '')), ''),
    qty = p_qty,
    weight = p_weight,
    cool = coalesce(p_cool, false),
    due_mins = p_due,
    urgent = coalesce(p_urgent, false)
  where id = p_order_id;
  if not found then raise exception 'not_found:Order not found'; end if;
  insert into public.order_events (order_id, actor, event)
    values (p_order_id, public.my_role(), 'Order details updated');
  return jsonb_build_object('ok', true);
end;
$$;

-- Apply a new pricing calculation to every order in a request group. Each
-- affected order keeps the previous snapshot in pricing_history and increments
-- its pricing revision, so the original charge stays traceable.
create or replace function public.apply_pricing_revision(
  p_order_id bigint,
  p_stops jsonb,
  p_pricing jsonb,
  p_snapshot jsonb,
  p_contract_version_id uuid default null,
  p_pricing_version integer default null
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_group bigint;
  v_ids bigint[];
  v_count integer;
  v_i integer;
  v_rev integer;
  v_old numeric;
  v_new numeric;
begin
  if not public.has_permission('edit-order') then raise exception 'forbidden'; end if;
  select coalesce(request_group, id) into v_group from public.orders where id = p_order_id;
  if v_group is null then raise exception 'not_found:Order not found'; end if;
  select array_agg(id order by id) into v_ids
    from public.orders where coalesce(request_group, id) = v_group;
  v_count := coalesce(array_length(v_ids, 1), 0);
  if v_count < 1
     or jsonb_typeof(p_stops) <> 'array'
     or jsonb_typeof(p_pricing) <> 'array'
     or jsonb_array_length(p_stops) <> v_count
     or jsonb_array_length(p_pricing) <> v_count then
    raise exception 'bad_request:Pricing revision does not match the request stops';
  end if;
  for v_i in 1 .. v_count loop
    select value into v_old from public.orders where id = v_ids[v_i];
    v_new := coalesce((p_pricing -> (v_i - 1) ->> 'value')::numeric, 0);
    v_rev := coalesce((select pricing_revision from public.orders where id = v_ids[v_i]), 1) + 1;
    update public.orders set
      value = v_new,
      breakdown = p_pricing -> (v_i - 1) ->> 'breakdown',
      route_mi = coalesce((p_pricing -> (v_i - 1) ->> 'miles')::numeric, route_mi),
      route_mins = greatest(5, round(coalesce((p_pricing -> (v_i - 1) ->> 'miles')::numeric, route_mi) * 2)::integer),
      pricing_snapshot = p_snapshot,
      pricing_revision = v_rev,
      pricing_history = coalesce(pricing_history, '[]'::jsonb) || jsonb_build_array(
        jsonb_build_object(
          'revision', v_rev - 1,
          'snapshot', coalesce(pricing_snapshot, '{}'::jsonb),
          'reason', 'Order details changed',
          'at', now()
        )
      ),
      contract_version_id = coalesce(p_contract_version_id, contract_version_id),
      pricing_version = coalesce(p_pricing_version, pricing_version)
    where id = v_ids[v_i];
    insert into public.order_events (order_id, actor, event)
      values (
        v_ids[v_i], public.my_role(),
        'Pricing revision ' || v_rev || ' · ' || public.money_fmt(coalesce(v_old, 0))
          || ' → ' || public.money_fmt(v_new)
      );
  end loop;
  return jsonb_build_object('ok', true, 'revision', v_rev, 'orders', v_count);
end;
$$;

-- Record or correct waiting time for an order. Drivers may record waiting on
-- their own order; Managers/Admins may correct any order. Corrections keep the
-- previous values in waiting_history with the explanation.
create or replace function public.record_order_waiting(
  p_order_id bigint,
  p_arrival timestamptz,
  p_wait_start timestamptz,
  p_wait_end timestamptz,
  p_wait_minutes integer,
  p_reason text,
  p_explanation text,
  p_waiting_charge numeric
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_role text := public.my_role();
  v_order record;
  v_actor text;
  v_minutes integer := greatest(0, coalesce(p_wait_minutes, 0));
  v_charge numeric := greatest(0, coalesce(p_waiting_charge, 0));
  v_old_charge numeric;
  v_history jsonb;
begin
  if v_role is null then raise exception 'not_signed_in'; end if;
  select id, driver_slot, value, wait_minutes, wait_start, wait_end, wait_reason,
         waiting_charge, wait_recorded_by_name, waiting_history
    into v_order
    from public.orders where id = p_order_id;
  if not found then raise exception 'not_found:Order not found'; end if;

  if v_role = 'Driver' then
    if v_order.driver_slot is null or v_order.driver_slot <> public.my_driver_slot() then
      raise exception 'forbidden';
    end if;
  elsif v_role not in ('Manager', 'Admin') then
    raise exception 'forbidden';
  end if;

  -- Manual correction requires an explanation and archives the prior values.
  v_history := coalesce(v_order.waiting_history, '[]'::jsonb);
  if v_order.wait_minutes is not null then
    if btrim(coalesce(p_explanation, '')) = '' then
      raise exception 'bad_request:Explain the correction';
    end if;
    v_history := v_history || jsonb_build_array(jsonb_build_object(
      'at', now(),
      'actor', v_order.wait_recorded_by_name,
      'explanation', btrim(p_explanation),
      'waitStart', v_order.wait_start,
      'waitEnd', v_order.wait_end,
      'waitMinutes', v_order.wait_minutes,
      'waitReason', v_order.wait_reason,
      'waitingCharge', v_order.waiting_charge
    ));
  end if;

  select coalesce(nullif(display_name, ''), email) into v_actor
    from public.profiles where id = auth.uid();
  v_old_charge := coalesce(v_order.waiting_charge, 0);

  update public.orders set
    wait_arrival = p_arrival,
    wait_start = p_wait_start,
    wait_end = p_wait_end,
    wait_minutes = v_minutes,
    wait_reason = nullif(btrim(coalesce(p_reason, '')), ''),
    waiting_charge = v_charge,
    wait_recorded_by_name = v_actor,
    wait_recorded_at = now(),
    waiting_history = v_history,
    value = greatest(0, coalesce(value, 0) - v_old_charge + v_charge)
  where id = p_order_id;

  insert into public.order_events (order_id, actor, event)
    values (
      p_order_id, v_role,
      'Waiting recorded · ' || v_minutes || ' min · ' || public.money_fmt(v_charge)
    );

  return jsonb_build_object('ok', true, 'wait_minutes', v_minutes, 'waiting_charge', v_charge);
end;
$$;

-- =====================================================================
-- 6) Monthly invoicing
-- =====================================================================
create or replace function public.create_invoice_draft(
  p_client_id uuid,
  p_period_start date,
  p_period_end date,
  p_lines jsonb,
  p_notes text default ''
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_role text := public.my_role();
  v_id uuid;
  v_subtotal numeric := 0;
  v_count integer := 0;
  v_existing uuid;
  v_actor text;
  v_line jsonb;
begin
  if v_role not in ('Manager', 'Admin') then raise exception 'forbidden'; end if;
  if p_period_end < p_period_start then
    raise exception 'bad_request:The period end must be on or after the start';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' then
    raise exception 'bad_request:Invoice lines are required';
  end if;
  if not exists (select 1 from public.clients where id = p_client_id) then
    raise exception 'not_found:Organization not found';
  end if;

  select id into v_existing from public.invoices
    where client_id = p_client_id and period_start = p_period_start
      and period_end = p_period_end and status <> 'Void';
  if v_existing is not null then
    return jsonb_build_object('ok', true, 'id', v_existing, 'existing', true);
  end if;

  select coalesce(sum((line ->> 'lineTotal')::numeric), 0), count(*)
    into v_subtotal, v_count
    from jsonb_array_elements(p_lines) as line;

  select coalesce(nullif(display_name, ''), email) into v_actor
    from public.profiles where id = auth.uid();

  insert into public.invoices
    (client_id, period_start, period_end, status, currency, subtotal, adjustments,
     total, order_count, notes, created_by, created_by_name)
    values (p_client_id, p_period_start, p_period_end, 'Draft', 'USD', v_subtotal, 0,
      v_subtotal, v_count, nullif(btrim(coalesce(p_notes, '')), ''), auth.uid(), v_actor)
    returning id into v_id;

  for v_line in select * from jsonb_array_elements(p_lines) loop
    insert into public.invoice_lines
      (invoice_id, order_id, service_date, order_number, service, quantity,
       from_site, to_site, mileage, mileage_basis, mileage_rate, base_fee,
       mileage_charge, waiting_charge, line_total, snapshot)
      values (
        v_id,
        (v_line ->> 'orderId')::bigint,
        (v_line ->> 'serviceDate')::date,
        (v_line ->> 'orderNumber')::bigint,
        v_line ->> 'service',
        coalesce((v_line ->> 'quantity')::integer, 1),
        v_line ->> 'fromSite',
        v_line ->> 'toSite',
        coalesce((v_line ->> 'mileage')::numeric, 0),
        v_line ->> 'mileageBasis',
        nullif(v_line ->> 'mileageRate', '')::numeric,
        coalesce((v_line ->> 'baseFee')::numeric, 0),
        coalesce((v_line ->> 'mileageCharge')::numeric, 0),
        coalesce((v_line ->> 'waitingCharge')::numeric, 0),
        coalesce((v_line ->> 'lineTotal')::numeric, 0),
        v_line -> 'snapshot'
      );
  end loop;

  return jsonb_build_object('ok', true, 'id', v_id, 'existing', false, 'subtotal', v_subtotal);
end;
$$;

create or replace function public.finalize_invoice(p_invoice_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_role text := public.my_role();
  v_status text;
  v_conflict integer;
  v_actor text;
begin
  if v_role not in ('Manager', 'Admin') then raise exception 'forbidden'; end if;
  select status into v_status from public.invoices where id = p_invoice_id;
  if v_status is null then raise exception 'not_found:Invoice not found'; end if;
  if v_status = 'Finalized' then raise exception 'conflict:Invoice is already finalized'; end if;
  if v_status = 'Void' then raise exception 'bad_request:Void invoices cannot be finalized'; end if;

  select count(*) into v_conflict
    from public.orders o
    where o.id in (select order_id from public.invoice_lines where invoice_id = p_invoice_id)
      and o.invoice_id is not null;
  if v_conflict > 0 then
    raise exception 'conflict:One or more orders are already billed on another invoice';
  end if;

  update public.orders set invoice_id = p_invoice_id
    where id in (select order_id from public.invoice_lines where invoice_id = p_invoice_id and order_id is not null);

  select coalesce(nullif(display_name, ''), email) into v_actor
    from public.profiles where id = auth.uid();
  update public.invoices set
    status = 'Finalized',
    finalized_by = auth.uid(),
    finalized_by_name = v_actor,
    finalized_at = now()
    where id = p_invoice_id;
  return jsonb_build_object('ok', true, 'status', 'Finalized');
end;
$$;

create or replace function public.add_invoice_adjustment(
  p_invoice_id uuid,
  p_order_id bigint,
  p_amount numeric,
  p_reason text
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_role text := public.my_role();
  v_status text;
  v_actor text;
begin
  if v_role not in ('Manager', 'Admin') then raise exception 'forbidden'; end if;
  if btrim(coalesce(p_reason, '')) = '' then
    raise exception 'bad_request:An adjustment reason is required';
  end if;
  if p_amount is null or p_amount = 0 then
    raise exception 'bad_request:Enter a non-zero adjustment';
  end if;
  select status into v_status from public.invoices where id = p_invoice_id;
  if v_status is null then raise exception 'not_found:Invoice not found'; end if;
  if v_status <> 'Finalized' then
    raise exception 'bad_request:Adjustments apply to finalized invoices only';
  end if;
  select coalesce(nullif(display_name, ''), email) into v_actor
    from public.profiles where id = auth.uid();
  insert into public.invoice_adjustments
    (invoice_id, order_id, amount, reason, created_by, created_by_name)
    values (p_invoice_id, p_order_id, p_amount, btrim(p_reason), auth.uid(), v_actor);
  update public.invoices set
    adjustments = adjustments + p_amount,
    total = subtotal + adjustments + p_amount
    where id = p_invoice_id;
  return jsonb_build_object('ok', true);
end;
$$;

-- =====================================================================
-- 7) Central audit history
--    Records who did what, when, to which record, the result, and the
--    before/after values. Read access is restricted to Admin/Manager.
-- =====================================================================
create table if not exists public.audit_events (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  actor_id uuid,
  actor_email text,
  actor_name text,
  actor_role text,
  action text not null,
  entity_type text not null default '',
  entity_id text,
  client_id uuid,
  result text not null default 'success',
  reason text,
  old_values jsonb,
  new_values jsonb,
  metadata jsonb,
  ip text,
  user_agent text,
  session_id text
);

alter table public.audit_events enable row level security;

drop policy if exists "audit events restricted read" on public.audit_events;
create policy "audit events restricted read" on public.audit_events for select to authenticated
  using (public.my_role() in ('Admin', 'Manager'));

create index if not exists audit_events_created_idx on public.audit_events(created_at desc);
create index if not exists audit_events_actor_idx on public.audit_events(actor_id, created_at desc);
create index if not exists audit_events_entity_idx on public.audit_events(entity_type, entity_id);
create index if not exists audit_events_client_idx on public.audit_events(client_id, created_at desc);

-- Authenticated audit writer. The actor is stamped from auth.uid(), never the
-- request, so a caller cannot forge another user's identity.
create or replace function public.record_audit_event(
  p_action text,
  p_entity_type text default '',
  p_entity_id text default null,
  p_client_id uuid default null,
  p_result text default 'success',
  p_reason text default '',
  p_old jsonb default null,
  p_new jsonb default null,
  p_metadata jsonb default null,
  p_ip text default null,
  p_user_agent text default null,
  p_session_id text default null
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_email text;
  v_name text;
  v_role text;
begin
  if public.my_role() is null then raise exception 'forbidden'; end if;
  select email, coalesce(nullif(display_name, ''), email), role::text
    into v_email, v_name, v_role
    from public.profiles where id = auth.uid();
  insert into public.audit_events
    (actor_id, actor_email, actor_name, actor_role, action, entity_type, entity_id,
     client_id, result, reason, old_values, new_values, metadata, ip, user_agent, session_id)
    values (auth.uid(), v_email, v_name, v_role, p_action, coalesce(p_entity_type, ''),
      p_entity_id, p_client_id, coalesce(p_result, 'success'),
      nullif(btrim(coalesce(p_reason, '')), ''), p_old, p_new, p_metadata,
      p_ip, p_user_agent, p_session_id);
  return jsonb_build_object('ok', true);
end;
$$;

-- Login attempts happen before a session exists, so this variant is callable
-- without auth and records the attempted email plus request context.
create or replace function public.record_login_attempt(
  p_email text,
  p_result text,
  p_ip text default null,
  p_user_agent text default null,
  p_reason text default ''
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_name text; v_role text;
begin
  select coalesce(nullif(display_name, ''), email), role::text
    into v_name, v_role from public.profiles where lower(email) = lower(btrim(p_email));
  insert into public.audit_events
    (actor_email, actor_name, actor_role, action, entity_type, result, reason, ip, user_agent)
    values (lower(btrim(coalesce(p_email, ''))), v_name, v_role, 'login', 'session',
      case when p_result = 'success' then 'success' else 'failure' end,
      nullif(btrim(coalesce(p_reason, '')), ''), p_ip, p_user_agent);
  return jsonb_build_object('ok', true);
end;
$$;

grant execute on function public.record_login_attempt(text, text, text, text, text) to anon, authenticated;

-- =====================================================================
-- 8) Email delivery log
--    Every notification is recorded with recipient, purpose, status and
--    error so staff can review failures and retry. Registration/approval
--    still succeed when a notification fails.
-- =====================================================================
create table if not exists public.email_messages (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  purpose text not null,
  recipient text not null,
  subject text not null,
  body_html text,
  body_text text,
  reply_to text,
  status text not null default 'queued',
  error text,
  attempts integer not null default 1,
  client_id uuid,
  entity_type text,
  entity_id text,
  sent_at timestamptz,
  last_attempt_at timestamptz not null default now()
);

alter table public.email_messages enable row level security;

drop policy if exists "email messages restricted read" on public.email_messages;
create policy "email messages restricted read" on public.email_messages for select to authenticated
  using (public.my_role() in ('Admin', 'Manager'));

create index if not exists email_messages_created_idx on public.email_messages(created_at desc);
create index if not exists email_messages_status_idx on public.email_messages(status);

-- Called by the server when a notification is queued. Granted to anon so the
-- public registration flow can record its own confirmation message.
create or replace function public.create_email_message(
  p_purpose text,
  p_recipient text,
  p_subject text,
  p_body_html text default null,
  p_body_text text default null,
  p_reply_to text default null,
  p_client_id uuid default null,
  p_entity_type text default null,
  p_entity_id text default null
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_actor text;
begin
  select coalesce(nullif(display_name, ''), email) into v_actor
    from public.profiles where id = auth.uid();
  insert into public.email_messages
    (purpose, recipient, subject, body_html, body_text, reply_to, status,
     client_id, entity_type, entity_id, attempts, last_attempt_at)
    values (btrim(p_purpose), btrim(p_recipient), btrim(p_subject), p_body_html,
      p_body_text, p_reply_to, 'queued', p_client_id, p_entity_type, p_entity_id, 1, now())
    returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

create or replace function public.update_email_message(
  p_id uuid,
  p_status text,
  p_error text default null,
  p_attempted boolean default false
)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if public.my_role() is not null and public.my_role() not in ('Admin', 'Manager', 'Dispatcher', 'Driver', 'Account Manager', 'Account Supervisor', 'Operational User') then
    raise exception 'forbidden';
  end if;
  if p_status not in ('queued', 'success', 'failed', 'skipped') then
    raise exception 'bad_request:Unknown email status';
  end if;
  update public.email_messages set
    status = p_status,
    error = nullif(btrim(coalesce(p_error, '')), ''),
    sent_at = case when p_status = 'success' then now() else sent_at end,
    attempts = attempts + case when p_attempted then 1 else 0 end,
    last_attempt_at = case when p_attempted then now() else last_attempt_at end
    where id = p_id;
  if not found then raise exception 'not_found:Email message not found'; end if;
  return jsonb_build_object('ok', true);
end;
$$;

grant execute on function public.create_email_message(text, text, text, text, text, text, uuid, text, text) to anon, authenticated;
grant execute on function public.update_email_message(uuid, text, text, boolean) to authenticated;

-- Password resets are delivered by the auth provider; record the request so
-- staff can see it in the notification log.
create or replace function public.record_password_reset(p_email text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  insert into public.email_messages
    (purpose, recipient, subject, status, sent_at, entity_type)
    values ('password_reset', lower(btrim(coalesce(p_email, ''))),
      'Password reset requested', 'success', now(), 'session');
  return jsonb_build_object('ok', true);
end;
$$;

grant execute on function public.record_password_reset(text) to anon, authenticated;

-- =====================================================================
-- 9) Client locations and departments
-- =====================================================================
create table if not exists public.client_locations (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  name text not null,
  address text,
  phone text,
  contact text,
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.client_departments (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  name text not null,
  contact_name text,
  contact_email text,
  phone text,
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.client_locations enable row level security;
alter table public.client_departments enable row level security;

drop policy if exists "client locations scoped read" on public.client_locations;
create policy "client locations scoped read" on public.client_locations for select to authenticated
  using (
    public.my_role() in ('Admin', 'Manager')
    or client_id = public.my_org_id_any_status()
  );

drop policy if exists "client departments scoped read" on public.client_departments;
create policy "client departments scoped read" on public.client_departments for select to authenticated
  using (
    public.my_role() in ('Admin', 'Manager')
    or client_id = public.my_org_id_any_status()
  );

create index if not exists client_locations_client_idx on public.client_locations(client_id, name);
create index if not exists client_departments_client_idx on public.client_departments(client_id, name);

create or replace function public.upsert_client_location(
  p_client_id uuid,
  p_id uuid,
  p_name text,
  p_address text default '',
  p_phone text default '',
  p_contact text default '',
  p_notes text default '',
  p_active boolean default true
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.has_permission('approve-organizations') then raise exception 'forbidden'; end if;
  if btrim(coalesce(p_name, '')) = '' then raise exception 'bad_request:A location name is required'; end if;
  if p_id is null then
    insert into public.client_locations (client_id, name, address, phone, contact, notes, active)
      values (p_client_id, btrim(p_name), nullif(btrim(coalesce(p_address, '')), ''),
        nullif(btrim(coalesce(p_phone, '')), ''), nullif(btrim(coalesce(p_contact, '')), ''),
        nullif(btrim(coalesce(p_notes, '')), ''), coalesce(p_active, true))
      returning id into v_id;
  else
    update public.client_locations set
      name = btrim(p_name),
      address = nullif(btrim(coalesce(p_address, '')), ''),
      phone = nullif(btrim(coalesce(p_phone, '')), ''),
      contact = nullif(btrim(coalesce(p_contact, '')), ''),
      notes = nullif(btrim(coalesce(p_notes, '')), ''),
      active = coalesce(p_active, true),
      updated_at = now()
      where id = p_id and client_id = p_client_id
      returning id into v_id;
    if v_id is null then raise exception 'not_found:Location not found'; end if;
  end if;
  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

create or replace function public.upsert_client_department(
  p_client_id uuid,
  p_id uuid,
  p_name text,
  p_contact_name text default '',
  p_contact_email text default '',
  p_phone text default '',
  p_notes text default '',
  p_active boolean default true
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.has_permission('approve-organizations') then raise exception 'forbidden'; end if;
  if btrim(coalesce(p_name, '')) = '' then raise exception 'bad_request:A department name is required'; end if;
  if btrim(coalesce(p_contact_email, '')) <> ''
     and p_contact_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'bad_request:Enter a valid department email address';
  end if;
  if p_id is null then
    insert into public.client_departments
      (client_id, name, contact_name, contact_email, phone, notes, active)
      values (p_client_id, btrim(p_name), nullif(btrim(coalesce(p_contact_name, '')), ''),
        nullif(btrim(coalesce(p_contact_email, '')), ''), nullif(btrim(coalesce(p_phone, '')), ''),
        nullif(btrim(coalesce(p_notes, '')), ''), coalesce(p_active, true))
      returning id into v_id;
  else
    update public.client_departments set
      name = btrim(p_name),
      contact_name = nullif(btrim(coalesce(p_contact_name, '')), ''),
      contact_email = nullif(btrim(coalesce(p_contact_email, '')), ''),
      phone = nullif(btrim(coalesce(p_phone, '')), ''),
      notes = nullif(btrim(coalesce(p_notes, '')), ''),
      active = coalesce(p_active, true),
      updated_at = now()
      where id = p_id and client_id = p_client_id
      returning id into v_id;
    if v_id is null then raise exception 'not_found:Department not found'; end if;
  end if;
  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

-- =====================================================================
-- 10) UAT fixes: email tracking, organization invitations, order address
--     snapshots, drafts, client locations, invoice due dates and billing
--     duplicate protection. Safe to re-run.
-- =====================================================================

alter table public.orders add column if not exists from_address text;
alter table public.orders add column if not exists to_address text;
alter table public.orders add column if not exists from_address_label text;
alter table public.orders add column if not exists to_address_label text;
alter table public.orders add column if not exists from_location_id text;
alter table public.orders add column if not exists to_location_id text;
alter table public.orders add column if not exists from_custom_address boolean not null default false;
alter table public.orders add column if not exists to_custom_address boolean not null default false;
alter table public.orders add column if not exists delivered_at timestamptz;

alter table public.invoices add column if not exists due_date date;
alter table public.invoices add column if not exists published_at timestamptz;

alter table public.email_messages add column if not exists channel text not null default 'email';
alter table public.email_messages add column if not exists provider_id text;
alter table public.email_messages add column if not exists delivered_at timestamptz;

alter table public.client_locations add column if not exists label text;
alter table public.client_locations add column if not exists street text;
alter table public.client_locations add column if not exists suite text;
alter table public.client_locations add column if not exists city text;
alter table public.client_locations add column if not exists state text;
alter table public.client_locations add column if not exists zip text;

-- Correct the distance matrix typo (Valley hospital -> Central lab) and allow
-- saved client sites outside the demo matrix to be priced consistently.
create or replace function public.site_miles(p_from text, p_to text)
returns integer language plpgsql immutable set search_path = public as $$
declare
  v_from integer;
  v_to integer;
  matrix integer[][] := '{{0,12,20,25},{12,0,11,17},{20,11,0,8},{25,17,8,0}}';
begin
  if p_from = p_to then return 0; end if;
  v_from := case p_from
    when 'Main depot' then 0 when 'North clinic' then 1
    when 'Valley hospital' then 2 when 'Central lab' then 3 else null end;
  v_to := case p_to
    when 'Main depot' then 0 when 'North clinic' then 1
    when 'Valley hospital' then 2 when 'Central lab' then 3 else null end;
  if v_from is null or v_to is null then return 10; end if;
  return matrix[v_from + 1][v_to + 1];
end;
$$;

-- Organization invitations must create the profile for a brand-new Auth
-- user instead of failing with "User not found". Existing users keep their
-- status; new pending invitations can accept from /set-password.
drop function if exists public.assign_organization_user(uuid, uuid, text);
create or replace function public.assign_organization_user(
  p_user_id uuid,
  p_organization_id uuid,
  p_role text,
  p_display_name text default ''
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_slot integer;
  v_status text;
  v_email text;
  v_old public.profiles%rowtype;
begin
  if not public.has_permission('manage-staff') then raise exception 'forbidden'; end if;
  if p_role not in ('Account Manager', 'Account Supervisor', 'Operational User') then
    raise exception 'bad_request:Invalid client role';
  end if;
  select slot, status into v_slot, v_status from public.clients where id = p_organization_id;
  if not found then raise exception 'not_found:Organization not found'; end if;
  if v_status not in ('active', 'pending') then
    raise exception 'bad_request:Organization is not active';
  end if;
  select email into v_email from auth.users where id = p_user_id;
  if v_email is null then raise exception 'not_found:User not found'; end if;
  select * into v_old from public.profiles where id = p_user_id;
  insert into public.profiles
    (id, email, role, account_type, status, organization_id, client_idx, display_name)
    values (
      p_user_id, v_email, p_role::user_role, 'client', 'pending',
      p_organization_id, v_slot, nullif(btrim(coalesce(p_display_name, '')), '')
    )
  on conflict (id) do update set
    email = coalesce(nullif(profiles.email, ''), excluded.email),
    role = excluded.role,
    account_type = 'client',
    status = case
      when profiles.account_type = 'staff' then 'pending'
      when profiles.status = 'active' then 'active'
      when profiles.status = 'pending' then 'pending'
      else profiles.status
    end,
    organization_id = excluded.organization_id,
    client_idx = v_slot,
    driver_idx = null,
    display_name = coalesce(nullif(excluded.display_name, ''), profiles.display_name);
  return jsonb_build_object(
    'ok', true,
    'status', case when v_old.id is null then 'pending' else v_old.status end
  );
end;
$$;
grant execute on function public.assign_organization_user(uuid, uuid, text, text) to authenticated;

create or replace function public.accept_invitation()
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  update public.profiles
    set status = 'active'
    where id = auth.uid() and account_type = 'client' and status = 'pending';
  return jsonb_build_object('ok', true);
end;
$$;
grant execute on function public.accept_invitation() to authenticated;

-- Re-submit a saved draft from either the client portal or dispatch.
create or replace function public.submit_order(p_order_id bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_role text := public.my_role();
  v_ord public.orders%rowtype;
  v_mine boolean;
begin
  if v_role is null then raise exception 'not_signed_in'; end if;
  select * into v_ord from public.orders where id = p_order_id for update;
  if not found then raise exception 'not_found:Order not found'; end if;
  if v_ord.status <> 'Draft' then raise exception 'conflict:Order is not a draft'; end if;
  v_mine := v_role in ('Dispatcher', 'Manager', 'Admin')
    or v_ord.organization_id = public.my_organization_id()
    or v_ord.account_slot = public.my_client_slot();
  if not v_mine then raise exception 'forbidden'; end if;
  update public.orders set status = 'Unassigned' where id = p_order_id;
  insert into public.order_events (order_id, actor, event)
    values (p_order_id, v_role, 'Order submitted');
  return jsonb_build_object('ok', true, 'status', 'Unassigned');
end;
$$;
grant execute on function public.submit_order(bigint) to authenticated;

-- Client request v2: persists pickup/drop-off address snapshots, supports
-- custom addresses, arbitrary saved site names and draft submission status.
drop function if exists public.create_request(integer, text, text, jsonb, text, text, text, text, numeric, integer, boolean, jsonb, jsonb, uuid, integer);
create or replace function public.create_request(
  p_account_slot integer, p_service text, p_origin text, p_stops jsonb,
  p_contents text, p_contact text, p_phone text, p_instructions text,
  p_weight numeric, p_due integer, p_cool boolean,
  p_pricing jsonb default null,
  p_snapshot jsonb default null,
  p_contract_version_id uuid default null,
  p_pricing_version integer default null,
  p_pickup jsonb default null,
  p_status text default 'Unassigned'
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_role text := public.my_role();
  v_client_id uuid;
  v_terms record;
  v_prev text := p_origin;
  v_stop jsonb;
  v_dest text;
  v_qty integer;
  v_idx integer := 0;
  v_leg integer;
  v_bill numeric;
  v_units numeric;
  v_factor numeric;
  v_value numeric;
  v_base numeric;
  v_line jsonb;
  v_breakdown text;
  v_priced boolean;
  v_ids bigint[] := '{}';
  v_first bigint;
  v_n integer;
  v_status text := case when p_status = 'Draft' then 'Draft' else 'Unassigned' end;
  v_from_address text := coalesce(p_pickup ->> 'address', '');
  v_from_label text := coalesce(p_pickup ->> 'label', '');
  v_from_location text := coalesce(p_pickup ->> 'locationId', '');
  v_from_custom boolean := coalesce((p_pickup ->> 'custom')::boolean, false);
begin
  if v_role is null then raise exception 'not_signed_in'; end if;
  select id into v_client_id from public.clients where slot = p_account_slot and active;
  if not found then raise exception 'bad_request:Unknown or inactive client'; end if;
  if public.my_client_slot() is not null and p_account_slot <> public.my_client_slot() then
    raise exception 'forbidden';
  end if;
  if not public.has_permission('request-delivery') then
    raise exception 'forbidden';
  end if;
  select * into v_terms from public.client_rates where client_id = v_client_id and service = p_service;
  if not found then raise exception 'bad_request:Service is not contracted'; end if;
  v_n := jsonb_array_length(p_stops);
  if v_n is null or v_n < 1 then raise exception 'bad_request:At least one stop is required'; end if;
  v_priced := false;
  if p_pricing is not null and jsonb_typeof(p_pricing) = 'array' then
    v_priced := jsonb_array_length(p_pricing) = v_n;
  end if;
  for v_idx in 0 .. v_n - 1 loop
    v_stop := p_stops -> v_idx;
    v_dest := v_stop ->> 'dest';
    v_qty := coalesce((v_stop ->> 'qty')::integer, 1);
    if v_qty < 1 then raise exception 'bad_request:Stop quantity must be at least 1'; end if;
    v_leg := public.site_miles(v_prev, v_dest);
    if v_leg = 0 then raise exception 'bad_request:Consecutive stops must differ'; end if;
    if v_priced then
      v_line := p_pricing -> v_idx;
      v_bill := coalesce((v_line ->> 'miles')::numeric, v_leg);
      v_value := coalesce((v_line ->> 'value')::numeric, 0);
      v_breakdown := coalesce(v_line ->> 'breakdown', '');
    else
      if v_terms.basis = 'Previous stop' then v_bill := v_leg;
      else v_bill := public.site_miles(p_origin, v_dest); end if;
      if v_terms.units = 'Per trip' then v_units := 1;
      else v_units := least(v_qty, v_terms.tier) + greatest(v_qty - v_terms.tier, 0) * (1 - v_terms.discount / 100); end if;
      if v_terms.return_mode = 'Round trip' then v_factor := 2;
      elsif v_terms.return_mode = 'Mileage premium' then v_factor := 1 + v_terms.premium / 100;
      else v_factor := 1; end if;
      if v_idx = 0 then v_base := v_terms.base; else v_base := 0; end if;
      v_value := round((v_base + v_bill * v_terms.rate * v_factor * v_units) * 100) / 100;
      v_breakdown := 'Base ' || public.money_fmt(v_base) || ' + ' || v_bill || ' mi × $' || public.num_fmt(v_terms.rate)
        || '/mi × ' || public.num_fmt(v_factor) || ' return factor × ' || public.num_fmt(v_units)
        || ' billable units = ' || public.money_fmt(v_value);
    end if;
    insert into public.orders (
      account_slot, organization_id, from_site, to_site, cargo, description, contact, phone,
      instructions, qty, weight, cool, due_mins, route_mins, route_mi,
      value, breakdown, driver_slot, status, urgent, issue, failed,
      contract_version_id, pricing_version, pricing_snapshot,
      from_address, from_address_label, from_location_id, from_custom_address,
      to_address, to_address_label, to_location_id, to_custom_address
    ) values (
      p_account_slot, v_client_id, v_prev, v_dest, p_service, nullif(p_contents, ''), nullif(p_contact, ''),
      nullif(p_phone, ''), nullif(p_instructions, ''), v_qty, p_weight, p_cool,
      p_due, greatest(5, v_leg * 2), v_leg, v_value, v_breakdown,
      null, v_status, false, '', false,
      p_contract_version_id, p_pricing_version, p_snapshot,
      nullif(v_from_address, ''), nullif(v_from_label, ''), nullif(v_from_location, ''), v_from_custom,
      nullif(coalesce(v_stop ->> 'address', ''), ''), nullif(coalesce(v_stop ->> 'label', ''), ''),
      nullif(coalesce(v_stop ->> 'locationId', ''), ''), coalesce((v_stop ->> 'custom')::boolean, false)
    ) returning id into v_first;
    v_ids := v_ids || v_first;
    insert into public.order_events (order_id, actor, event)
      values (v_first, v_role, case when v_status = 'Draft'
        then 'Draft saved · Stop ' || (v_idx + 1) || ' of ' || v_n
        else 'Request ' || v_first || ' · Stop ' || (v_idx + 1) || ' of ' || v_n || ' · Contract price recorded' end);
    v_prev := v_dest;
  end loop;
  update public.orders set request_group = v_ids[1] where id = any (v_ids);
  return jsonb_build_object('ok', true, 'ids', to_jsonb(v_ids));
end;
$$;
grant execute on function public.create_request(integer, text, text, jsonb, text, text, text, text, numeric, integer, boolean, jsonb, jsonb, uuid, integer, jsonb, text) to authenticated;

-- Retry/status tracking includes provider id and confirmed delivery.
drop function if exists public.update_email_message(uuid, text, text, boolean);
create or replace function public.update_email_message(
  p_id uuid,
  p_status text,
  p_error text default null,
  p_attempted boolean default false,
  p_provider_id text default null
)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if p_status not in ('queued', 'success', 'delivered', 'failed', 'skipped') then
    raise exception 'bad_request:Unknown email status';
  end if;
  update public.email_messages set
    status = p_status,
    error = nullif(btrim(coalesce(p_error, '')), ''),
    sent_at = case when p_status in ('success', 'delivered') then coalesce(sent_at, now()) else sent_at end,
    delivered_at = case when p_status = 'delivered' then now() else delivered_at end,
    provider_id = coalesce(nullif(btrim(coalesce(p_provider_id, '')), ''), provider_id),
    attempts = attempts + case when p_attempted then 1 else 0 end,
    last_attempt_at = case when p_attempted then now() else last_attempt_at end
    where id = p_id;
  if not found then raise exception 'not_found:Email message not found'; end if;
  return jsonb_build_object('ok', true);
end;
$$;
grant execute on function public.update_email_message(uuid, text, text, boolean, text) to anon, authenticated;

-- Structured client location addresses.
drop function if exists public.upsert_client_location(uuid, uuid, text, text, text, text, text, boolean);
create or replace function public.upsert_client_location(
  p_client_id uuid,
  p_id uuid,
  p_name text,
  p_address text default '',
  p_phone text default '',
  p_contact text default '',
  p_notes text default '',
  p_active boolean default true,
  p_label text default '',
  p_street text default '',
  p_suite text default '',
  p_city text default '',
  p_state text default '',
  p_zip text default ''
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.has_permission('approve-organizations') then raise exception 'forbidden'; end if;
  if btrim(coalesce(p_name, '')) = '' then raise exception 'bad_request:A location name is required'; end if;
  if p_id is null then
    insert into public.client_locations
      (client_id, name, label, address, street, suite, city, state, zip, phone, contact, notes, active)
      values (p_client_id, btrim(p_name), nullif(btrim(coalesce(p_label, '')), ''),
        nullif(btrim(coalesce(p_address, '')), ''), nullif(btrim(coalesce(p_street, '')), ''),
        nullif(btrim(coalesce(p_suite, '')), ''), nullif(btrim(coalesce(p_city, '')), ''),
        nullif(btrim(coalesce(p_state, '')), ''), nullif(btrim(coalesce(p_zip, '')), ''),
        nullif(btrim(coalesce(p_phone, '')), ''), nullif(btrim(coalesce(p_contact, '')), ''),
        nullif(btrim(coalesce(p_notes, '')), ''), coalesce(p_active, true))
      returning id into v_id;
  else
    update public.client_locations set
      name = btrim(p_name),
      label = nullif(btrim(coalesce(p_label, '')), ''),
      address = nullif(btrim(coalesce(p_address, '')), ''),
      street = nullif(btrim(coalesce(p_street, '')), ''),
      suite = nullif(btrim(coalesce(p_suite, '')), ''),
      city = nullif(btrim(coalesce(p_city, '')), ''),
      state = nullif(btrim(coalesce(p_state, '')), ''),
      zip = nullif(btrim(coalesce(p_zip, '')), ''),
      phone = nullif(btrim(coalesce(p_phone, '')), ''),
      contact = nullif(btrim(coalesce(p_contact, '')), ''),
      notes = nullif(btrim(coalesce(p_notes, '')), ''),
      active = coalesce(p_active, true),
      updated_at = now()
      where id = p_id and client_id = p_client_id
      returning id into v_id;
    if v_id is null then raise exception 'not_found:Location not found'; end if;
  end if;
  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;
grant execute on function public.upsert_client_location(uuid, uuid, text, text, text, text, text, boolean, text, text, text, text, text, text) to authenticated;

drop policy if exists "client locations scoped read" on public.client_locations;
create policy "client locations scoped read" on public.client_locations for select to authenticated
  using (
    public.is_ops()
    or public.my_role() in ('Admin', 'Manager')
    or client_id = public.my_org_id_any_status()
  );

-- Invoice draft v2: due date (net 30 from period end) and duplicate billing
-- protection across all non-void invoices, including drafts.
create or replace function public.create_invoice_draft(
  p_client_id uuid,
  p_period_start date,
  p_period_end date,
  p_lines jsonb,
  p_notes text default ''
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_role text := public.my_role();
  v_id uuid;
  v_subtotal numeric := 0;
  v_count integer := 0;
  v_existing uuid;
  v_actor text;
  v_line jsonb;
begin
  if v_role not in ('Manager', 'Admin') then raise exception 'forbidden'; end if;
  if p_period_end < p_period_start then
    raise exception 'bad_request:The period end must be on or after the start';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' then
    raise exception 'bad_request:Invoice lines are required';
  end if;
  if not exists (select 1 from public.clients where id = p_client_id) then
    raise exception 'not_found:Organization not found';
  end if;

  select id into v_existing from public.invoices
    where client_id = p_client_id and period_start = p_period_start
      and period_end = p_period_end and status <> 'Void';
  if v_existing is not null then
    return jsonb_build_object('ok', true, 'id', v_existing, 'existing', true);
  end if;

  for v_line in select * from jsonb_array_elements(p_lines) loop
    if exists (
      select 1
        from public.invoice_lines il
        join public.invoices i on i.id = il.invoice_id
       where il.order_id = nullif(v_line ->> 'orderId', '')::bigint
         and i.status <> 'Void'
    ) then
      raise exception 'conflict:One or more orders are already billed on another invoice';
    end if;
  end loop;

  select coalesce(sum((line ->> 'lineTotal')::numeric), 0), count(*)
    into v_subtotal, v_count
    from jsonb_array_elements(p_lines) as line;

  select coalesce(nullif(display_name, ''), email) into v_actor
    from public.profiles where id = auth.uid();

  insert into public.invoices
    (client_id, period_start, period_end, status, currency, subtotal, adjustments,
     total, order_count, notes, due_date, created_by, created_by_name)
    values (p_client_id, p_period_start, p_period_end, 'Draft', 'USD', v_subtotal, 0,
      v_subtotal, v_count, nullif(btrim(coalesce(p_notes, '')), ''), p_period_end + 30,
      auth.uid(), v_actor)
    returning id into v_id;

  for v_line in select * from jsonb_array_elements(p_lines) loop
    insert into public.invoice_lines
      (invoice_id, order_id, service_date, order_number, service, quantity,
       from_site, to_site, mileage, mileage_basis, mileage_rate, base_fee,
       mileage_charge, waiting_charge, line_total, snapshot)
      values (
        v_id,
        (v_line ->> 'orderId')::bigint,
        (v_line ->> 'serviceDate')::date,
        (v_line ->> 'orderNumber')::bigint,
        v_line ->> 'service',
        coalesce((v_line ->> 'quantity')::integer, 1),
        v_line ->> 'fromSite',
        v_line ->> 'toSite',
        coalesce((v_line ->> 'mileage')::numeric, 0),
        v_line ->> 'mileageBasis',
        nullif(v_line ->> 'mileageRate', '')::numeric,
        coalesce((v_line ->> 'baseFee')::numeric, 0),
        coalesce((v_line ->> 'mileageCharge')::numeric, 0),
        coalesce((v_line ->> 'waitingCharge')::numeric, 0),
        coalesce((v_line ->> 'lineTotal')::numeric, 0),
        v_line -> 'snapshot'
      );
  end loop;

  return jsonb_build_object('ok', true, 'id', v_id, 'existing', false, 'subtotal', v_subtotal, 'dueDate', p_period_end + 30);
end;
$$;

create or replace function public.finalize_invoice(p_invoice_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_role text := public.my_role();
  v_status text;
  v_conflict integer;
  v_actor text;
begin
  if v_role not in ('Manager', 'Admin') then raise exception 'forbidden'; end if;
  select status into v_status from public.invoices where id = p_invoice_id;
  if v_status is null then raise exception 'not_found:Invoice not found'; end if;
  if v_status = 'Finalized' then raise exception 'conflict:Invoice is already finalized'; end if;
  if v_status = 'Void' then raise exception 'bad_request:Void invoices cannot be finalized'; end if;

  select count(*) into v_conflict
    from public.orders o
    where o.id in (select order_id from public.invoice_lines where invoice_id = p_invoice_id)
      and o.invoice_id is not null;
  if v_conflict > 0 then
    raise exception 'conflict:One or more orders are already billed on another invoice';
  end if;

  update public.orders
    set invoice_id = p_invoice_id,
        delivered_at = coalesce(delivered_at, now())
    where id in (select order_id from public.invoice_lines where invoice_id = p_invoice_id and order_id is not null);

  select coalesce(nullif(display_name, ''), email) into v_actor
    from public.profiles where id = auth.uid();
  update public.invoices set
    status = 'Finalized',
    finalized_by = auth.uid(),
    finalized_by_name = v_actor,
    finalized_at = now(),
    published_at = coalesce(published_at, now())
    where id = p_invoice_id;
  return jsonb_build_object('ok', true, 'status', 'Finalized');
end;
$$;

-- Managers/Admins reviewing Client Management can read client organization
-- users (Admin uses list_profiles as well; this keeps Manager lists complete).
create or replace function public.list_organization_users()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id,
    'email', p.email,
    'role', p.role::text,
    'status', p.status,
    'organization_id', p.organization_id,
    'display_name', p.display_name
  ) order by p.email), '[]'::jsonb)
  from public.profiles p
  where p.account_type = 'client'
    and (
      public.has_permission('manage-staff')
      or public.has_permission('approve-organizations')
      or (public.has_permission('view-org') and p.organization_id = public.my_organization_id())
    )
$$;
grant execute on function public.list_organization_users() to authenticated;
