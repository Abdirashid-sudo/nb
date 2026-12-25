"use client";
import { useEffect, useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { isClientRole, locationAddress, type ClientLocation, type Role } from "@/lib/types";
import { US_STATES } from "@/lib/account-fields";
import { SITES, money } from "@/lib/seed";
import { calculate } from "@/lib/pricing";
import { Badge, Card, EmptyState, SectionHeader, StatusBadge } from "./ui";

const TRACK_STEPS = ["Unassigned", "Assigned", "In transit", "Delivered"] as const;

function TrackDots({ status }: { status: string }) {
  const idx = status === "Pending review" ? 2 : Math.max(0, TRACK_STEPS.indexOf(status as never));
  return (
    <div className="mt-2 flex items-center gap-1" aria-label={`Progress: ${status}`}>
      {TRACK_STEPS.map((s, i) => (
        <span key={s} className="flex flex-1 items-center gap-1 last:flex-none">
          <span
            title={s}
            className={`h-2 flex-1 rounded-full ${i <= idx ? "bg-pine-700" : "bg-ink/10"} ${s === "Delivered" && i <= idx ? "!bg-emerald-500" : ""}`}
            style={{ minWidth: 20 }}
          />
        </span>
      ))}
    </div>
  );
}

export function ClientPortal({ onNew }: { onNew: () => void }) {
  const { db, role, clientIndex, organizationId, userEmail, setActiveOrder, manageOrgUser, submitOrder } = useStore();
  const [openInvoiceId, setOpenInvoiceId] = useState<string | null>(null);
  const c = db.clients[clientIndex] ?? db.clients.find((client) => client.id === organizationId) ?? db.clients[0];
  if (!c) return <Card><EmptyState title="No clients yet" /></Card>;
  const accountIdx = db.clients.indexOf(c);
  const clientKey = c.id ?? String(c.slot ?? accountIdx);
  const invoices = (db.invoices ?? [])
    .filter((invoice) => invoice.clientId === clientKey && invoice.status !== "Void")
    .slice()
    .sort((a, b) => b.periodStart.localeCompare(a.periodStart));
  const orders = db.orders.filter((o) => o.account === accountIdx);
  const openInvoice = invoices.find((invoice) => invoice.id === openInvoiceId) ?? null;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <Card className="!p-0 overflow-hidden">
        <div className="border-b border-ink/[0.07] bg-gradient-to-br from-pine-950 to-pine-800 p-5 text-white sm:p-6">
          <div className="label !text-white/60">Order management</div>
          <h2 className="mt-1 text-[22px] font-bold tracking-tight">{c.name}</h2>
          <p className="mt-1 text-[13px] text-white/70">
            {orders.length} stops · {orders.filter((o) => o.status === "Delivered").length} delivered
          </p>
          <div className="mt-3">
            {c.active ? (
              <button className="btn !border-transparent !bg-lime-soft !text-pine-950 hover:!bg-white w-full sm:w-auto" onClick={onNew}>+ Create delivery request</button>
            ) : (
              <p className="rounded-xl bg-white/10 p-3 text-sm text-white/80 ring-1 ring-white/15">Awaiting arrangement activation — your account manager will enable ordering.</p>
            )}
          </div>
        </div>
        <div className="grid gap-2.5 p-4 sm:p-5">
          {orders.map((o) => (
            <div
              key={o.id}
              className="card-hover rounded-xl border border-ink/10 bg-white p-4 text-left shadow-sm"
            >
              <button className="w-full text-left" onClick={() => setActiveOrder(o.id)}>
                <div className="flex items-center justify-between gap-2">
                  <span className="tnum text-[12px] font-bold text-muted">NB-{o.id}</span>
                  <StatusBadge status={o.status} />
                </div>
                <div className="mt-1 truncate text-[15px] font-bold">{o.to}</div>
                <div className="mt-0.5 truncate text-[12px] text-muted">
                  {o.fromAddress || o.from} → {o.toAddress || o.to}
                </div>
                <TrackDots status={o.status} />
                <div className="mt-1.5 flex items-center justify-between gap-2 text-[13px] text-muted">
                  <span className="truncate">{o.cargo} · {o.qty} totes</span>
                  <span className="tnum shrink-0 font-bold text-ink">{money(o.value)}</span>
                </div>
                {o.breakdown ? <p className="mt-1 line-clamp-1 text-[12.5px] text-muted">{o.breakdown}</p> : null}
              </button>
              {o.status === "Draft" && (
                <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-ink/[0.07] pt-2.5">
                  <span className="badge badge-amber">Draft · not submitted</span>
                  <button
                    className="btn btn-sm btn-primary ml-auto"
                    onClick={() => { void submitOrder(o.id); }}
                  >
                    Submit order
                  </button>
                </div>
              )}
            </div>
          ))}
          {orders.length === 0 && (
            <EmptyState
              title="No delivery stops yet"
              body="Create your first request — pricing is calculated from your customized arrangement instantly."
              action={<button className="btn btn-primary" onClick={onNew}>Create delivery request</button>}
            />
          )}
        </div>
      </Card>
      <aside className="grid content-start gap-4">
        <Card>
          <SectionHeader eyebrow="Account" title="Your customized arrangement" sub="Fixed to your sign-in — contact ops to change." />
          <div className="mt-3 rounded-xl bg-sand p-3 text-[13px]">
            <div className="truncate font-bold">{c.name}</div>
            <div className="mt-0.5 truncate text-muted">{userEmail}</div>
          </div>
          <div className="mt-2 flex items-center gap-2 rounded-xl bg-sand p-3 text-[13px]">
            <span className={`dot ${c.active ? "bg-emerald-500" : "bg-amber-500"}`} />
            <span className="font-semibold">{c.active ? "Arrangement active" : "Pending activation"}</span>
            <span className="ml-auto text-muted">{Object.keys(c.rates).length} services</span>
          </div>
          <p className="mt-2 text-[12.5px] leading-snug text-muted">Customized pricing is locked at submission. Contact operations to change services or rates.</p>
        </Card>
        {role === "Account Manager" && (
          <Card>
            <SectionHeader
              eyebrow="Organization"
              title="Team access"
              sub="Manage roles and suspend access for users in your organization."
            />
            <div className="mt-3 grid gap-2">
              {(db.orgUsers ?? []).map((u) => (
                <div key={u.id} className="rounded-xl border border-ink/10 p-3 text-[13px]">
                  <div className="flex items-center gap-2">
                    <b className="truncate">{u.displayName || u.email}</b>
                    <Badge tone={u.status === "active" ? "green" : "red"}>{u.status}</Badge>
                  </div>
                  <div className="mt-0.5 truncate text-muted">{u.email}</div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <select
                      className="input !min-h-[36px] !w-auto text-[13px]"
                      value={u.role}
                      aria-label={`Role for ${u.email}`}
                      onChange={(e) => { void manageOrgUser(u.id, e.target.value as Role, u.status); }}
                    >
                      <option>Account Manager</option>
                      <option>Account Supervisor</option>
                      <option>Operational User</option>
                    </select>
                    <button
                      className="btn btn-sm"
                      onClick={() => { void manageOrgUser(u.id, u.role, u.status === "active" ? "suspended" : "active"); }}
                    >
                      {u.status === "active" ? "Suspend" : "Activate"}
                    </button>
                  </div>
                </div>
              ))}
              {(db.orgUsers ?? []).length === 0 && (
                <p className="text-[13px] text-muted">No organization users loaded.</p>
              )}
            </div>
          </Card>
        )}
        <Card>
          <SectionHeader eyebrow="Billing" title="Invoices" sub="Charges reconcile against your contract." />
          <div className="mt-3 grid gap-2">
            {invoices.map((invoice) => (
              <button
                key={invoice.id}
                className="rounded-xl border border-ink/10 p-3 text-left text-[13px] transition hover:border-pine-800/25"
                onClick={() => setOpenInvoiceId(openInvoiceId === invoice.id ? null : invoice.id)}
              >
                <div className="flex items-center gap-2">
                  <b className="truncate">{invoice.periodStart} → {invoice.periodEnd}</b>
                  <Badge tone={invoice.status === "Finalized" ? "green" : invoice.status === "Void" ? "red" : "amber"}>{invoice.status}</Badge>
                  <span className="tnum ml-auto font-bold">{money(invoice.total)}</span>
                </div>
                <div className="mt-0.5 text-[12px] text-muted">
                  {invoice.orderCount} orders · subtotal {money(invoice.subtotal)}
                  {invoice.dueDate ? ` · due ${invoice.dueDate}` : ""}
                </div>
              </button>
            ))}
            {invoices.length === 0 && <p className="text-[12.5px] text-muted">No invoices yet.</p>}
          </div>
        </Card>
        {openInvoice && (
          <Card>
            <SectionHeader eyebrow="Invoice detail" title={`${openInvoice.periodStart} → ${openInvoice.periodEnd}`} sub={`Status: ${openInvoice.status}${openInvoice.dueDate ? ` · Due ${openInvoice.dueDate}` : ""}`} />
            <div className="mt-3 grid gap-2">
              {(openInvoice.lines ?? []).map((line) => (
                <div key={line.id} className="rounded-xl bg-sand p-2.5 text-[12.5px]">
                  <div className="flex items-center justify-between gap-2">
                    <b className="tnum">NB-{line.orderNumber ?? line.orderId}</b>
                    <span className="tnum font-bold">{money(line.lineTotal)}</span>
                  </div>
                  <div className="mt-0.5 text-muted">
                    {line.fromSite} → {line.toSite} · {line.service ?? "Service"} · {line.quantity} qty
                  </div>
                  <div className="mt-0.5 text-muted">
                    Base {money(line.baseFee)} · Mileage {money(line.mileageCharge)} · Waiting {money(line.waitingCharge)}
                  </div>
                </div>
              ))}
              <div className="flex items-center justify-between border-t border-ink/10 pt-2 text-sm font-bold">
                <span>Total due{openInvoice.dueDate ? ` by ${openInvoice.dueDate}` : ""}</span>
                <span className="tnum">{money(openInvoice.total)}</span>
              </div>
            </div>
          </Card>
        )}
        <Card>
          <SectionHeader eyebrow="Future enhancement" title="Payment options" sub="ACH, credit card and check instructions. Payment provider setup is pending." />
          <div className="mt-3 grid gap-2 text-[12.5px] text-muted">
            <div className="rounded-xl border border-dashed border-ink/20 p-2.5">
              <b className="text-ink">ACH / bank transfer</b> — masked account ending •••• (not yet enabled)
            </div>
            <div className="rounded-xl border border-dashed border-ink/20 p-2.5">
              <b className="text-ink">Credit card</b> — masked card ending •••• (payment provider not connected)
            </div>
            <div className="rounded-xl border border-dashed border-ink/20 p-2.5">
              <b className="text-ink">Check</b> — balance remains outstanding until receipt is recorded.
            </div>
          </div>
        </Card>
        <Card>
          <SectionHeader title="How tracking works" />
          <ol className="mt-2 space-y-2 text-[13px] text-muted">
            {[["Request received", "Customized price locked at submit"], ["Driver assigned", "Eligibility checked automatically"], ["In transit", "Live ETA + confirmation at handoff"], ["Delivered", "Delivery confirmation reviewed"]].map(([t, d], i) => (
              <li key={t} className="flex gap-2.5">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-pine-100 text-[11px] font-bold text-pine-800 tnum">{i + 1}</span>
                <span><b className="text-ink">{t}</b> — {d}</span>
              </li>
            ))}
          </ol>
        </Card>
      </aside>
    </div>
  );
}

