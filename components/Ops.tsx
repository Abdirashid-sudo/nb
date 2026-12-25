"use client";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { can } from "@/lib/auth";
import { locationAddress, type AccountStatus, type Client, type ClientEventAction, type Role, type StaffMember } from "@/lib/types";
import { DEALS, STAFF, TESTS, WINTER_EXAMPLE, money, sum } from "@/lib/seed";
import { Avatar, Badge, Card, EmptyState, SectionHeader, StatusBadge } from "./ui";
import { ReadinessEditor } from "./Driver";
import { ClientDetailsFields, StaffDetailsFields } from "./AccountFields";
import { Modal } from "./AdminDialogs";
import {
  EMPTY_CLIENT_DETAILS,
  EMPTY_STAFF_DETAILS,
  US_STATES,
  clientDetailsError,
  normalizeClientDetails,
  normalizeStaffDetails,
  staffDetailsError,
  type ClientDetails,
  type StaffDetails,
} from "@/lib/account-fields";

const OPEN_FINANCIAL_STATUSES = ["Unassigned", "Assigned", "In transit", "Pending review"];

export function Financials() {
  const { db, role, driverIdx, serverMode } = useStore();
  const [clientFilter, setClientFilter] = useState<string>("all");
  const [periodStart, setPeriodStart] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
  });
  const [periodEnd, setPeriodEnd] = useState(() => new Date().toISOString().slice(0, 10));
  if (!can(role, "financials", db.financial))
    return <Card><h2 className="section-title">Not authorized</h2><p className="section-sub">Order values are restricted to Admin, or Manager when enabled.</p></Card>;
  const isDriver = role === "Driver";
  // Server mode returns the driver's 70% share as the value already.
  const share = isDriver && !serverMode ? 0.7 : 1;
  const allOrders = isDriver ? db.orders.filter((o) => o.driver === driverIdx) : db.orders;
  // Drafts and cancellations never contribute to financial totals.
  const submitted = allOrders.filter((o) => o.status !== "Draft" && o.status !== "Cancelled");
  const inPeriod = (createdAt?: string) => {
    if (!createdAt) return true;
    const date = createdAt.slice(0, 10);
    return date >= periodStart && date <= periodEnd;
  };
  const scoped = submitted
    .filter((o) => clientFilter === "all" || o.account === Number(clientFilter))
    .filter((o) => inPeriod(o.createdAt));
  const open = scoped.filter((o) => OPEN_FINANCIAL_STATUSES.includes(o.status));
  const done = scoped.filter((o) => o.status === "Delivered");
  const eligible = [...open, ...done];
  const unassigned = open.filter((o) => o.status === "Unassigned").length;
  const average = eligible.length ? sum(eligible, (o) => o.value) / eligible.length : 0;
  return (
    <div className="grid gap-4">
      <Card>
        <SectionHeader
          eyebrow="Reporting period"
          title="Financial dashboard"
          sub="Reconciles submitted orders for the selected client and period."
        />
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <label className="grid gap-1.5 text-sm font-semibold">Client
            <select className="input" value={clientFilter} onChange={(e) => setClientFilter(e.target.value)}>
              <option value="all">All clients</option>
              {db.clients.map((client, index) => (
                <option key={client.id ?? client.name} value={index}>{client.name}</option>
              ))}
            </select>
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">Period start
            <input className="input" type="date" value={periodStart} onChange={(e) => setPeriodStart(e.target.value)} />
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">Period end
            <input className="input" type="date" value={periodEnd} onChange={(e) => setPeriodEnd(e.target.value)} />
          </label>
        </div>
        <details className="mt-3 rounded-xl bg-sand p-3 text-[12.5px] text-muted">
          <summary className="cursor-pointer font-bold text-ink">Documented calculation rules</summary>
          <ul className="mt-2 list-disc space-y-1 pl-4">
            <li><b className="text-ink">Date basis:</b> the order submission date (createdAt) falls within the selected period; legacy rows without a timestamp are included.</li>
            <li><b className="text-ink">Eligible orders:</b> submitted orders only — drafts and cancellations are excluded.</li>
            <li><b className="text-ink">Open Value:</b> Unassigned, Assigned, In transit and Pending review orders. Unassigned orders are included; assigning a driver does not move value.</li>
            <li><b className="text-ink">Delivered Value:</b> the fee moves here exactly once when status becomes Delivered.</li>
            <li><b className="text-ink">Average value per stop:</b> total eligible order value ÷ eligible order count ({eligible.length} orders).</li>
          </ul>
        </details>
      </Card>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ["Open value", money(sum(open, (o) => o.value) * share), `${open.length} stops · ${unassigned} unassigned`],
          ["Delivered value", money(sum(done, (o) => o.value) * share), `${done.length} stops`],
          ["Avg / stop", money(average * share), `${eligible.length} eligible orders`],
          ["Unassigned", String(unassigned), "Included in Open value"],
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
          <SectionHeader eyebrow="Ledger" title={isDriver ? "Driver earnings & mileage" : "Eligible order values"} sub="Drafts and cancellations excluded · customized prices locked at submission" />
        </div>
        <div className="divide-y divide-ink/[0.07]">
          {scoped.map((o) => (
            <div key={o.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-bold">NB-{o.id} · {o.to}</div>
                <div className="text-[12.5px] text-muted">
                  {isDriver ? `${o.mi} route miles` : o.cargo}
                  {o.createdAt ? ` · ${o.createdAt.slice(0, 10)}` : ""}
                </div>
              </div>
              <StatusBadge status={o.status} />
              <span className="tnum w-20 text-right text-sm font-bold">{money(o.value * share)}</span>
            </div>
          ))}
          {scoped.length === 0 && <div className="p-4"><EmptyState title="No orders" body="No submitted orders match the selected client and period." /></div>}
        </div>
      </Card>
    </div>
  );
}

