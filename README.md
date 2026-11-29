# NB Courier — Next.js + Supabase Auth

Specialized Medical Transportation — landing page, Supabase Auth with fixed roles, and role-scoped workspaces.
With Supabase configured, all business reads are RLS-scoped and all writes go through
server-enforced Postgres functions (assignment, pricing, state machine, financial filtering).

## Routes

- `/` — public landing (services, how it works, coverage, create a client account)
- `/login` — Supabase email/password sign in; fixed accounts only, no self-registration
- `/app` — protected dashboard; role comes from `public.profiles`, never from UI

## Stack

- **Next.js 14 (App Router) + TypeScript + Tailwind CSS**
- **Supabase Auth + Postgres** (`@supabase/ssr` cookie session, `middleware.ts` refresh)
- Mobile-first UI: card lists on phones, tables on desktop, bottom-sheet dialogs,
  sticky tabs, bottom nav for drivers, 44px touch targets

## Account structure

Two account types share one portal:

- **NB Courier Staff** — internally provisioned by an Administrator: `Admin`
  (Administrator), `Manager`, `Dispatcher`, `Driver`.
- **Client Organization** — self-registers, stays `pending` until an
  Administrator approves it: `Account Manager`, `Account Supervisor`,
  `Operational User` (`Client` remains a legacy alias).

`profiles.account_type` (`staff`/`client`) separates the groups;
`profiles.status` (`active`/`pending`/`suspended`/`deactivated`) drives the
lifecycle. Client profiles also carry `organization_id`, which points at the
`clients` row that owns their data. Staff/client roles that are not `active`
resolve to no role, so RLS and every server function deny them automatically.

## Auth & authorization

- No role dropdown. `middleware.ts` redirects `/app/*` → `/login` when signed out.
- `app/app/layout.tsx` loads `profiles` for `auth.uid()` and blocks pending,
  suspended and deactivated accounts (and pending client organizations).
- `lib/auth.ts` is the UI permission map: `allowedTabs(role, financial)` + `can(role, action)`.
  The same keys are stored in `public.permissions` / `public.role_permissions`
  and exposed to SQL through `public.has_permission(key)`, so grants can change
  without editing authorization checks.
- **Tenant isolation.** Client-owned rows carry `organization_id` (orders) or
  `client_id` (rates). RLS compares them to the caller's organization, and the
  server functions re-check ownership, so changing a URL, request parameter or
  payload cannot cross organizations.
- **Registration & approval.** `POST /api/public/register-organization` creates a
  pending organization; an Administrator approves or rejects it from
  Administration, or via `review_organization`. Staff profiles are provisioned
  with `upsert_staff_profile`; organization users are attached with
  `assign_organization_user` / `manage_organization_user`.
- **Server enforcement (Supabase mode).** Reads are scoped by RLS (`drivers`, `orders`,
  `instructions`, `team_posts`, …): ops see operational rows, drivers only their
  stops, clients only their account. Authenticated users have **no direct
  insert/update/delete** on business tables — every write goes through a
  `SECURITY DEFINER` function (`assign_order`, `create_request`,
  `transition_order`, `send_instruction`, …) that resolves the caller from
  `auth.uid()`, re-checks the role and the business rule, and writes the change
  plus an audit event in one transaction. No service-role key is needed anywhere.
- Financials: the API returns full values to Admin (and Manager when the access
  flag is on), the 70% share to drivers, and nothing to dispatchers. Admin/Manager-only:
  Administration, Customized Service Arrangements.
- Order dialog: assignment, messaging, delivery confirmation review and case resolve are ops-only (`isOps`).

## Auth setup

### Option A — local demo mode (fastest)

Set `NEXT_PUBLIC_DEMO_MODE=1` in `.env.local` and restart. `/login` shows one-click
fixed accounts (Dispatcher, Manager, Admin, Driver, Client). Demo sessions use an
httpOnly cookie and local state only — they never create a Supabase session.

