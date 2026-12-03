"use client";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { can } from "@/lib/auth";
import type { AccountStatus, Role, StaffMember } from "@/lib/types";
import { DEALS, STAFF, TESTS, WINTER_EXAMPLE, money, sum } from "@/lib/seed";
import { Avatar, Badge, Card, EmptyState, SectionHeader, StatusBadge } from "./ui";
import { ReadinessEditor } from "./Driver";
import { StaffDetailsFields } from "./AccountFields";
import { Modal } from "./AdminDialogs";
import { EMPTY_STAFF_DETAILS, normalizeStaffDetails, staffDetailsError, type StaffDetails } from "@/lib/account-fields";

export function Financials() {
  const { db, role, driverIdx, serverMode } = useStore();
  if (!can(role, "financials", db.financial))
    return <Card><h2 className="section-title">Not authorized</h2><p className="section-sub">Order values are restricted to Admin, or Manager when enabled.</p></Card>;
  const isDriver = role === "Driver";
  // Server mode returns the driver's 70% share as the value already.
  const share = isDriver && !serverMode ? 0.7 : 1;
  const orders = isDriver ? db.orders.filter((o) => o.driver === driverIdx) : db.orders;
  const open = orders.filter((o) => o.status !== "Delivered");
  const done = orders.filter((o) => o.status === "Delivered");
  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {[
          ["Delivered value", money(sum(done, (o) => o.value) * share), `${done.length} stops`],
          ["Open value", money(sum(open, (o) => o.value) * share), `${open.length} stops`],
          ["Avg / stop", money(orders.length ? sum(orders, (o) => o.value) / orders.length : 0), `${orders.length} total`],
        ].map(([l, v, h]) => (
          <Card key={l} className="!p-4">
            <div className="text-[12px] font-medium text-muted">{l}</div>
            <div className="tnum text-[22px] font-bold tracking-tight">{v}</div>
            <div className="text-[12px] text-muted">{h}</div>
          </Card>
        ))}
      </div>
      <Card className="!p-0 overflow-hidden">
        <div className="p-4 sm:p-5">
          <SectionHeader eyebrow="Ledger" title={isDriver ? "Driver earnings & mileage" : "Order values"} sub="Customized prices locked at submission" />
        </div>
        <div className="divide-y divide-ink/[0.07]">
          {orders.map((o) => (
            <div key={o.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-bold">NB-{o.id} · {o.to}</div>
                <div className="text-[12.5px] text-muted">{isDriver ? `${o.mi} route miles` : o.cargo}</div>
              </div>
              <StatusBadge status={o.status} />
              <span className="tnum w-20 text-right text-sm font-bold">{money(o.value * share)}</span>
            </div>
          ))}
          {orders.length === 0 && <div className="p-4"><EmptyState title="No orders" /></div>}
        </div>
      </Card>
    </div>
  );
}