export function Administration({
  onAddClient,
  onOpenClientManagement,
}: {
  onAddClient?: () => void;
  onOpenClientManagement?: () => void;
} = {}) {
  const {
    db, role, setDriverOnline, setFinancial, setReminderInterval,
    setClientStatus, updateClientDetails, setProfileStatus,
    addStaffMember, updateStaffMember, inviteClientUser, updateClientUser, sendPasswordReset,
  } = useStore();
  const [editing, setEditing] = useState<number | null>(null);
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);
  const [editingClient, setEditingClient] = useState<number | null>(null);
  const [editingClientUser, setEditingClientUser] = useState<StaffMember | null>(null);
  const [managingOrg, setManagingOrg] = useState<number | null>(null);
  const [statusDialog, setStatusDialog] = useState<{
    index: number;
    status: AccountStatus;
    title: string;
    sub: string;
    confirm: string;
    requireReason: boolean;
  } | null>(null);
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
  const clientStatusOf = (c: (typeof db.clients)[number]) =>
    c.status ?? (c.active ? "active" : "pending");
  const orgRows = db.clients.map((c, i) => ({ c, i }));
  const pendingOrgRows = orgRows.filter(({ c }) => clientStatusOf(c) === "pending");
  const suspendedOrgRows = orgRows.filter(({ c }) => clientStatusOf(c) === "suspended");
  const deactivatedOrgRows = orgRows.filter(({ c }) => clientStatusOf(c) === "deactivated");
  const pendingOrgs = db.clients.filter((c) => clientStatusOf(c) === "pending");
  const activeOrgs = db.clients.filter((c) => clientStatusOf(c) === "active");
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
      {(role === "Admin" || can(role, "approve-organizations")) && (
        <>
          {role === "Admin" && <StaffInviteForm />}
          {role === "Admin" && <ClientUserInviteForm organizations={db.clients} />}
          <Card>
            <SectionHeader
              eyebrow="Client organizations"
              title="Registration approvals"
              sub="Approve, reject, suspend or reactivate an organization. Every decision records who acted and why."
              action={
                <div className="flex flex-wrap gap-2">
                  {onAddClient && <button className="btn btn-sm" onClick={onAddClient}>+ Add organization</button>}
                  {onOpenClientManagement && <button className="btn btn-sm" onClick={onOpenClientManagement}>Manage clients</button>}
                </div>
              }
            />

            <div className="mt-3 grid gap-2.5">
              {pendingOrgRows.map(({ c, i }) => (
                <div key={c.id ?? c.name} className="flex flex-wrap items-center gap-2 rounded-xl border border-ink/10 p-3 text-sm">
                  <OrgIdentity client={c} />
                  <button
                    className="btn btn-sm btn-primary"
                    onClick={() => setStatusDialog({
                      index: i, status: "active",
                      title: `Approve ${c.name}`,
                      sub: "This account becomes active and its users can sign in.",
                      confirm: "Approve", requireReason: false,
                    })}
                  >
                    Approve
                  </button>
                  <button
                    className="btn btn-sm"
                    onClick={() => setStatusDialog({
                      index: i, status: "deactivated",
                      title: `Reject ${c.name}`,
                      sub: "Record why this registration is being rejected.",
                      confirm: "Reject", requireReason: true,
                    })}
                  >
                    Reject
                  </button>
                </div>
              ))}
              {pendingOrgRows.length === 0 && (
                <p className="rounded-xl border border-dashed border-ink/20 p-4 text-center text-sm text-muted">No organizations pending review.</p>
              )}
            </div>

            {activeOrgs.length > 0 && (
              <div className="mt-4 border-t border-ink/[0.07] pt-3">
                <div className="label">Active organizations</div>
                <div className="mt-2 grid gap-2">
                  {orgRows.filter(({ c }) => clientStatusOf(c) === "active").map(({ c, i }) => (
                    <div key={c.id ?? c.name} className="flex flex-wrap items-center gap-2 rounded-xl bg-sand px-3 py-2 text-[13px]">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate font-semibold">{c.name}</span>
                          <Badge tone="green">active</Badge>
                          <span className="shrink-0 text-muted">
                            {clientUsers.filter((u) => u.organizationId === c.id).length} users
                          </span>
                        </div>
                        <OrgAudit client={c} />
                      </div>
                      <button className="btn btn-sm" onClick={() => setManagingOrg(i)}>Locations</button>
                      <button className="btn btn-sm" onClick={() => setEditingClient(i)}>Edit</button>
                      <button
                        className="btn btn-sm"
                        onClick={() => setStatusDialog({
                          index: i, status: "suspended",
                          title: `Suspend ${c.name}`,
                          sub: "Explain why this client is being suspended. Recorded for audit.",
                          confirm: "Suspend", requireReason: true,
                        })}
                      >
                        Suspend
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {suspendedOrgRows.length > 0 && (
              <div className="mt-4 border-t border-ink/[0.07] pt-3">
                <div className="label">Suspended organizations</div>
                <div className="mt-2 grid gap-2">
                  {suspendedOrgRows.map(({ c, i }) => (
                    <div key={c.id ?? c.name} className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-600/20 bg-amber-50 px-3 py-2 text-[13px]">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate font-semibold">{c.name}</span>
                          <Badge tone="amber">suspended</Badge>
                        </div>
                        <OrgAudit client={c} />
                      </div>
                      <button
                        className="btn btn-sm"
                        onClick={() => setStatusDialog({
                          index: i, status: "active",
                          title: `Reactivate ${c.name}`,
                          sub: "Add a note explaining why access is being restored.",
                          confirm: "Reactivate", requireReason: true,
                        })}
                      >
                        Reactivate
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {deactivatedOrgRows.length > 0 && (
              <div className="mt-4 border-t border-ink/[0.07] pt-3">
                <div className="label">Disapproved / deactivated organizations</div>
                <div className="mt-2 grid gap-2">
                  {deactivatedOrgRows.map(({ c, i }) => {
                    const lastRemoval = [...(c.events ?? [])]
                      .reverse()
                      .find((e) => e.action === "rejected" || e.action === "deactivated");
                    const reactivate = lastRemoval?.action !== "deactivated";
                    return (
                      <div key={c.id ?? c.name} className="flex flex-wrap items-center gap-2 rounded-xl border border-red-600/15 bg-red-50/60 px-3 py-2 text-[13px]">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="truncate font-semibold">{c.name}</span>
                            <Badge tone="red">{reactivate ? "disapproved" : "deactivated"}</Badge>
                          </div>
                          <OrgAudit client={c} />
                        </div>
                        <button
                          className="btn btn-sm btn-primary"
                          onClick={() => setStatusDialog({
                            index: i, status: "active",
                            title: `${reactivate ? "Reactivate" : "Reapprove"} ${c.name}`,
                            sub: "Add a comment explaining why this organization is approved now.",
                            confirm: reactivate ? "Reactivate" : "Reapprove", requireReason: true,
                          })}
                        >
                          {reactivate ? "Reactivate" : "Reapprove"}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </Card>
          <EmailDelivery />
          {role === "Admin" && (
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
                  <button className="btn btn-sm" onClick={() => { void sendPasswordReset(m.email); }}>
                    Reset password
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
          )}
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
          {role === "Admin" && (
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
                    <button className="btn btn-sm" onClick={() => setEditingClientUser(m)}>
                      Edit
                    </button>
                    <button className="btn btn-sm" onClick={() => { void sendPasswordReset(m.email); }}>
                      Reset password
                    </button>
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
          )}
          {statusDialog && (
            <StatusReasonDialog
              title={statusDialog.title}
              sub={statusDialog.sub}
              confirmLabel={statusDialog.confirm}
              requireReason={statusDialog.requireReason}
              onClose={() => setStatusDialog(null)}
              onSubmit={async (reason) => {
                const ok = await setClientStatus(statusDialog.index, statusDialog.status, reason);
                if (ok) setStatusDialog(null);
              }}
            />
          )}
          {editingClient !== null && db.clients[editingClient] && (
            <EditClientDialog
              client={db.clients[editingClient]}
              onClose={() => setEditingClient(null)}
              onSubmit={async (details) => {
                const ok = await updateClientDetails(editingClient, details);
                if (ok) setEditingClient(null);
              }}
            />
          )}
          {managingOrg !== null && db.clients[managingOrg] && (
            <ClientLocationsDialog
              index={managingOrg}
              clientKey={db.clients[managingOrg].id ?? String(db.clients[managingOrg].slot ?? managingOrg)}
              clientName={db.clients[managingOrg].name}
              onClose={() => setManagingOrg(null)}
            />
          )}
          {editingClientUser && (
            <EditClientUserDialog
              user={editingClientUser}
              onClose={() => setEditingClientUser(null)}
              onSubmit={async (role, status, displayName) => {
                const ok = await updateClientUser(editingClientUser.id, role, status, displayName);
                if (ok) setEditingClientUser(null);
              }}
            />
          )}
        </>
      )}
    </div>
  );
}

const CLIENT_EVENT_LABEL: Record<ClientEventAction, string> = {
  approved: "Approved",
  rejected: "Rejected",
  suspended: "Suspended",
  reactivated: "Reactivated",
  reapproved: "Reapproved",
  deactivated: "Deactivated",
  activated: "Activated",
  updated: "Details updated",
};

function OrgIdentity({ client }: { client: Client }) {
  return (
    <div className="min-w-0 flex-1">
      <div className="truncate font-bold">{client.name}</div>
      {client.accountNumber && <div className="truncate text-[12px] font-semibold text-pine-800 tnum">{client.accountNumber}</div>}
      <div className="truncate text-[12.5px] text-muted">
        {client.contactName || client.contact || client.registrationEmail || "No contact on file"}
        {client.contactPhone ? ` · ${client.contactPhone}` : ""}
      </div>
      {(client.contactEmail || client.registrationEmail) && (
        <div className="truncate text-[12px] text-muted">{client.contactEmail || client.registrationEmail}</div>
      )}
      {client.companyAddress && <div className="truncate text-[12px] text-muted">{client.companyAddress}</div>}
      {client.registrationNote && <div className="truncate text-[12px] text-muted">{client.registrationNote}</div>}
    </div>
  );
}

function OrgAudit({ client }: { client: Client }) {
  const events = client.events ?? [];
  const latest = events.length ? events[events.length - 1] : undefined;
  if (!latest && !client.statusBy) return null;
  const action = latest ? CLIENT_EVENT_LABEL[latest.action] ?? latest.action : "Updated";
  const actor = latest?.actor || client.statusBy;
  const reason = latest?.reason || client.statusReason;
  const at = latest?.at || client.statusAt;
  const when = at ? new Date(at).toLocaleDateString() : "";
  return (
    <div className="mt-0.5 text-[11.5px] text-muted">
      {action}
      {actor ? ` by ${actor}` : ""}
      {when ? ` · ${when}` : ""}
      {reason ? ` — ${reason}` : ""}
    </div>
  );
}

function StatusReasonDialog({
  title,
  sub,
  confirmLabel,
  requireReason,
  onClose,
  onSubmit,
}: {
  title: string;
  sub: string;
  confirmLabel: string;
  requireReason: boolean;
  onClose: () => void;
  onSubmit: (reason: string) => Promise<void>;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <Modal title={title} sub={sub} onClose={onClose}>
      <form
        className="grid gap-3"
        onSubmit={async (event) => {
          event.preventDefault();
          setErr("");
          const trimmed = reason.trim();
          if (requireReason && !trimmed) {
            setErr("A reason is required for the audit record.");
            return;
          }
          setBusy(true);
          await onSubmit(trimmed);
          setBusy(false);
        }}
      >
        <label className="grid gap-1.5 text-sm font-semibold">
          {requireReason ? "Reason / notes" : "Notes (optional)"}
          <textarea
            className="input min-h-[96px]"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Recorded with your name and the date for the audit trail."
          />
        </label>
        {err && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700 ring-1 ring-red-600/20">{err}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy}>
            {busy ? "Saving…" : confirmLabel}
          </button>
        </div>
      </form>
    </Modal>
  );
}

const CLIENT_USER_ROLES: Role[] = ["Account Manager", "Account Supervisor", "Operational User"];
const CLIENT_USER_STATUSES: AccountStatus[] = ["active", "pending", "suspended", "deactivated"];

function EditClientUserDialog({
  user,
  onClose,
  onSubmit,
}: {
  user: StaffMember;
  onClose: () => void;
  onSubmit: (role: Role, status: AccountStatus, displayName: string) => Promise<void>;
}) {
  const [displayName, setDisplayName] = useState(user.displayName ?? "");
  const [role, setRole] = useState<Role>(
    CLIENT_USER_ROLES.includes(user.role) ? user.role : "Operational User"
  );
  const [status, setStatus] = useState<AccountStatus>(user.status);
  const [busy, setBusy] = useState(false);
  return (
    <Modal title="Edit organization user" sub={user.email} onClose={onClose}>
      <form
        className="grid gap-3"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          await onSubmit(role, status, displayName.trim());
          setBusy(false);
        }}
      >
        <label className="grid gap-1.5 text-sm font-semibold">Display name
          <input className="input" value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="Name shown in the workspace" />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1.5 text-sm font-semibold">Role
            <select className="input" value={role} onChange={(event) => setRole(event.target.value as Role)}>
              {CLIENT_USER_ROLES.map((option) => <option key={option} value={option}>{option}</option>)}
            </select>
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">Status
            <select className="input" value={status} onChange={(event) => setStatus(event.target.value as AccountStatus)}>
              {CLIENT_USER_STATUSES.map((option) => <option key={option} value={option}>{option}</option>)}
            </select>
          </label>
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy}>
            {busy ? "Saving…" : "Save changes"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function EditClientDialog({
  client,
  onClose,
  onSubmit,
}: {
  client: Client;
  onClose: () => void;
  onSubmit: (details: ClientDetails) => Promise<void>;
}) {
  const contactName = client.contactName ?? client.contact ?? "";
  const nameParts = contactName.trim().split(/\s+/).filter(Boolean);
  const [form, setForm] = useState<ClientDetails>({
    ...EMPTY_CLIENT_DETAILS,
    name: client.name,
    firstName: client.firstName ?? nameParts[0] ?? "",
    lastName: client.lastName ?? (nameParts.length > 1 ? nameParts.slice(1).join(" ") : ""),
    gender: client.gender ?? "",
    companyAddress: client.companyAddress ?? "",
    phone: client.phone ?? "",
    contactName,
    contactPhone: client.contactPhone ?? "",
    contactEmail: client.contactEmail ?? client.registrationEmail ?? "",
    companyIdentifier: client.companyIdentifier ?? "",
    taxId: client.taxId ?? "",
    billingContactName: client.billingContactName ?? "",
    billingContactEmail: client.billingContactEmail ?? "",
    billingContactPhone: client.billingContactPhone ?? "",
  });
  const { inviteClientUser, role } = useStore();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteName, setInviteName] = useState("");
  const [inviteRole, setInviteRole] = useState<Role>("Operational User");
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteMsg, setInviteMsg] = useState("");
  const update = (patch: Partial<ClientDetails>) => setForm((current) => ({ ...current, ...patch }));
  return (
    <Modal title="Edit organization" sub="Update registration details and add organization users. Changes are recorded in the audit log." onClose={onClose}>
      <form
        className="grid gap-3"
        onSubmit={async (event) => {
          event.preventDefault();
          setErr("");
          const details = normalizeClientDetails(form);
          const invalid = clientDetailsError(details);
          if (invalid) {
            setErr(invalid);
            return;
          }
          setBusy(true);
          await onSubmit(details);
          setBusy(false);
        }}
      >
        <ClientDetailsFields value={form} onChange={update} />

        <fieldset className="grid gap-3 rounded-xl border border-ink/10 bg-white/60 p-3">
          <legend className="label px-1">Contract record</legend>
          <label className="grid gap-1.5 text-sm font-semibold">Client account number
            <input className="input tnum" value={client.accountNumber ?? "Generated on save"} readOnly disabled />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1.5 text-sm font-semibold">Client-provided identifier
              <input className="input" value={form.companyIdentifier ?? ""} onChange={(e) => update({ companyIdentifier: e.target.value })} placeholder="Their company/team number" />
            </label>
            <label className="grid gap-1.5 text-sm font-semibold">Tax ID number
              <input className="input" value={form.taxId ?? ""} onChange={(e) => update({ taxId: e.target.value })} placeholder="EIN / Tax ID" autoComplete="off" />
            </label>
          </div>
          <div className="text-[12px] font-bold uppercase tracking-wider text-muted">Billing contact</div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1.5 text-sm font-semibold">Name
              <input className="input" value={form.billingContactName ?? ""} onChange={(e) => update({ billingContactName: e.target.value })} placeholder="Billing contact" />
            </label>
            <label className="grid gap-1.5 text-sm font-semibold">Phone
              <input className="input" type="tel" value={form.billingContactPhone ?? ""} onChange={(e) => update({ billingContactPhone: e.target.value })} placeholder="(555) 555-5555" />
            </label>
            <label className="grid gap-1.5 text-sm font-semibold sm:col-span-2">Email
              <input className="input" type="email" value={form.billingContactEmail ?? ""} onChange={(e) => update({ billingContactEmail: e.target.value })} placeholder="billing@facility.org" />
            </label>
          </div>
        </fieldset>

        {err && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700 ring-1 ring-red-600/20">{err}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy}>
            {busy ? "Saving…" : "Save changes"}
          </button>
        </div>
      </form>
      {client.id && can(role, "manage-staff") && (
        <div className="mt-4 border-t border-ink/[0.07] pt-4">
          <div className="label">Add organization user</div>
          <p className="mt-1 text-[12.5px] text-muted">
            Invite a new client user by email and assign their role. No separate user record is required first.
          </p>
          <form
            className="mt-2 grid gap-2 sm:grid-cols-2"
            onSubmit={async (event) => {
              event.preventDefault();
              setInviteMsg("");
              setInviteBusy(true);
              const result = await inviteClientUser({
                email: inviteEmail.trim(),
                organizationId: client.id as string,
                role: inviteRole,
                displayName: inviteName.trim() || undefined,
              });
              setInviteBusy(false);
              if (result.ok) {
                setInviteMsg(result.emailSent
                  ? `Invitation sent to ${inviteEmail.trim()}. It appears as a pending invitation until accepted.`
                  : `Invitation created for ${inviteEmail.trim()}, but the email could not be sent.${result.emailError ? ` ${result.emailError}` : " Check the notification log."}`);
                setInviteEmail("");
                setInviteName("");
              }
            }}
          >
            <label className="grid gap-1 text-[12px] font-semibold">Work email
              <input className="input !min-h-[38px] text-[13px]" type="email" required value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} placeholder="name@client.org" />
            </label>
            <label className="grid gap-1 text-[12px] font-semibold">Display name
              <input className="input !min-h-[38px] text-[13px]" value={inviteName} onChange={(e) => setInviteName(e.target.value)} placeholder="e.g. Alex Morgan" />
            </label>
            <label className="grid gap-1 text-[12px] font-semibold">Role
              <select className="input !min-h-[38px] text-[13px]" value={inviteRole} onChange={(e) => setInviteRole(e.target.value as Role)}>
                {CLIENT_USER_ROLES.map((option) => <option key={option} value={option}>{option}</option>)}
              </select>
            </label>
            <div className="flex items-end">
              <button className="btn btn-sm btn-primary w-full" type="submit" disabled={inviteBusy}>
                {inviteBusy ? "Inviting…" : "Invite user"}
              </button>
            </div>
            {inviteMsg && (
              <p role="status" className="text-[12px] font-medium text-emerald-800 sm:col-span-2">{inviteMsg}</p>
            )}
          </form>
        </div>
      )}
    </Modal>
  );
}


function EmailDelivery() {
  const { db, retryEmailMessage } = useStore();
  const [filter, setFilter] = useState<"all" | "failed" | "password_reset">("all");
  const allMessages = db.emailMessages ?? [];
  const messages = allMessages
    .filter((message) => filter === "all"
      ? true
      : filter === "failed"
        ? message.status === "failed" || message.status === "skipped" || message.status === "queued"
        : message.purpose === "password_reset")
    .slice(0, 40);
  const [busyId, setBusyId] = useState<string | null>(null);
  return (
    <Card>
      <SectionHeader
        eyebrow="Notifications"
        title="Email delivery"
        sub="Recipient, event, time and latest delivery status for every account email. Failed or skipped messages can be retried."
        action={
          <div className="flex gap-1.5">
            {([["all", "All"], ["failed", "Needs retry"], ["password_reset", "Password resets"]] as const).map(([value, label]) => (
              <button
                key={value}
                type="button"
                className={`btn btn-sm ${filter === value ? "btn-primary" : ""}`}
                onClick={() => setFilter(value)}
              >
                {label}
              </button>
            ))}
          </div>
        }
      />
      <div className="mt-3 grid gap-2">
        {messages.map((message) => (
          <div key={message.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-ink/10 p-3 text-[12.5px]">
            <div className="min-w-0 flex-1">
              <div className="truncate font-semibold">{message.subject}</div>
              <div className="truncate text-muted">
                {message.purpose} · {message.channel || "email"} → {message.recipient} · {message.attempts} attempt{message.attempts === 1 ? "" : "s"}
                {message.createdAt ? ` · ${new Date(message.createdAt).toLocaleString()}` : ""}
              </div>
              {message.sentAt && <div className="truncate text-emerald-700">Sent {new Date(message.sentAt).toLocaleString()}</div>}
              {message.deliveredAt && <div className="truncate text-emerald-700">Confirmed delivery {new Date(message.deliveredAt).toLocaleString()}</div>}
              {message.error && <div className="truncate text-red-700">{message.error}</div>}
            </div>
            <Badge tone={message.status === "success" || message.status === "delivered" ? "green" : message.status === "failed" ? "red" : message.status === "skipped" ? "amber" : "gray"}>
              {message.status === "success" ? "sent" : message.status === "delivered" ? "delivered" : message.status}
            </Badge>
            {(message.status === "failed" || message.status === "skipped" || message.status === "queued") && (
              <button
                className="btn btn-sm"
                disabled={busyId === message.id}
                onClick={async () => {
                  setBusyId(message.id);
                  await retryEmailMessage(message.id);
                  setBusyId(null);
                }}
              >
                {busyId === message.id ? "Retrying…" : "Retry"}
              </button>
            )}
          </div>
        ))}
        {messages.length === 0 && (
          <p className="rounded-xl border border-dashed border-ink/20 p-3 text-center text-[12.5px] text-muted">
            No email activity yet.
          </p>
        )}
      </div>
    </Card>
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
              : `Account created for ${email.trim()}, but the invitation email could not be sent.${result.emailError ? ` ${result.emailError}` : " Check the email configuration."}`);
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

function ClientUserInviteForm({ organizations }: { organizations: { id?: string; name: string; status?: AccountStatus; active?: boolean }[] }) {
  const { inviteClientUser } = useStore();
  const withIds = organizations.filter((o): o is { id: string; name: string } => {
    if (!o.id) return false;
    const status = o.status ?? (o.active ? "active" : "pending");
    return status === "active" || status === "pending";
  });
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
              : `Account created for ${email.trim()}, but the invitation email could not be sent.${result.emailError ? ` ${result.emailError}` : " Check the email configuration."}`);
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

function ClientLocationsDialog({
  index,
  clientKey,
  clientName,
  onClose,
}: {
  index: number;
  clientKey: string;
  clientName: string;
  onClose: () => void;
}) {
  const { db, saveClientLocation, saveClientDepartment } = useStore();
  const locations = (db.clientLocations ?? []).filter((location) => location.clientId === clientKey);
  const departments = (db.clientDepartments ?? []).filter((department) => department.clientId === clientKey);
  const [loc, setLoc] = useState({
    id: "",
    name: "",
    label: "",
    street: "",
    suite: "",
    city: "",
    state: "",
    zip: "",
    address: "",
    phone: "",
    contact: "",
    notes: "",
  });
  const [dept, setDept] = useState({ id: "", name: "", contactName: "", contactEmail: "", phone: "", notes: "" });
  const [busy, setBusy] = useState(false);

  return (
    <Modal title="Locations & departments" sub={clientName} onClose={onClose}>
      <div className="grid gap-4">
        <section className="grid gap-2">
          <div className="label">Locations</div>
          {locations.map((location) => (
            <div key={location.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-ink/10 p-2.5 text-[12.5px]">
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">{location.name}</div>
                <div className="truncate text-muted">{locationAddress(location) || "No address"}{location.label ? ` · ${location.label}` : ""}{location.contact ? ` · ${location.contact}` : ""}{location.phone ? ` · ${location.phone}` : ""}</div>
              </div>
              <Badge tone={location.active ? "green" : "red"}>{location.active ? "active" : "inactive"}</Badge>
              <button className="btn btn-sm" onClick={() => setLoc({ id: location.id, name: location.name, label: location.label ?? "", street: location.street ?? "", suite: location.suite ?? "", city: location.city ?? "", state: location.state ?? "", zip: location.zip ?? "", address: location.address ?? "", phone: location.phone ?? "", contact: location.contact ?? "", notes: location.notes ?? "" })}>Edit</button>
              <button
                className="btn btn-sm"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  await saveClientLocation(index, { id: location.id, name: location.name, label: location.label, street: location.street, suite: location.suite, city: location.city, state: location.state, zip: location.zip, address: location.address, phone: location.phone, contact: location.contact, notes: location.notes, active: !location.active });
                  setBusy(false);
                }}
              >
                {location.active ? "Deactivate" : "Activate"}
              </button>
            </div>
          ))}
          {locations.length === 0 && <p className="text-[12.5px] text-muted">No locations yet.</p>}
          <form
            className="grid gap-2 rounded-xl bg-sand/60 p-3"
            onSubmit={async (event) => {
              event.preventDefault();
              if (!loc.name.trim()) return;
              setBusy(true);
              const ok = await saveClientLocation(index, { ...loc, id: loc.id || undefined, active: true });
              setBusy(false);
              if (ok) setLoc({ id: "", name: "", label: "", street: "", suite: "", city: "", state: "", zip: "", address: "", phone: "", contact: "", notes: "" });
            }}
          >
            <div className="grid gap-2 sm:grid-cols-2">
              <input className="input !min-h-[38px] text-[13px]" required placeholder="Site / location name" value={loc.name} onChange={(e) => setLoc({ ...loc, name: e.target.value })} />
              <input className="input !min-h-[38px] text-[13px]" placeholder="Address label (e.g. Receiving)" value={loc.label} onChange={(e) => setLoc({ ...loc, label: e.target.value })} />
              <input className="input !min-h-[38px] text-[13px] sm:col-span-2" required placeholder="Street address" value={loc.street} onChange={(e) => setLoc({ ...loc, street: e.target.value })} />
              <input className="input !min-h-[38px] text-[13px]" placeholder="Suite / building" value={loc.suite} onChange={(e) => setLoc({ ...loc, suite: e.target.value })} />
              <input className="input !min-h-[38px] text-[13px]" required placeholder="City" value={loc.city} onChange={(e) => setLoc({ ...loc, city: e.target.value })} />
              <select className="input !min-h-[38px] text-[13px]" required value={loc.state} onChange={(e) => setLoc({ ...loc, state: e.target.value })}>
                <option value="">Select a state</option>
                {US_STATES.map((state) => <option key={state.code} value={state.code}>{state.name}</option>)}
              </select>
              <input className="input !min-h-[38px] text-[13px]" required placeholder="ZIP code" value={loc.zip} onChange={(e) => setLoc({ ...loc, zip: e.target.value })} />
              <input className="input !min-h-[38px] text-[13px]" placeholder="Contact" value={loc.contact} onChange={(e) => setLoc({ ...loc, contact: e.target.value })} />
              <input className="input !min-h-[38px] text-[13px]" placeholder="Phone" value={loc.phone} onChange={(e) => setLoc({ ...loc, phone: e.target.value })} />
            </div>
            <button className="btn btn-sm" type="submit" disabled={busy}>{loc.id ? "Save location" : "+ Add location"}</button>
          </form>
        </section>

        <section className="grid gap-2 border-t border-ink/[0.07] pt-3">
          <div className="label">Departments</div>
          {departments.map((department) => (
            <div key={department.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-ink/10 p-2.5 text-[12.5px]">
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">{department.name}</div>
                <div className="truncate text-muted">{[department.contactName, department.contactEmail, department.phone].filter(Boolean).join(" · ") || "No details"}</div>
              </div>
              <Badge tone={department.active ? "green" : "red"}>{department.active ? "active" : "inactive"}</Badge>
              <button className="btn btn-sm" onClick={() => setDept({ id: department.id, name: department.name, contactName: department.contactName ?? "", contactEmail: department.contactEmail ?? "", phone: department.phone ?? "", notes: department.notes ?? "" })}>Edit</button>
              <button
                className="btn btn-sm"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  await saveClientDepartment(index, { id: department.id, name: department.name, contactName: department.contactName, contactEmail: department.contactEmail, phone: department.phone, notes: department.notes, active: !department.active });
                  setBusy(false);
                }}
              >
                {department.active ? "Deactivate" : "Activate"}
              </button>
            </div>
          ))}
          {departments.length === 0 && <p className="text-[12.5px] text-muted">No departments yet.</p>}
          <form
            className="grid gap-2 rounded-xl bg-sand/60 p-3"
            onSubmit={async (event) => {
              event.preventDefault();
              if (!dept.name.trim()) return;
              setBusy(true);
              const ok = await saveClientDepartment(index, { id: dept.id || undefined, name: dept.name, contactName: dept.contactName, contactEmail: dept.contactEmail, phone: dept.phone, notes: dept.notes, active: true });
              setBusy(false);
              if (ok) setDept({ id: "", name: "", contactName: "", contactEmail: "", phone: "", notes: "" });
            }}
          >
            <div className="grid gap-2 sm:grid-cols-2">
              <input className="input !min-h-[38px] text-[13px]" required placeholder="Department name" value={dept.name} onChange={(e) => setDept({ ...dept, name: e.target.value })} />
              <input className="input !min-h-[38px] text-[13px]" placeholder="Contact name" value={dept.contactName} onChange={(e) => setDept({ ...dept, contactName: e.target.value })} />
              <input className="input !min-h-[38px] text-[13px]" type="email" placeholder="Contact email" value={dept.contactEmail} onChange={(e) => setDept({ ...dept, contactEmail: e.target.value })} />
              <input className="input !min-h-[38px] text-[13px]" placeholder="Phone" value={dept.phone} onChange={(e) => setDept({ ...dept, phone: e.target.value })} />
            </div>
            <button className="btn btn-sm" type="submit" disabled={busy}>{dept.id ? "Save department" : "+ Add department"}</button>
          </form>
        </section>
      </div>
    </Modal>
  );
}