export function Contracts({ onManage }: { onManage: (i: number) => void }) {
  const { db, setClientActive } = useStore();
  return (
    <Card className="!p-0 overflow-hidden">
      <div className="p-4 sm:p-5">
        <SectionHeader eyebrow="Revenue" title="Customized Service Arrangements" sub="Negotiated terms per service — submitted orders keep quoted prices." />
      </div>
      <div className="grid gap-2.5 p-4 pt-0 sm:p-5 sm:pt-0 sm:grid-cols-2">
        {db.clients.map((c, i) => (
          <div key={c.name} className="rounded-xl border border-ink/10 p-4 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <b className="text-[15px]">{c.name}</b>
              <Badge warn={!c.active}>{c.active ? "Active" : "Pending"}</Badge>
            </div>
            <p className="mt-1 text-[13px] text-muted">{Object.keys(c.rates).length} services · {db.orders.filter((o) => o.account === i).length} stops</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {Object.keys(c.rates).slice(0, 4).map((s) => (
                <span key={s} className="rounded-full bg-sand px-2 py-1 text-[11.5px] font-medium text-ink/70">{s}</span>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-2 border-t border-ink/[0.07] pt-3">
              <button className="btn btn-sm flex-1" onClick={() => onManage(i)}>Manage arrangement</button>
              <button
                className="btn btn-sm"
                onClick={() => { void setClientActive(i, !c.active); }}
              >
                {c.active ? "Pause" : "Activate"}
              </button>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

interface CustomAddress {
  street: string;
  suite: string;
  city: string;
  state: string;
  zip: string;
}

const EMPTY_CUSTOM_ADDRESS: CustomAddress = {
  street: "",
  suite: "",
  city: "",
  state: "",
  zip: "",
};

function customAddressText(address: CustomAddress): string {
  return [
    address.street.trim(),
    address.suite.trim(),
    [address.city.trim(), address.state.trim(), address.zip.trim()].filter(Boolean).join(" "),
  ]
    .filter(Boolean)
    .join(", ");
}

interface StopDraft {
  dest: string;
  qty: number;
  locationId: string;
  custom: boolean;
  customAddress: CustomAddress;
}

function resolveSavedLocation(
  saved: ClientLocation[],
  selectedId: string
): ClientLocation | undefined {
  return saved.find((location) => location.id === selectedId) ?? (saved.length === 1 ? saved[0] : undefined);
}

function AddressPicker({
  id,
  title,
  site,
  sites,
  saved,
  selectedId,
  onSiteChange,
  onSelectId,
  custom,
  onCustomChange,
  customAddress,
  onCustomAddressChange,
}: {
  id: string;
  title: string;
  site: string;
  sites: string[];
  saved: ClientLocation[];
  selectedId: string;
  onSiteChange: (site: string) => void;
  onSelectId: (id: string) => void;
  custom: boolean;
  onCustomChange: (value: boolean) => void;
  customAddress: CustomAddress;
  onCustomAddressChange: (patch: Partial<CustomAddress>) => void;
}) {
  const selected = resolveSavedLocation(saved, selectedId);
  const selectedFull = selected ? locationAddress(selected) : "";
  const customFull = customAddressText(customAddress);
  return (
    <fieldset id={id} className="grid gap-2.5 rounded-xl border border-ink/10 bg-sand/50 p-3.5">
      <legend className="label px-1">{title}</legend>
      <label className="grid gap-1.5 text-sm font-semibold">Site / facility
        <select className="input" value={site} onChange={(e) => onSiteChange(e.target.value)}>
          {sites.map((option) => <option key={option}>{option}</option>)}
        </select>
      </label>
      {saved.length > 0 && !custom && (
        saved.length === 1 ? (
          <div className="rounded-xl bg-white p-2.5 ring-1 ring-ink/10">
            <div className="text-[11px] font-bold uppercase tracking-wider text-muted">
              Saved address{saved[0].label ? ` · ${saved[0].label}` : ""}
            </div>
            <div className="mt-0.5 text-[13px] font-semibold">
              {selectedFull || "No street address on file — choose Custom address."}
            </div>
          </div>
        ) : (
          <div className="grid gap-1.5">
            <span className="text-[12px] font-semibold text-ink">This site has {saved.length} addresses — select the correct one</span>
            {saved.map((location) => (
              <label key={location.id} className={`flex cursor-pointer items-start gap-2 rounded-xl border p-2.5 text-[12.5px] ${selectedId === location.id ? "border-pine-800 bg-white" : "border-ink/10 bg-white/70"}`}>
                <input
                  type="radio"
                  name={`${id}-address`}
                  className="mt-0.5 h-4 w-4 accent-pine-800"
                  checked={selectedId === location.id}
                  onChange={() => onSelectId(location.id)}
                />
                <span className="min-w-0">
                  <b className="block">{location.label || location.name}</b>
                  <span className="block text-muted">{locationAddress(location) || "No address on file"}</span>
                </span>
              </label>
            ))}
          </div>
        )
      )}
      {saved.length === 0 && !custom && (
        <p className="rounded-xl border border-dashed border-amber-600/30 bg-amber-50 px-3 py-2 text-[12.5px] font-medium text-amber-900">
          No saved address for this site. Turn on Custom address to enter the full address.
        </p>
      )}
      <label className="flex min-h-[40px] cursor-pointer items-center gap-2 text-[13px] font-semibold">
        <input
          type="checkbox"
          className="h-4 w-4 accent-pine-800"
          checked={custom}
          onChange={(e) => onCustomChange(e.target.checked)}
        />
        Custom address{custom ? " (not saved to the client directory)" : ""}
      </label>
      {custom && (
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="grid gap-1 text-[12px] font-semibold sm:col-span-2">Street address
            <input className="input !min-h-[38px] text-[13px]" value={customAddress.street} onChange={(e) => onCustomAddressChange({ street: e.target.value })} placeholder="Street address" />
          </label>
          <label className="grid gap-1 text-[12px] font-semibold">Suite / building
            <input className="input !min-h-[38px] text-[13px]" value={customAddress.suite} onChange={(e) => onCustomAddressChange({ suite: e.target.value })} placeholder="Suite, floor, building" />
          </label>
          <label className="grid gap-1 text-[12px] font-semibold">City
            <input className="input !min-h-[38px] text-[13px]" value={customAddress.city} onChange={(e) => onCustomAddressChange({ city: e.target.value })} placeholder="City" />
          </label>
          <label className="grid gap-1 text-[12px] font-semibold">State
            <select className="input !min-h-[38px] text-[13px]" value={customAddress.state} onChange={(e) => onCustomAddressChange({ state: e.target.value })}>
              <option value="">Select a state</option>
              {US_STATES.map((state) => <option key={state.code} value={state.code}>{state.name}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-[12px] font-semibold">ZIP code
            <input className="input !min-h-[38px] text-[13px]" value={customAddress.zip} onChange={(e) => onCustomAddressChange({ zip: e.target.value })} placeholder="12345" inputMode="numeric" />
          </label>
        </div>
      )}
      {(customFull || selectedFull) && (
        <p className="rounded-xl bg-pine-50 px-3 py-2 text-[12.5px] font-semibold text-pine-900 ring-1 ring-pine-800/15">
          Full address: {custom ? customFull : selectedFull}
        </p>
      )}
    </fieldset>
  );
}

function EditAddressButton({ targetId }: { targetId: string }) {
  return (
    <button
      type="button"
      className="btn btn-sm shrink-0"
      onClick={() => document.getElementById(targetId)?.scrollIntoView({ behavior: "smooth", block: "center" })}
    >
      Edit
    </button>
  );
}

export function NewRequestForm({ onDone }: { onDone: () => void }) {
  const { db, clientIndex, organizationId, submitRequest, role } = useStore();
  const ownClientIdx = db.clients.findIndex(
    (client) => (organizationId && client.id === organizationId) || client.slot === clientIndex
  );
  const firstActive = Math.max(0, db.clients.findIndex((x) => x.active));
  const [accountIdx, setAccountIdx] = useState(
    isClientRole(role) ? Math.max(0, ownClientIdx >= 0 ? ownClientIdx : clientIndex) : firstActive
  );
  const c = db.clients[accountIdx];
  const clientKey = c?.id ?? String(c?.slot ?? accountIdx);
  const clientLocations = useMemo(
    () => (db.clientLocations ?? []).filter((location) => location.clientId === clientKey && location.active !== false),
    [db.clientLocations, clientKey]
  );
  const siteNames = useMemo(() => {
    const names = new Set<string>(SITES);
    for (const location of clientLocations) if (location.name) names.add(location.name);
    return Array.from(names);
  }, [clientLocations]);
  const [service, setService] = useState(Object.keys(c?.rates || {})[0] || "");

  useEffect(() => {
    setService(Object.keys(db.clients[accountIdx]?.rates || {})[0] || "");
  }, [accountIdx, db.clients]);
  const [origin, setOrigin] = useState(siteNames[0] ?? SITES[0]);
  const [pickupAddressId, setPickupAddressId] = useState("");
  const [pickupCustom, setPickupCustom] = useState(false);
  const [pickupCustomAddress, setPickupCustomAddress] = useState<CustomAddress>({ ...EMPTY_CUSTOM_ADDRESS });
  const [stops, setStops] = useState<StopDraft[]>([
    { dest: SITES[1], qty: 1, locationId: "", custom: false, customAddress: { ...EMPTY_CUSTOM_ADDRESS } },
  ]);
  const [contents, setContents] = useState("");
  const [contact, setContact] = useState("");
  const [phone, setPhone] = useState("");
  const [instructions, setInstructions] = useState("");
  const [weight, setWeight] = useState(10);
  const [due, setDue] = useState("15:30");
  const [cool, setCool] = useState(false);
  const [error, setError] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // A different account has a different location directory; clear selections.
    setPickupAddressId("");
    setPickupCustom(false);
    setPickupCustomAddress({ ...EMPTY_CUSTOM_ADDRESS });
    setStops((prev) =>
      prev.map((stop) => ({
        ...stop,
        locationId: "",
        custom: false,
        customAddress: { ...EMPTY_CUSTOM_ADDRESS },
      }))
    );
  }, [accountIdx]);

  const rows = useMemo(() => {
    if (!c || !c.rates[service]) return [];
    return calculate(origin, stops, c.rates[service]);
  }, [c, service, origin, stops]);
  const hasZeroLeg = rows.some((x) => x.leg === 0);

  const pickupSaved = clientLocations.filter((location) => location.name === origin);
  const pickupLocation = resolveSavedLocation(pickupSaved, pickupAddressId);
  const pickupFullAddress = pickupCustom
    ? customAddressText(pickupCustomAddress)
    : pickupLocation
      ? locationAddress(pickupLocation)
      : "";
  const pickupLabel = pickupCustom ? "Custom address" : pickupLocation?.label;

  const stopAddressInfo = stops.map((stop) => {
    const saved = clientLocations.filter((location) => location.name === stop.dest);
    const location = resolveSavedLocation(saved, stop.locationId);
    return {
      saved,
      location,
      full: stop.custom ? customAddressText(stop.customAddress) : location ? locationAddress(location) : "",
      label: stop.custom ? "Custom address" : location?.label,
    };
  });

  const addressSignature = JSON.stringify({
    origin,
    pickupAddressId,
    pickupCustom,
    pickupCustomAddress,
    stops: stops.map((stop) => ({
      dest: stop.dest,
      locationId: stop.locationId,
      custom: stop.custom,
      customAddress: stop.customAddress,
    })),
  });
  useEffect(() => {
    setConfirmed(false);
  }, [addressSignature]);

  if (!c) return <p>No client.</p>;
  const total = rows.reduce((n, r) => n + r.value, 0);

  const addStop = () => {
    setError("");
    setStops((prev) => {
      const last = prev[prev.length - 1]?.dest;
      const dest = siteNames.find((s) => s !== last) ?? siteNames[0] ?? SITES[0];
      return [
        ...prev,
        { dest, qty: 1, locationId: "", custom: false, customAddress: { ...EMPTY_CUSTOM_ADDRESS } },
      ];
    });
  };

  const submit = async (status: "Draft" | "Unassigned") => {
    if (!rows.length) {
      setError("Choose a customized service to price this request.");
      return;
    }
    if (hasZeroLeg) {
      setError("Consecutive stops must be different facilities.");
      return;
    }
    if (!pickupFullAddress) {
      setError("Choose the pickup address or enter a custom pickup address before saving.");
      document.getElementById("pickup-address-section")?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    const missingStop = stopAddressInfo.findIndex((info) => !info.full);
    if (missingStop >= 0) {
      setError(`Choose the full address for drop-off ${missingStop + 1} before saving.`);
      document.getElementById(`stop-address-${missingStop}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    if (status === "Unassigned" && !confirmed) {
      setError("Confirm the pickup and drop-off addresses are correct.");
      return;
    }
    setError("");
    const [h, m] = due.split(":").map(Number);
    setBusy(true);
    const ok = await submitRequest({
      accountIdx,
      service,
      origin,
      stops: stops.map((stop, index) => ({
        dest: stop.dest,
        qty: stop.qty,
        address: stopAddressInfo[index].full || undefined,
        label: stopAddressInfo[index].label,
        locationId: stop.custom ? undefined : stopAddressInfo[index].location?.id,
        custom: stop.custom,
      })),
      pickup: {
        address: pickupFullAddress,
        label: pickupLabel,
        locationId: pickupCustom ? undefined : pickupLocation?.id,
        custom: pickupCustom,
      },
      contents,
      contact,
      phone,
      instructions,
      weight,
      due: h * 60 + m,
      cool,
      status,
    });
    setBusy(false);
    if (ok) onDone();
  };

  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void submit("Unassigned");
      }}
    >
      {!isClientRole(role) && (
        <label className="grid gap-1.5 text-sm font-semibold">Client (order account)
          <select className="input" value={accountIdx} onChange={(e) => setAccountIdx(+e.target.value)}>
            {db.clients.map((x, i) => x.active ? <option key={x.name} value={i}>{x.name}</option> : null)}
          </select>
        </label>
      )}
      {isClientRole(role) && <b className="text-sm">Ordering as {c.name} — fixed to your account.</b>}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1.5 text-sm font-semibold">Customized service
          <select className="input" value={service} onChange={(e) => setService(e.target.value)}>
            {Object.keys(c.rates).map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">Tote contents
          <input className="input" value={contents} onChange={(e) => setContents(e.target.value)} placeholder="e.g. Sealed specimen tubes" />
        </label>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="grid gap-1.5 text-sm font-semibold">Pickup contact
          <input className="input" value={contact} onChange={(e) => setContact(e.target.value)} placeholder="Name at pickup desk" />
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">Phone / ext.
          <input className="input tnum" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(555) 010-…" />
        </label>
      </div>
      <label className="grid gap-1.5 text-sm font-semibold">Pickup &amp; receiving instructions
        <input className="input" value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="Receiving entrance, tote count check…" />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="grid gap-1.5 text-sm font-semibold">Heaviest unit (lb)
          <input className="input tnum" type="number" min={0} value={weight} onChange={(e) => setWeight(+e.target.value)} />
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">Deadline
          <input className="input tnum" type="time" required value={due} onChange={(e) => setDue(e.target.value)} />
        </label>
      </div>
      <label className="flex min-h-[48px] cursor-pointer items-center gap-2.5 rounded-xl bg-sand px-3.5 text-sm font-semibold ring-1 ring-ink/10">
        <input type="checkbox" className="h-5 w-5 accent-pine-800" checked={cool} onChange={(e) => setCool(e.target.checked)} /> ❄ Coolant required
      </label>

      <AddressPicker
        id="pickup-address-section"
        title="Pickup address"
        site={origin}
        sites={siteNames}
        saved={pickupSaved}
        selectedId={pickupAddressId}
        onSiteChange={(nextOrigin) => {
          setError("");
          setOrigin(nextOrigin);
          setPickupAddressId("");
          setStops((prev) =>
            prev.map((stop, idx) =>
              idx === 0 && stop.dest === nextOrigin
                ? { ...stop, dest: siteNames.find((s) => s !== nextOrigin) ?? siteNames[0] ?? SITES[0], locationId: "" }
                : stop
            )
          );
        }}
        onSelectId={setPickupAddressId}
        custom={pickupCustom}
        onCustomChange={setPickupCustom}
        customAddress={pickupCustomAddress}
        onCustomAddressChange={(patch) => setPickupCustomAddress((prev) => ({ ...prev, ...patch }))}
      />

      <div className="grid gap-3">
        {stops.map((s, i) => {
          const info = stopAddressInfo[i];
          return (
            <div key={i} className="grid gap-3">
              <AddressPicker
                id={`stop-address-${i}`}
                title={`Drop-off ${i + 1} address`}
                site={s.dest}
                sites={siteNames}
                saved={info.saved}
                selectedId={s.locationId}
                onSiteChange={(dest) => {
                  setError("");
                  setStops((prev) => prev.map((p, j) => (j === i ? { ...p, dest, locationId: "" } : p)));
                }}
                onSelectId={(locationId) =>
                  setStops((prev) => prev.map((p, j) => (j === i ? { ...p, locationId } : p)))
                }
                custom={s.custom}
                onCustomChange={(custom) =>
                  setStops((prev) => prev.map((p, j) => (j === i ? { ...p, custom } : p)))
                }
                customAddress={s.customAddress}
                onCustomAddressChange={(patch) =>
                  setStops((prev) =>
                    prev.map((p, j) =>
                      j === i ? { ...p, customAddress: { ...p.customAddress, ...patch } } : p
                    )
                  )
                }
              />
              <div className="flex flex-wrap items-end gap-3">
                <label className="grid min-w-[140px] flex-1 gap-1.5 text-sm font-semibold">Items at drop-off {i + 1}
                  <input
                    className="input tnum" type="number" min={1} value={s.qty}
                    onChange={(e) => setStops((prev) => prev.map((p, j) => (j === i ? { ...p, qty: +e.target.value } : p)))}
                  />
                </label>
                {stops.length > 1 && (
                  <button
                    type="button"
                    className="btn btn-ghost !text-red-700"
                    onClick={() => {
                      setError("");
                      setStops((prev) => prev.filter((_, j) => j !== i));
                    }}
                  >
                    Remove drop-off
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <button type="button" className="btn border-dashed" onClick={addStop}>
        + Add drop-off
      </button>

      <div aria-live="polite" className="overflow-hidden rounded-xl border border-pine-800/15">
        <div className="flex items-center justify-between bg-pine-950 px-4 py-2.5 text-white">
          <h3 className="text-sm font-bold">Route estimate</h3>
          {rows.length > 0 && role !== "Dispatcher" && (
            <span className="tnum rounded-full bg-lime-soft px-2.5 py-1 text-[13px] font-bold text-pine-950">{money(total)}</span>
          )}
        </div>
        <div className="divide-y divide-ink/[0.07] bg-white">
          {rows.map((x, i) => (
            <div key={i} className="flex items-center gap-3 px-4 py-2.5 text-sm">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-pine-100 text-[12px] font-bold text-pine-800 tnum">{i + 1}</span>
              <div className="min-w-0">
                <b>{x.dest}</b> <span className="text-muted">· {x.leg} mi · {x.qty} items</span>
                {role !== "Dispatcher" && <div className="truncate text-[12.5px] text-muted">{x.breakdown}</div>}
              </div>
            </div>
          ))}
          {rows.length === 0 && <p className="px-4 py-3 text-sm text-muted">Select a customized service to preview pricing.</p>}
        </div>
        {hasZeroLeg && (
          <p role="alert" className="border-t border-amber-600/20 bg-amber-50 px-4 py-2 text-[12.5px] font-semibold text-amber-900">
            Consecutive stops must be different facilities.
          </p>
        )}
        <p className="bg-sand px-4 py-2 text-[12px] text-muted">Distances between facilities. Tier resets per stop. Round trip doubles billed miles. Premium applies to mileage only.</p>
      </div>

      <section className="grid gap-2.5 rounded-xl border border-pine-800/20 bg-white p-4">
        <h3 className="text-sm font-bold">Final review — pickup and drop-off addresses</h3>
        <div className="flex items-start gap-2 rounded-xl bg-sand p-3 text-[13px]">
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-bold uppercase tracking-wider text-muted">Pickup · {origin}{pickupLabel ? ` · ${pickupLabel}` : ""}</div>
            <div className="mt-0.5 font-semibold">{pickupFullAddress || "No pickup address selected yet"}</div>
          </div>
          <EditAddressButton targetId="pickup-address-section" />
        </div>
        {stops.map((stop, i) => (
          <div key={i} className="flex items-start gap-2 rounded-xl bg-sand p-3 text-[13px]">
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-bold uppercase tracking-wider text-muted">
                Drop-off {i + 1} · {stop.dest}{stopAddressInfo[i].label ? ` · ${stopAddressInfo[i].label}` : ""}
              </div>
              <div className="mt-0.5 font-semibold">{stopAddressInfo[i].full || "No drop-off address selected yet"}</div>
            </div>
            <EditAddressButton targetId={`stop-address-${i}`} />
          </div>
        ))}
        <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-pine-800/20 bg-pine-50 p-3 text-[13px] font-semibold text-pine-950">
          <input
            type="checkbox"
            className="mt-0.5 h-5 w-5 shrink-0 accent-pine-800"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
          />
          I confirm the pickup and drop-off addresses are correct.
        </label>
        <p className="text-[12px] text-muted">
          Custom addresses are only used for this order and do not change the client&apos;s saved directory. Later directory edits do not change submitted orders.
        </p>
      </section>

      {error && (
        <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-3 text-sm font-medium text-red-700 ring-1 ring-red-600/20">
          {error}
        </p>
      )}
      <div className="sticky bottom-0 z-10 flex flex-col gap-2 bg-sand/95 py-2 sm:flex-row">
        <button
          type="button"
          className="btn"
          disabled={rows.length === 0 || busy}
          onClick={() => { void submit("Draft"); }}
        >
          Save draft
        </button>
        <button className="btn btn-primary btn-lg flex-1" disabled={rows.length === 0 || busy || !confirmed}>
          {busy ? "Submitting…" : "Submit delivery request"}
        </button>
      </div>
    </form>
  );
}
