"use client";
import { useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { can } from "@/lib/auth";
import { locationAddress, type AccountStatus, type Client, type ClientLocation, type Role, type StaffMember } from "@/lib/types";
import { US_STATES } from "@/lib/account-fields";
import { Badge, Card, EmptyState, SectionHeader } from "./ui";
import { ContractDocuments } from "./AdminDialogs";
import { EditClientDialog } from "./Ops";

const CLIENT_USER_ROLES: Role[] = ["Account Manager", "Account Supervisor", "Operational User"];
const CLIENT_USER_STATUSES: AccountStatus[] = ["active", "pending", "suspended", "deactivated"];

const statusTone = (status: AccountStatus) =>
  status === "active" ? "green" : status === "pending" ? "amber" : "red";

function clientStatusOf(client: Client): AccountStatus {
  return client.status ?? (client.active ? "active" : "pending");
}

function addressDraftFrom(location?: ClientLocation) {
  return {
    id: location?.id ?? "",
    name: location?.name ?? "",
    label: location?.label ?? "",
    street: location?.street ?? "",
    suite: location?.suite ?? "",
    city: location?.city ?? "",
    state: location?.state ?? "",
    zip: location?.zip ?? "",
    address: location?.address ?? "",
    contact: location?.contact ?? "",
    phone: location?.phone ?? "",
    notes: location?.notes ?? "",
    active: location?.active ?? true,
  };
}

export function ClientManagement({ onAddClient }: { onAddClient?: () => void } = {}) {
  const {
    db,
    role,
    setProfileStatus,
    updateClientDetails,
    inviteClientUser,
    updateClientUser,
    saveClientLocation,
    sendPasswordReset,
  } = useStore();
  const [search, setSearch] = useState("");
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [editingDetails, setEditingDetails] = useState(false);
  const [locationDraft, setLocationDraft] = useState(addressDraftFrom());
  const [editingLocation, setEditingLocation] = useState(false);
  const [busy, setBusy] = useState(false);

  const clientUsers = useMemo<StaffMember[]>(() => {
    const profileClients = (db.staff ?? []).filter((member) => member.accountType === "client");
    if (profileClients.length > 0) return profileClients;
    return (db.orgUsers ?? []).map((user) => ({
      id: user.id,
      email: user.email,
      role: user.role,
      accountType: "client" as const,
      status: user.status,
      organizationId: user.organizationId ?? null,
      displayName: user.displayName,
    }));
  }, [db.orgUsers, db.staff]);

  if (!can(role, "admin"))
    return <Card><h2 className="section-title">Not authorized</h2><p className="section-sub">Client management is restricted to Manager and Admin.</p></Card>;

  const query = search.trim().toLowerCase();
  const filteredClients = db.clients
    .map((client, index) => ({ client, index }))
    .filter(({ client }) => {
      if (!query) return true;
      return [
        client.name,
        client.accountNumber,
        client.contactName,
        client.contactEmail,
        client.registrationEmail,
        client.companyIdentifier,
      ]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(query));
    });

  const selectedEntry = db.clients
    .map((client, index) => ({ client, index }))
    .find(({ client, index }) => (client.id ?? String(client.slot ?? index)) === selectedKey);
  const selected = selectedEntry?.client ?? null;
  const selectedIndex = selectedEntry?.index ?? -1;
  const selectedKeyValue = selected ? selected.id ?? String(selected.slot ?? selectedIndex) : "";
  const locations = selected
    ? (db.clientLocations ?? []).filter((location) => location.clientId === selectedKeyValue)
    : [];
  const users = selected
    ? clientUsers.filter((user) => user.organizationId === selected.id || (selected.slot !== undefined && user.organizationId === String(selected.slot)))
    : [];
  const canInvite = role === "Admin";

  const resetLocationDraft = () => {
    setLocationDraft(addressDraftFrom());
    setEditingLocation(false);
  };

  if (selected && selectedEntry) {
    return (
      <div className="grid gap-4">
        <Card>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <button className="btn btn-sm mb-2" onClick={() => { setSelectedKey(null); resetLocationDraft(); }}>
                ← All clients
              </button>
              <div className="label">Client Management</div>
              <h2 className="mt-0.5 text-[22px] font-bold tracking-tight">{selected.name}</h2>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-[13px] text-muted">
                {selected.accountNumber && <span className="tnum font-bold text-pine-800">{selected.accountNumber}</span>}
                <Badge tone={statusTone(clientStatusOf(selected))}>{clientStatusOf(selected)}</Badge>
                <span>{Object.keys(selected.rates).length} contracted services</span>
                <span>{db.orders.filter((order) => order.account === selectedIndex).length} orders</span>
              </div>
            </div>
            <button className="btn btn-sm" onClick={() => setEditingDetails(true)}>Edit organization details</button>
          </div>
          <dl className="mt-4 grid gap-2 rounded-xl bg-sand p-3.5 text-[13px] sm:grid-cols-2">
            <div><dt className="text-[11px] font-bold uppercase tracking-wider text-muted">Primary contact</dt><dd className="font-semibold">{selected.contactName || selected.contact || "—"}</dd></div>
            <div><dt className="text-[11px] font-bold uppercase tracking-wider text-muted">Contact email</dt><dd>{selected.contactEmail || selected.registrationEmail || "—"}</dd></div>
            <div><dt className="text-[11px] font-bold uppercase tracking-wider text-muted">Contact phone</dt><dd>{selected.contactPhone || selected.phone || "—"}</dd></div>
            <div><dt className="text-[11px] font-bold uppercase tracking-wider text-muted">Company address</dt><dd>{selected.companyAddress || "—"}</dd></div>
            <div><dt className="text-[11px] font-bold uppercase tracking-wider text-muted">Billing contact</dt><dd>{selected.billingContactName || "—"}</dd></div>
            <div><dt className="text-[11px] font-bold uppercase tracking-wider text-muted">Billing email</dt><dd>{selected.billingContactEmail || "—"}</dd></div>
            {selected.companyIdentifier && <div><dt className="text-[11px] font-bold uppercase tracking-wider text-muted">Client identifier</dt><dd>{selected.companyIdentifier}</dd></div>}
            {selected.taxId && <div><dt className="text-[11px] font-bold uppercase tracking-wider text-muted">Tax ID</dt><dd>{selected.taxId}</dd></div>}
          </dl>
        </Card>

        <Card>
          <SectionHeader
            eyebrow="Client users"
            title="Users & invitations"
            sub="Active, pending and suspended memberships for this client. Suspending removes access to the organization."
          />
          <div className="mt-3 grid gap-2">
            {users.map((user) => (
              <div key={user.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-ink/10 p-3 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-bold">{user.displayName || user.email}</div>
                  <div className="truncate text-[12.5px] text-muted">{user.role} · {user.email}</div>
                </div>
                <Badge tone={statusTone(user.status)}>{user.status === "pending" ? "pending invitation" : user.status}</Badge>
                <select
                  className="input !min-h-[36px] !w-auto text-[13px]"
                  value={user.role}
                  aria-label={`Role for ${user.email}`}
                  disabled={!canInvite}
                  onChange={(event) => {
                    void updateClientUser(user.id, event.target.value as Role, user.status, user.displayName ?? "");
                  }}
                >
                  {CLIENT_USER_ROLES.map((option) => <option key={option} value={option}>{option}</option>)}
                </select>
                <select
                  className="input !min-h-[36px] !w-auto text-[13px]"
                  value={user.status}
                  aria-label={`Status for ${user.email}`}
                  disabled={!canInvite}
                  onChange={(event) => { void setProfileStatus(user.id, event.target.value as AccountStatus); }}
                >
                  {CLIENT_USER_STATUSES.map((option) => <option key={option} value={option}>{option}</option>)}
                </select>
                <button
                  className="btn btn-sm"
                  disabled={!canInvite || busy}
                  onClick={async () => {
                    setBusy(true);
                    const restore = user.status === "suspended" || user.status === "deactivated";
                    const next: AccountStatus = restore ? "active" : "suspended";
                    await updateClientUser(user.id, user.role, next, user.displayName ?? "");
                    setBusy(false);
                  }}
                >
                  {user.status === "suspended" || user.status === "deactivated" ? "Restore" : "Suspend"}
                </button>
                <button
                  className="btn btn-sm"
                  disabled={!canInvite || busy}
                  onClick={async () => {
                    setBusy(true);
                    await inviteClientUser({
                      email: user.email,
                      organizationId: selected.id as string,
                      role: user.role,
                      displayName: user.displayName ?? undefined,
                    });
                    setBusy(false);
                  }}
                >
                  Resend invitation
                </button>
                <button
                  className="btn btn-sm"
                  disabled={busy}
                  onClick={() => { void sendPasswordReset(user.email); }}
                >
                  Reset password
                </button>
              </div>
            ))}
            {users.length === 0 && (
              <p className="rounded-xl border border-dashed border-ink/20 p-4 text-center text-[12.5px] text-muted">
                No users are attached to this client yet.
              </p>
            )}
          </div>
          {canInvite && selected.id && (
            <form
              className="mt-3 grid gap-3 rounded-xl bg-sand/60 p-3 sm:grid-cols-4"
              onSubmit={async (event) => {
                event.preventDefault();
                const form = event.currentTarget;
                const data = new FormData(form);
                setBusy(true);
                const result = await inviteClientUser({
                  email: String(data.get("invite-email") ?? "").trim(),
                  organizationId: selected.id as string,
                  role: String(data.get("invite-role") ?? "Operational User") as Role,
                  displayName: String(data.get("invite-name") ?? "").trim(),
                });
                setBusy(false);
                if (result.ok) {
                  form.reset();
                }
              }}
            >
              <div className="text-[12px] font-bold uppercase tracking-wider text-muted sm:col-span-4">Invite client user</div>
              <label className="grid gap-1 text-[12px] font-semibold">Work email
                <input name="invite-email" className="input !min-h-[38px] text-[13px]" type="email" required placeholder="name@client.org" />
              </label>
              <label className="grid gap-1 text-[12px] font-semibold">Display name
                <input name="invite-name" className="input !min-h-[38px] text-[13px]" placeholder="e.g. Alex Morgan" />
              </label>
              <label className="grid gap-1 text-[12px] font-semibold">Role
                <select name="invite-role" className="input !min-h-[38px] text-[13px]" defaultValue="Operational User">
                  {CLIENT_USER_ROLES.map((option) => <option key={option} value={option}>{option}</option>)}
                </select>
              </label>
              <div className="flex items-end">
                <button className="btn btn-primary w-full" type="submit" disabled={busy}>
                  {busy ? "Inviting…" : "Invite user"}
                </button>
              </div>
              <p className="text-[11.5px] text-muted sm:col-span-4">
                No separate user record is needed — an invitation email creates access and appears here as pending until accepted.
              </p>
            </form>
          )}
        </Card>

        <Card>
          <SectionHeader
            eyebrow="Locations"
            title="Saved locations & addresses"
            sub="One site can have several labeled addresses, such as Receiving and Outpatient Entrance."
          />
          <div className="mt-3 grid gap-2">
            {locations.map((location) => (
              <div key={location.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-ink/10 p-3 text-[12.5px]">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold">{location.name}{location.label ? ` · ${location.label}` : ""}</div>
                  <div className="truncate text-muted">{locationAddress(location) || "No address on file"}</div>
                  {(location.contact || location.phone) && (
                    <div className="truncate text-muted">{[location.contact, location.phone].filter(Boolean).join(" · ")}</div>
                  )}
                </div>
                <Badge tone={location.active ? "green" : "red"}>{location.active ? "active" : "inactive"}</Badge>
                <button
                  className="btn btn-sm"
                  onClick={() => {
                    setLocationDraft(addressDraftFrom(location));
                    setEditingLocation(true);
                  }}
                >
                  Edit
                </button>
                <button
                  className="btn btn-sm"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    await saveClientLocation(selectedIndex, {
                      ...addressDraftFrom(location),
                      active: !location.active,
                    });
                    setBusy(false);
                  }}
                >
                  {location.active ? "Deactivate" : "Activate"}
                </button>
              </div>
            ))}
            {locations.length === 0 && (
              <p className="rounded-xl border border-dashed border-ink/20 p-4 text-center text-[12.5px] text-muted">
                No locations saved yet. Add a site and its full address below.
              </p>
            )}
          </div>
          <form
            className="mt-3 grid gap-3 rounded-xl bg-sand/60 p-3"
            onSubmit={async (event) => {
              event.preventDefault();
              setBusy(true);
              const ok = await saveClientLocation(selectedIndex, {
                id: locationDraft.id || undefined,
                name: locationDraft.name,
                label: locationDraft.label,
                street: locationDraft.street,
                suite: locationDraft.suite,
                city: locationDraft.city,
                state: locationDraft.state,
                zip: locationDraft.zip,
                address: locationDraft.address,
                contact: locationDraft.contact,
                phone: locationDraft.phone,
                notes: locationDraft.notes,
                active: locationDraft.active,
              });
              setBusy(false);
              if (ok) resetLocationDraft();
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-[12px] font-bold uppercase tracking-wider text-muted">
                {editingLocation ? "Edit location address" : "Add location address"}
              </div>
              {editingLocation && (
                <button type="button" className="btn btn-sm" onClick={resetLocationDraft}>Cancel edit</button>
              )}
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="grid gap-1 text-[12px] font-semibold">Site name
                <input className="input !min-h-[38px] text-[13px]" required placeholder="e.g. Valley hospital" value={locationDraft.name} onChange={(e) => setLocationDraft({ ...locationDraft, name: e.target.value })} />
              </label>
              <label className="grid gap-1 text-[12px] font-semibold">Address label
                <input className="input !min-h-[38px] text-[13px]" placeholder="e.g. Receiving, Outpatient Entrance" value={locationDraft.label} onChange={(e) => setLocationDraft({ ...locationDraft, label: e.target.value })} />
              </label>
              <label className="grid gap-1 text-[12px] font-semibold sm:col-span-2">Street address
                <input className="input !min-h-[38px] text-[13px]" required placeholder="Street address" value={locationDraft.street} onChange={(e) => setLocationDraft({ ...locationDraft, street: e.target.value })} />
              </label>
              <label className="grid gap-1 text-[12px] font-semibold">Suite / building
                <input className="input !min-h-[38px] text-[13px]" placeholder="Suite, floor, building" value={locationDraft.suite} onChange={(e) => setLocationDraft({ ...locationDraft, suite: e.target.value })} />
              </label>
              <label className="grid gap-1 text-[12px] font-semibold">City
                <input className="input !min-h-[38px] text-[13px]" required placeholder="City" value={locationDraft.city} onChange={(e) => setLocationDraft({ ...locationDraft, city: e.target.value })} />
              </label>
              <label className="grid gap-1 text-[12px] font-semibold">State
                <select className="input !min-h-[38px] text-[13px]" required value={locationDraft.state} onChange={(e) => setLocationDraft({ ...locationDraft, state: e.target.value })}>
                  <option value="">Select a state</option>
                  {US_STATES.map((state) => <option key={state.code} value={state.code}>{state.name}</option>)}
                </select>
              </label>
              <label className="grid gap-1 text-[12px] font-semibold">ZIP code
                <input className="input !min-h-[38px] text-[13px]" required inputMode="numeric" placeholder="12345" value={locationDraft.zip} onChange={(e) => setLocationDraft({ ...locationDraft, zip: e.target.value })} />
              </label>
              <label className="grid gap-1 text-[12px] font-semibold">Contact (optional)
                <input className="input !min-h-[38px] text-[13px]" placeholder="Receiving contact" value={locationDraft.contact} onChange={(e) => setLocationDraft({ ...locationDraft, contact: e.target.value })} />
              </label>
              <label className="grid gap-1 text-[12px] font-semibold">Phone (optional)
                <input className="input !min-h-[38px] text-[13px]" placeholder="(555) 555-5555" value={locationDraft.phone} onChange={(e) => setLocationDraft({ ...locationDraft, phone: e.target.value })} />
              </label>
            </div>
            <button className="btn btn-primary sm:w-auto" type="submit" disabled={busy}>
              {busy ? "Saving…" : editingLocation ? "Save location" : "+ Add location"}
            </button>
          </form>
        </Card>

        <Card>
          <SectionHeader
            eyebrow="Contracts"
            title="Uploaded contracts & documents"
            sub="Preserve the existing contract upload option for this client."
          />
          <div className="mt-3">
            <ContractDocuments
              index={selectedIndex}
              clientKey={selectedKeyValue}
              serviceOptions={Object.keys(selected.rates)}
            />
          </div>
        </Card>

        {editingDetails && (
          <EditClientDialog
            client={selected}
            onClose={() => setEditingDetails(false)}
            onSubmit={async (details) => {
              const ok = await updateClientDetails(selectedIndex, details);
              if (ok) setEditingDetails(false);
            }}
          />
        )}
      </div>
    );
  }

  return (
    <div className="grid gap-4">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <SectionHeader
            eyebrow="Client Management"
            title="Clients"
            sub="Search client records, then open one to manage its details, users, locations and contracts."
          />
          {onAddClient && (
            <button className="btn btn-sm btn-primary" onClick={onAddClient}>+ Create Client</button>
          )}
        </div>
        <label className="mt-3 grid gap-1.5 text-sm font-semibold">Search clients
          <input
            className="input"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by client name, account number, contact or email"
          />
        </label>
        <p className="mt-2 text-[12.5px] text-muted">{filteredClients.length} of {db.clients.length} clients shown</p>
      </Card>

      <Card className="!p-0 overflow-hidden">
        <div className="divide-y divide-ink/[0.07]">
          {filteredClients.map(({ client, index }) => {
            const key = client.id ?? String(client.slot ?? index);
            const status = clientStatusOf(client);
            const userCount = clientUsers.filter((user) => user.organizationId === client.id).length;
            const locationCount = (db.clientLocations ?? []).filter((location) => location.clientId === key).length;
            return (
              <div key={key} className="flex flex-wrap items-center gap-3 px-4 py-3.5 sm:px-5">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <b className="truncate text-sm">{client.name}</b>
                    <Badge tone={statusTone(status)}>{status}</Badge>
                    {client.accountNumber && <span className="tnum text-[12px] font-semibold text-pine-800">{client.accountNumber}</span>}
                  </div>
                  <div className="mt-0.5 truncate text-[12.5px] text-muted">
                    {client.contactName || client.contact || client.registrationEmail || "No contact on file"}
                    {client.contactEmail || client.registrationEmail ? ` · ${client.contactEmail || client.registrationEmail}` : ""}
                  </div>
                  <div className="mt-0.5 text-[11.5px] text-muted">
                    {Object.keys(client.rates).length} services · {userCount} users · {locationCount} locations
                  </div>
                </div>
                <button
                  className="btn btn-sm btn-primary"
                  onClick={() => {
                    setSelectedKey(key);
                    resetLocationDraft();
                  }}
                >
                  Open client
                </button>
              </div>
            );
          })}
          {filteredClients.length === 0 && (
            <div className="p-4">
              <EmptyState title="No clients match your search" body="Try a different name, contact or account number." />
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