export function Administration({ onAddClient }: { onAddClient?: () => void } = {}) {
  const {
    db, role, setDriverOnline, setFinancial, setReminderInterval,
    reviewOrganization, setProfileStatus, addStaffMember, updateStaffMember, inviteClientUser,
  } = useStore();
  const [editing, setEditing] = useState<number | null>(null);
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);
  if (!can(role, "admin"))
    return <Card><h2 className="section-title">Not authorized</h2><p className="section-sub">Fleet administration is restricted to Manager and Admin.</p></Card>;

  const staffMembers = (db.staff ?? []).filter((m) => m.accountType === "staff");
  const profileClients = (db.staff ?? []).filter((m) => m.accountType === "client");
  const clientUsers = profileClients.length > 0
    ? profileClients
    : (db.orgUsers ?? []).map((u) => ({
        id: u.id,
        email: u.email,
        role: u.role,
        accountType: "client" as const,
        status: u.status,
        organizationId: u.organizationId ?? null,
        displayName: u.displayName,
      }));
  const pendingOrgs = db.clients.filter((c) => (c.status ?? (c.active ? "active" : "pending")) === "pending");
  const activeOrgs = db.clients.filter((c) => (c.status ?? (c.active ? "active" : "pending")) === "active");
  const suspendedCount = [...staffMembers, ...clientUsers].filter((m) => m.status !== "active").length;

  return (
    <div className="grid gap-4">
      {role === "Admin" && (
        <Card>
          <SectionHeader
            eyebrow="Account overview"
            title="Access control"
            sub="Staff, client organizations, approvals and suspended accounts."
          />
          <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {[
              ["Staff accounts", String(staffMembers.length), `${staffMembers.filter((m) => m.status === "active").length} active`],
              ["Client organizations", String(activeOrgs.length), `${db.clients.length} total`],
              ["Pending approvals", String(pendingOrgs.length), pendingOrgs.length ? "Needs review" : "All clear"],
              ["Restricted", String(suspendedCount), "Suspended or deactivated"],
            ].map(([label, value, hint]) => (
              <div key={label} className="rounded-xl border border-ink/10 bg-sand/60 p-3">
                <div className="text-[11px] font-bold uppercase tracking-wider text-muted">{label}</div>
                <div className="tnum mt-1 text-[22px] font-bold leading-none">{value}</div>
                <div className="mt-1 text-[11.5px] text-muted">{hint}</div>
              </div>
            ))}
          </div>
        </Card>
      )}
      <Card className="!p-0 overflow-hidden">
        <div className="p-4 sm:p-5">
          <SectionHeader eyebrow="Workforce" title="Fleet accounts" sub={`${db.drivers.filter((d) => d.online).length} of ${db.drivers.length} online`} />
        </div>
        <div className="divide-y divide-ink/[0.07]">
          {db.drivers.map((d, i) => (
            <div key={d.name} className="px-4 py-3.5 sm:px-5">
              <div className="flex flex-wrap items-center gap-3">
                <Avatar name={d.name} size="sm" />
                <div className="min-w-0 flex-1">
                  <b className="block truncate text-sm">{d.name}</b>
                  <span className="text-[12.5px] text-muted">{d.car} · {d.cap} totes · {d.lift} lb</span>
                </div>
                <span className={`badge ${d.online ? "badge-green" : "badge-gray"}`}>{d.online ? "● Online" : "○ Offline"}</span>
                <div className="flex gap-2">
                  <button className="btn btn-sm" onClick={() => { void setDriverOnline(i, !d.online); }}>
                    {d.online ? "Go offline" : "Activate"}
                  </button>
                  <button className="btn btn-sm" onClick={() => setEditing(editing === i ? null : i)}>Edit</button>
                </div>
              </div>
              {editing === i && (
                <div className="mt-3 rounded-xl bg-sand p-3"><ReadinessEditor index={i} onDone={() => setEditing(null)} /></div>
              )}
            </div>
          ))}
        </div>
      </Card>
      {role === "Admin" && (
        <Card>
          <SectionHeader eyebrow="Policy" title="Access & alert policy" />
          <label className="mt-3 flex min-h-[48px] cursor-pointer items-center gap-2.5 rounded-xl bg-sand px-3.5 text-sm font-medium ring-1 ring-ink/10">
            <input
              type="checkbox"
              className="h-5 w-5 accent-pine-800"
              checked={db.financial}
              onChange={(e) => { void setFinancial(e.target.checked); }}
            />
            Manager can view order values
          </label>
          <p className="mt-3 flex items-center gap-2 text-sm">Reminder interval
            <select
              className="input !w-auto"
              value={db.interval}
              onChange={(e) => { void setReminderInterval(+e.target.value); }}
            >
              {[3, 5, 10].map((n) => <option key={n} value={n}>{n} minutes</option>)}
            </select>
          </p>
        </Card>
      )}
      {role === "Admin" && (
        <>
          <StaffInviteForm />
          <ClientUserInviteForm organizations={activeOrgs} />
          <Card>
            <SectionHeader
              eyebrow="Client organizations"
              title="Registration approvals"
              sub="Approve a pending organization before its users can access the workspace."
              action={onAddClient ? <button className="btn btn-sm" onClick={onAddClient}>+ Add organization</button> : undefined}
            />
            <div className="mt-3 grid gap-2.5">
              {db.clients
                .map((c, i) => ({ c, i }))
                .filter(({ c }) => (c.status ?? (c.active ? "active" : "pending")) === "pending")
                .map(({ c, i }) => (
                  <div key={c.id ?? c.name} className="flex flex-wrap items-center gap-2 rounded-xl border border-ink/10 p-3 text-sm">
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-bold">{c.name}</div>
                      <div className="truncate text-[12.5px] text-muted">
                        {c.contactName || c.contact || c.registrationEmail || "No contact on file"}
                        {c.contactPhone ? ` · ${c.contactPhone}` : ""}
                      </div>
                      {(c.contactEmail || c.registrationEmail) && (
                        <div className="truncate text-[12px] text-muted">{c.contactEmail || c.registrationEmail}</div>
                      )}
                      {c.companyAddress && (
                        <div className="truncate text-[12px] text-muted">{c.companyAddress}</div>
                      )}
                      {c.registrationNote && (
                        <div className="truncate text-[12px] text-muted">{c.registrationNote}</div>
                      )}
                    </div>
                    <button className="btn btn-sm btn-primary" onClick={() => { void reviewOrganization(i, true); }}>Approve</button>
                    <button className="btn btn-sm" onClick={() => { void reviewOrganization(i, false); }}>Reject</button>
                  </div>
                ))}
              {pendingOrgs.length === 0 && (
                <p className="rounded-xl border border-dashed border-ink/20 p-4 text-center text-sm text-muted">No organizations pending review.</p>
              )}
            </div>
            {activeOrgs.length > 0 && (
              <div className="mt-3 border-t border-ink/[0.07] pt-3">
                <div className="label">Approved organizations</div>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {activeOrgs.map((c) => (
                    <div key={c.id ?? c.name} className="flex items-center gap-2 rounded-xl bg-sand px-3 py-2 text-[13px]">
                      <span className="truncate font-semibold">{c.name}</span>
                      <Badge tone="green">active</Badge>
                      <span className="ml-auto shrink-0 text-muted">
                        {clientUsers.filter((u) => u.organizationId === c.id).length} users
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </Card>
          <Card>
            <SectionHeader
              eyebrow="Workforce"
              title="Staff accounts"
              sub="Activate or suspend internal NB Courier staff accounts."
            />
            <div className="mt-3 grid gap-2.5">
              {staffMembers.map((m) => (
                <div key={m.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-ink/10 p-3 text-sm">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-bold">{m.displayName || m.email}</div>
                    <div className="truncate text-[12.5px] text-muted">{m.role} · {m.email}</div>
                  </div>
                  <Badge tone={m.status === "active" ? "green" : m.status === "pending" ? "amber" : "red"}>{m.status}</Badge>
                  <AccountStatusSelect
                    value={m.status}
                    email={m.email}
                    onChange={(status) => { void setProfileStatus(m.id, status); }}
                  />
                  <button className="btn btn-sm" onClick={() => setEditingStaff(m)}>
                    Edit
                  </button>
                  <button
                    className="btn btn-sm"
                    onClick={() => {
                      void addStaffMember({
                        email: m.email,
                        role: m.role,
                        displayName: m.displayName ?? undefined,
                        staffKind: m.staffKind ?? "individual",
                        companyName: m.companyName ?? "",
                        firstName: m.firstName ?? "",
                        lastName: m.lastName ?? "",
                        middleInitial: m.middleInitial ?? "",
                        ssn: m.ssn ?? "",
                        tin: m.tin ?? "",
                        address1: m.address1 ?? "",
                        address2: m.address2 ?? "",
                        city: m.city ?? "",
                        state: m.state ?? "",
                        zip: m.zip ?? "",
                      });
                    }}
                  >
                    Reinvite
                  </button>
                </div>
              ))}
              {staffMembers.length === 0 && (
                <p className="rounded-xl border border-dashed border-ink/20 p-4 text-center text-sm text-muted">No staff accounts loaded.</p>
              )}
            </div>
          </Card>
          {editingStaff && (
            <Modal
              title="Edit staff information"
              sub={`${editingStaff.displayName || editingStaff.email} · ${editingStaff.email}`}
              onClose={() => setEditingStaff(null)}
            >
              <StaffEditForm
                member={editingStaff}
                onDone={() => setEditingStaff(null)}
              />
            </Modal>
          )}
          <Card>
            <SectionHeader
              eyebrow="Client organizations"
              title="Organization users"
              sub="Users attached to client organizations and their access state."
            />
            <div className="mt-3 grid gap-2.5">
              {clientUsers.map((m) => {
                const org = db.clients.find((c) => c.id === m.organizationId);
                return (
                  <div key={m.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-ink/10 p-3 text-sm">
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-bold">{m.displayName || m.email}</div>
                      <div className="truncate text-[12.5px] text-muted">
                        {m.role} · {m.email}{org ? ` · ${org.name}` : ""}
                      </div>
                    </div>
                    <Badge tone={m.status === "active" ? "green" : m.status === "pending" ? "amber" : "red"}>{m.status}</Badge>
                    <AccountStatusSelect
                      value={m.status}
                      email={m.email}
                      onChange={(status) => { void setProfileStatus(m.id, status); }}
                    />
                    {m.organizationId && (
                      <button
                        className="btn btn-sm"
                        onClick={() => { void inviteClientUser({ email: m.email, organizationId: m.organizationId as string, role: m.role, displayName: m.displayName ?? undefined }); }}
                      >
                        Reinvite
                      </button>
                    )}
                  </div>
                );
              })}
              {clientUsers.length === 0 && (
                <p className="rounded-xl border border-dashed border-ink/20 p-4 text-center text-sm text-muted">
                  No organization users yet. Approve an organization, then invite its first user.
                </p>
              )}
            </div>
          </Card>
        </>
      )}
    </div>
  );
}

const STAFF_ROLE_OPTIONS: Role[] = ["Admin", "Manager", "Dispatcher", "Driver"];
const ACCOUNT_STATUS_OPTIONS: AccountStatus[] = ["active", "pending", "suspended", "deactivated"];

function AccountStatusSelect({
  value,
  email,
  onChange,
}: {
  value: AccountStatus;
  email: string;
  onChange: (status: AccountStatus) => void;
}) {
  return (
    <select
      className="input !min-h-[36px] !w-auto text-[13px]"
      value={value}
      aria-label={`Status for ${email}`}
      onChange={(event) => onChange(event.target.value as AccountStatus)}
    >
      {ACCOUNT_STATUS_OPTIONS.map((status) => (
        <option key={status} value={status}>{status}</option>
      ))}
    </select>
  );
}

function StaffInviteForm() {
  const { addStaffMember } = useStore();
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [role, setRole] = useState<Role>("Dispatcher");
  const [driverIdx, setDriverIdx] = useState("");
  const [details, setDetails] = useState<StaffDetails>({ ...EMPTY_STAFF_DETAILS });
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState("");
  const [err, setErr] = useState("");
  const update = (patch: Partial<StaffDetails>) => setDetails((current) => ({ ...current, ...patch }));

  return (
    <Card>
      <SectionHeader
        eyebrow="Workforce"
        title="Invite staff member"
        sub="Creates an internal account and emails a sign-in invitation."
      />
      <form
        className="mt-3 grid gap-3 sm:grid-cols-2"
        onSubmit={async (event) => {
          event.preventDefault();
          setSent("");
          setErr("");
          const normalized = normalizeStaffDetails(details);
          const invalid = staffDetailsError(normalized);
          if (invalid) { setErr(invalid); return; }
          setBusy(true);
          const result = await addStaffMember({
            email: email.trim(),
            role,
            displayName: displayName.trim(),
            driverIdx: role === "Driver" && driverIdx.trim() !== "" ? Number(driverIdx) : null,
            ...normalized,
          });
          setBusy(false);
          if (result.ok) {
            setSent(result.emailSent
              ? `Invitation sent to ${email.trim()}.`
              : `Account created for ${email.trim()}, but the invitation email could not be sent. Check the email configuration.`);
            setEmail("");
            setDisplayName("");
            setDriverIdx("");
            setDetails({ ...EMPTY_STAFF_DETAILS });
          }
        }}
      >
        <label className="grid gap-1.5 text-sm font-semibold">Work email
          <input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@nbcourier.com" />
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">Display name
          <input className="input" value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="e.g. Taylor Reed" />
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">Role
          <select className="input" value={role} onChange={(e) => setRole(e.target.value as Role)}>
            {STAFF_ROLE_OPTIONS.map((option) => <option key={option}>{option}</option>)}
          </select>
        </label>
        {role === "Driver" && (
          <label className="grid gap-1.5 text-sm font-semibold">Driver slot (optional)
            <input className="input tnum" type="number" min={0} value={driverIdx} onChange={(e) => setDriverIdx(e.target.value)} placeholder="e.g. 3" />
          </label>
        )}
        <div className="grid gap-3 sm:col-span-2">
          <StaffDetailsFields value={details} onChange={update} />
        </div>
        {err && (
          <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700 ring-1 ring-red-600/20 sm:col-span-2">
            {err}
          </p>
        )}
        {sent && (
          <p role="status" className="rounded-xl bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800 ring-1 ring-emerald-600/20 sm:col-span-2">
            {sent}
          </p>
        )}
        <button className="btn btn-primary sm:col-span-2" type="submit" disabled={busy} aria-busy={busy}>
          {busy ? "Sending invitation…" : "Create staff account"}
        </button>
        <p className="text-[12px] text-muted sm:col-span-2">
          Invitations are emailed once your workspace email is configured.
        </p>
      </form>
    </Card>
  );
}

function StaffEditForm({ member, onDone }: { member: StaffMember; onDone: () => void }) {
  const { updateStaffMember } = useStore();
  const [displayName, setDisplayName] = useState(member.displayName ?? "");
  const [role, setRole] = useState<Role>(member.role);
  const [driverIdx, setDriverIdx] = useState("");
  const [details, setDetails] = useState<StaffDetails>({
    staffKind: member.staffKind ?? "individual",
    companyName: member.companyName ?? "",
    firstName: member.firstName ?? "",
    lastName: member.lastName ?? "",
    middleInitial: member.middleInitial ?? "",
    ssn: member.ssn ?? "",
    tin: member.tin ?? "",
    address1: member.address1 ?? "",
    address2: member.address2 ?? "",
    city: member.city ?? "",
    state: member.state ?? "",
    zip: member.zip ?? "",
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const update = (patch: Partial<StaffDetails>) => setDetails((current) => ({ ...current, ...patch }));

  return (
    <form
      className="grid gap-3"
      onSubmit={async (event) => {
        event.preventDefault();
        setErr("");
        const normalized = normalizeStaffDetails(details);
        const invalid = staffDetailsError(normalized);
        if (invalid) { setErr(invalid); return; }
        setBusy(true);
        const ok = await updateStaffMember({
          userId: member.id,
          role,
          displayName: displayName.trim(),
          driverIdx: role === "Driver" && driverIdx.trim() !== "" ? Number(driverIdx) : null,
          ...normalized,
        });
        setBusy(false);
        if (ok) onDone();
      }}
    >
      <label className="grid gap-1.5 text-sm font-semibold">Work email
        <input className="input" value={member.email} readOnly disabled />
      </label>
      <label className="grid gap-1.5 text-sm font-semibold">Display name
        <input className="input" value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="e.g. Taylor Reed" />
      </label>
      <label className="grid gap-1.5 text-sm font-semibold">Role
        <select className="input" value={role} onChange={(e) => setRole(e.target.value as Role)}>
          {STAFF_ROLE_OPTIONS.map((option) => <option key={option}>{option}</option>)}
        </select>
      </label>
      {role === "Driver" && (
        <label className="grid gap-1.5 text-sm font-semibold">Driver slot (optional)
          <input className="input tnum" type="number" min={0} value={driverIdx} onChange={(e) => setDriverIdx(e.target.value)} placeholder="e.g. 3" />
        </label>
      )}
      <StaffDetailsFields value={details} onChange={update} />
      {err && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700 ring-1 ring-red-600/20">{err}</p>}
      <button className="btn btn-primary btn-lg" type="submit" disabled={busy} aria-busy={busy}>
        {busy ? "Saving…" : "Save staff information"}
      </button>
    </form>
  );
}

const CLIENT_ROLE_OPTIONS: Role[] = ["Account Manager", "Account Supervisor", "Operational User"];

function ClientUserInviteForm({ organizations }: { organizations: { id?: string; name: string }[] }) {
  const { inviteClientUser } = useStore();
  const withIds = organizations.filter((o): o is { id: string; name: string } => !!o.id);
  const [organizationId, setOrganizationId] = useState(withIds[0]?.id ?? "");
  const selectedOrgId = withIds.some((o) => o.id === organizationId) ? organizationId : withIds[0]?.id ?? "";
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [role, setRole] = useState<Role>("Operational User");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState("");

  if (withIds.length === 0) {
    return (
      <Card>
        <SectionHeader
          eyebrow="Client organizations"
          title="Invite organization user"
          sub="Approve an organization first, then add its Account Manager, Supervisor or Operational Users."
        />
        <p className="mt-3 rounded-xl border border-dashed border-ink/20 p-4 text-center text-sm text-muted">
          No approved organizations are available yet.
        </p>
      </Card>
    );
  }

  return (
    <Card>
      <SectionHeader
        eyebrow="Client organizations"
        title="Invite organization user"
        sub="Attach a person to an approved organization and email their invitation."
      />
      <form
        className="mt-3 grid gap-3 sm:grid-cols-2"
        onSubmit={async (event) => {
          event.preventDefault();
          setSent("");
          setBusy(true);
          const result = await inviteClientUser({
            email: email.trim(),
            organizationId: selectedOrgId,
            role,
            displayName: displayName.trim(),
          });
          setBusy(false);
          if (result.ok) {
            setSent(result.emailSent
              ? `Invitation sent to ${email.trim()}.`
              : `Account created for ${email.trim()}, but the invitation email could not be sent. Check the email configuration.`);
            setEmail("");
            setDisplayName("");
          }
        }}
      >
        <label className="grid gap-1.5 text-sm font-semibold">Organization
          <select className="input" value={selectedOrgId} onChange={(e) => setOrganizationId(e.target.value)}>
            {withIds.map((org) => <option key={org.id} value={org.id}>{org.name}</option>)}
          </select>
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">Role
          <select className="input" value={role} onChange={(e) => setRole(e.target.value as Role)}>
            {CLIENT_ROLE_OPTIONS.map((option) => <option key={option}>{option}</option>)}
          </select>
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">Work email
          <input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@organization.org" />
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">Display name
          <input className="input" value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="e.g. Alex Morgan" />
        </label>
        {sent && (
          <p role="status" className="rounded-xl bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800 ring-1 ring-emerald-600/20 sm:col-span-2">
            {sent}
          </p>
        )}
        <button className="btn btn-primary sm:col-span-2" type="submit" disabled={busy} aria-busy={busy}>
          {busy ? "Sending invitation…" : "Create organization user"}
        </button>
        <p className="text-[12px] text-muted sm:col-span-2">
          Invitations are emailed once your workspace email is configured.
        </p>
      </form>
    </Card>
  );
}

function profileId(role: string, driverIdx: number) {
  return role === "Driver" ? "d" + driverIdx : role.toLowerCase();
}

export function TeamMessages() {
  const { db, role, driverIdx, sendTeamMessage, markTeamRead } = useStore();
  const me = profileId(role, driverIdx);
  const canSend = can(role, "compose");
  const [kind, setKind] = useState("Encouragement");
  const [target, setTarget] = useState("all");
  const [body, setBody] = useState("");
  const [freq, setFreq] = useState("Send once");

  const people: [string, string][] = [
    ...db.drivers.map((d, i) => ["d" + i, d.name] as [string, string]),
    ...STAFF,
  ];
  const audience: [string, string][] = [
    ["all", "All staff"],
    ["drivers", "All drivers"],
    ["dispatchers", "All dispatchers"],
    ["managers", "All managers"],
    ...db.team.groups.map((g) => [g.id, g.name] as [string, string]),
    ...people,
  ];

  const inbox = db.team.posts.filter((p) => p.to.includes(me));

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <Card className="!p-0 overflow-hidden">
        <div className="p-4 sm:p-5">
          <SectionHeader eyebrow="Team" title="Staff inbox" sub="Announcements live here — stop instructions go to Instructions." />
        </div>
        <div className="grid gap-2.5 p-4 pt-0 sm:p-5 sm:pt-0">
          {inbox.map((p) => (
            <div key={p.key} className="rounded-xl border border-ink/10 p-3.5 text-sm shadow-sm">
              <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-muted">
                <span className="rounded-full bg-pine-100 px-2 py-0.5 text-pine-800">{p.kind}</span>
                <span className="truncate">{p.group} · {p.day}</span>
              </div>
              <p className="mt-1.5 leading-snug">{p.body}</p>
              <div className="mt-2 flex items-center gap-2">
                <small className="text-muted">From {p.sender}</small>
                <span className="ml-auto">
                  {p.read.includes(me) ? (
                    <Badge>✓ Read</Badge>
                  ) : (
                    <button
                      className="btn btn-sm btn-primary"
                      onClick={() => { void markTeamRead(p.key); }}
                    >
                      Mark read
                    </button>
                  )}
                </span>
              </div>
            </div>
          ))}
          {inbox.length === 0 && <EmptyState icon="✉" title="Inbox clear" body="Team updates and weather advisories will land here." />}
        </div>
      </Card>
      <aside className="grid content-start gap-4">
        {canSend && (
          <Card>
            <SectionHeader title="Compose message" />
            <form
              className="mt-3 grid gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (!body.trim()) return;
                void sendTeamMessage(kind, target, body, freq).then((ok) => {
                  if (ok) setBody("");
                });
              }}
            >
              <div className="grid grid-cols-2 gap-2">
                <label className="grid gap-1.5 text-[13px] font-semibold">Type
                  <select className="input" value={kind} onChange={(e) => setKind(e.target.value)}>
                    <option>Encouragement</option>
                    <option>General announcement</option>
                    <option>Weather advisory</option>
                  </select>
                </label>
                <label className="grid gap-1.5 text-[13px] font-semibold">Audience
                  <select className="input" value={target} onChange={(e) => setTarget(e.target.value)}>
                    {audience.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                  </select>
                </label>
              </div>
              <label className="grid gap-1.5 text-[13px] font-semibold">Message
                <textarea className="input min-h-[96px]" required maxLength={1200} rows={4} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Write a message for your team…" />
              </label>
              <button type="button" className="btn btn-sm" onClick={() => setBody(WINTER_EXAMPLE)}>❄ Insert winter advisory</button>
              <div className="grid grid-cols-[1fr_auto] items-end gap-2">
                <label className="grid gap-1.5 text-[13px] font-semibold">Delivery
                  <select className="input" value={freq} onChange={(e) => setFreq(e.target.value)}>
                    <option>Send once</option>
                    <option>Daily</option>
                  </select>
                </label>
                <button className="btn btn-primary">Send</button>
              </div>
            </form>
          </Card>
        )}
        <Card>
          <SectionHeader title="Sent" sub={`${db.team.posts.filter((p) => p.sender === role).length} messages`} />
          <div className="mt-2 grid gap-2 text-sm">
            {db.team.posts.filter((p) => p.sender === role).map((p) => (
              <div key={p.key} className="rounded-xl bg-sand p-2.5">
                <b>{p.group}</b> <span className="line-clamp-2">{p.body}</span>
                <p className="tnum mt-1 text-[12px] text-muted">{p.read.length} of {p.to.length} read · {p.day}</p>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-ink/10">
                  <div className="h-full rounded-full bg-pine-700" style={{ width: `${p.to.length ? (p.read.length / p.to.length) * 100 : 0}%` }} />
                </div>
              </div>
            ))}
            {db.team.posts.filter((p) => p.sender === role).length === 0 && <p className="text-[13px] text-muted">No messages sent.</p>}
          </div>
        </Card>
      </aside>
    </div>
  );
}

export function Benefits() {
  const { db, role, driverIdx, setTeamFilter, toggleSavedBenefit } = useStore();
  const me = profileId(role, driverIdx);
  const saved = db.team.saved[me] || [];
  const f = db.team.filter;
  const list = DEALS.filter((d) => f === "All" || f === d.category || (f === "Saved" && saved.includes(d.id)));
  return (
    <div className="grid gap-4">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
            <SectionHeader eyebrow="Perks" title="Driver benefits" sub="Company membership discounts & wash packages." />
          <select
            aria-label="Filter benefits"
            className="input !w-auto"
            value={f}
            onChange={(e) => setTeamFilter(e.target.value)}
          >
            {["All", "Fuel", "Car wash", "Saved"].map((s) => <option key={s}>{s}</option>)}
          </select>
        </div>
      </Card>
      <div className="grid gap-3 sm:grid-cols-2">
        {list.map((d) => (
          <Card key={d.id} className="card-hover">
            <div className="flex items-center gap-2">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-lime-soft text-lg" aria-hidden>{d.category === "Fuel" ? "⛽" : "🧼"}</span>
              <div>
                <div className="label">{d.category}</div>
                <h2 className="text-[16px] font-bold tracking-tight">{d.name}</h2>
              </div>
              {saved.includes(d.id) && <span className="badge badge-green ml-auto">★ Saved</span>}
            </div>
            <p className="mt-1 text-[13px] font-semibold">{d.place}</p>
            <p className="mt-1 text-sm text-muted">{d.terms}</p>
            <div className="mt-3 flex gap-2">
              <button className="btn btn-sm flex-1" onClick={() => alert(`${d.name}\n${d.terms}\n${d.use}`)}>
                View details
              </button>
              <button
                className={`btn btn-sm flex-1 ${saved.includes(d.id) ? "" : "btn-primary"}`}
                onClick={() => toggleSavedBenefit(d.id)}
              >
                {saved.includes(d.id) ? "Saved ✓" : "Save benefit"}
              </button>
            </div>
          </Card>
        ))}
      </div>
      {list.length === 0 && <Card><EmptyState icon="★" title="No saved benefits" body="Tap Save benefit to pin offers here for quick access at the pump." /></Card>}
    </div>
  );
}

export function ReviewChecklist() {
  const { db, saveReviewNote } = useStore();
  const done = TESTS.filter((_, i) => (db.notes[i]?.[0] ?? "Unverified") !== "Unverified").length;
  const exportNotes = () => {
    const txt = TESTS.map(([s], i) => [i + 1, s, ...((db.notes[i] || ["Unverified", ""]) as [string, string])].join(" · ")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([txt], { type: "text/plain" }));
    a.download = "new-breed-review.txt";
    a.click();
  };
  return (
    <div className="grid gap-3">
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SectionHeader eyebrow={`Progress ${done}/${TESTS.length}`} title="Requirements review" sub="Exercise the workflows, record observations, export for the team." />
          <button className="btn btn-sm" onClick={exportNotes}>⬇ Export findings</button>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-sand">
          <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${(done / TESTS.length) * 100}%` }} />
        </div>
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer rounded-lg bg-sand px-3 py-2 font-semibold">Scope notes</summary>
          <p className="mt-2 text-[13px] leading-snug text-muted">Role accounts determine what each reviewer can verify. Location, travel times, custody evidence, payouts and reminders reflect the active workspace data. Background push, external camera metadata, multi-device sync, credential expiry, scoped groups, split manifests and settlement reconciliation require separate verification.</p>
        </details>
      </Card>
      {TESTS.map(([s, result], i) => {
        const st = (db.notes[i] || [])[0] || "Unverified";
        return (
          <Card key={i} className={st !== "Unverified" ? "!border-emerald-600/25" : ""}>
            <div className="flex items-start justify-between gap-2">
              <div className="label">Test {i + 1} of {TESTS.length}</div>
              {st !== "Unverified" && <span className="badge badge-green">✓ {st}</span>}
            </div>
            <h3 className="mt-1 text-[14.5px] font-bold leading-snug">{s}</h3>
            <p className="mt-1 text-[13px] text-muted">{result}</p>
            <div className="mt-3 grid gap-2 sm:grid-cols-[180px_1fr]">
              <select
                aria-label="Review status"
                className="input"
                value={st}
                onChange={(e) => saveReviewNote(i, e.target.value, (db.notes[i] || [])[1] || "")}
              >
                {["Unverified", "Demonstrated", "Partial", "Absent"].map((x) => <option key={x}>{x}</option>)}
              </select>
              <input
                aria-label="Review finding"
                className="input"
                placeholder="Evidence or gap…"
                value={(db.notes[i] || [])[1] || ""}
                onChange={(e) => saveReviewNote(i, (db.notes[i] || [])[0] || "Unverified", e.target.value)}
              />
            </div>
          </Card>
        );
      })}
    </div>
  );
}