> Demo mode bypasses Supabase Auth. Never enable it on a deployment with real data.

### Option B — Supabase Auth (production path)

1. Create a project at https://supabase.com
2. Copy `.env.example` to `.env.local` and fill in `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_ANON_KEY`
3. In Supabase SQL editor, run `supabase/schema.sql` (safe to re-run: creates `profiles` + enum role,
   RLS policies, scoped tables, and all server-enforced functions; migrates older versions in place)
4. In Auth > Users, create one fixed user per role (tick **Auto confirm user**), then insert matching
   `profiles` rows (seed block in `schema.sql`):
   - `dispatcher@nbmed.test` — Dispatcher
   - `manager@nbmed.test` — Manager
   - `admin@nbmed.test` — Admin
   - `jordan@nbmed.test` — Driver, `driver_idx 0`
   - `client@nbmed.test` — Client, `client_idx 0`
5. Seed the workspace once by calling `POST /api/admin/reset` with an Administrator
   session — this loads the server-side drivers, clients, contracts, orders and
   settings. (The reset control is only shown in local demo mode.) `npm run dev` →
   `/` landing, `/login` sign-in, `/app` workspace. With neither option configured,
   `/login` and `/app` render setup notices.

### Administration dashboard

Administrators get an account overview, staff invitations, organization approvals,
organization-user invitations, and status controls:

- **Invite staff member** → `POST /api/admin/staff`
- **Add organization** → pending client organization, then approve it
- **Invite organization user** → `POST /api/admin/client-users`
- Status selectors for staff and organization users (`active`, `pending`,
  `suspended`, `deactivated`) → `POST /api/admin/profiles/status`

Managers only see fleet administration; Dispatchers, Drivers and client roles
never receive the Administration tab.

### Adding staff from the app

Administrators can use **Administration → Invite staff member** (`POST /api/admin/staff`).
The route uses the server-only `SUPABASE_SERVICE_ROLE_KEY` to create the Supabase
Auth user (or generate a recovery link for an existing one), provisions the
profile/role via `upsert_staff_profile`, and emails the invitation link through
Resend. Add `SUPABASE_SERVICE_ROLE_KEY` to `.env.local`, and add
`NEXT_PUBLIC_APP_URL/set-password` to Supabase’s allowed redirect URLs. The
invite/recovery link lands on `/set-password`, where the person chooses a
password before entering `/app`. Without the service-role key the form returns a
clear configuration error.

## Email (Resend)

Transactional email uses [Resend](https://resend.com).

1. Create an API key and verify your sending domain.
2. Add to `.env.local`:
   ```bash
   RESEND_API_KEY=re_...
   RESEND_FROM_EMAIL=NB Courier <notifications@your-domain.com>
   ADMIN_NOTIFICATION_EMAIL=ops@your-domain.com,admin@your-domain.com
   NEXT_PUBLIC_APP_URL=https://your-domain.com
   ```
3. Verify while signed in as an Administrator by POSTing to
   `/api/admin/email/test` with your session cookie (`{}` sends to your own
   account email, or pass `{"to":"you@example.com"}`).

Sent automatically:
- **Registration received** → the organization's work email.
- **New registration pending review** → `ADMIN_NOTIFICATION_EMAIL`.
- **Organization approved** → the organization's registration email.

Email is best-effort: registration and approval still succeed if Resend is
unconfigured or a send fails. Without `RESEND_API_KEY`, sends are logged and skipped.

## Run

```bash
npm install
npm run dev      # http://localhost:3000
npm test         # role/permission, seed, demo and schema contract tests
npm run build && npm start
```

Demo mode seeds locally (`localStorage nb.review.v2`) and never touches Supabase. With Supabase
configured, state lives in Postgres and is synced through `/api/*` on every action; the old
`app_state` snapshot sync is retired. Still ahead (see BRD/T-spec): private photo storage with
short-lived targets, offline queue with stable IDs, live updates, and production settlement.
