"use client";
import { useEffect, useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { isClientRole, type Role } from "@/lib/types";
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
  const { db, role, clientIndex, userEmail, setActiveOrder, manageOrgUser } = useStore();
  const c = db.clients[clientIndex];
  if (!c) return <Card><EmptyState title="No clients yet" /></Card>;
  const clientKey = c.id ?? String(c.slot ?? clientIndex);
  const invoices = (db.invoices ?? []).filter((invoice) => invoice.clientId === clientKey);
  const orders = db.orders.filter((o) => o.account === clientIndex);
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
            <button
              key={o.id}
              onClick={() => setActiveOrder(o.id)}
              className="card-hover rounded-xl border border-ink/10 bg-white p-4 text-left shadow-sm"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="tnum text-[12px] font-bold text-muted">NB-{o.id}</span>
                <StatusBadge status={o.status} />
              </div>
              <div className="mt-1 truncate text-[15px] font-bold">{o.to}</div>
              <TrackDots status={o.status} />
              <div className="mt-1.5 flex items-center justify-between gap-2 text-[13px] text-muted">
                <span className="truncate">{o.cargo} · {o.qty} totes</span>
                <span className="tnum shrink-0 font-bold text-ink">{money(o.value)}</span>
              </div>
              {o.breakdown ? <p className="mt-1 line-clamp-1 text-[12.5px] text-muted">{o.breakdown}</p> : null}
            </button>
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
        {role === "Account Manager" && (
          <Card>
            <SectionHeader eyebrow="Billing" title="Invoices" sub="Charges reconcile against your contract." />
            <div className="mt-3 grid gap-2">
              {invoices.map((invoice) => (
                <div key={invoice.id} className="rounded-xl border border-ink/10 p-3 text-[13px]">
                  <div className="flex items-center gap-2">
                    <b className="truncate">{invoice.periodStart} → {invoice.periodEnd}</b>
                    <Badge tone={invoice.status === "Finalized" ? "green" : invoice.status === "Void" ? "red" : "amber"}>{invoice.status}</Badge>
                    <span className="tnum ml-auto font-bold">{money(invoice.total)}</span>
                  </div>
                  <div className="mt-0.5 text-[12px] text-muted">
                    {invoice.orderCount} orders · subtotal {money(invoice.subtotal)}
                    {invoice.adjustments ? ` · adjustments ${money(invoice.adjustments)}` : ""}
                  </div>
                </div>
              ))}
              {invoices.length === 0 && <p className="text-[12.5px] text-muted">No invoices yet.</p>}
            </div>
          </Card>
        )}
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

export function NewRequestForm({ onDone }: { onDone: () => void }) {
  const { db, clientIndex, submitRequest, role } = useStore();
  // Fixed account for clients; ops pick the order's account locally (not a global switcher).
  const firstActive = Math.max(0, db.clients.findIndex((x) => x.active));
  const [accountIdx, setAccountIdx] = useState(isClientRole(role) ? clientIndex : firstActive);
  const c = db.clients[accountIdx];
  const [service, setService] = useState(Object.keys(c?.rates || {})[0] || "");

  useEffect(() => {
    setService(Object.keys(db.clients[accountIdx]?.rates || {})[0] || "");
  }, [accountIdx, db.clients]);
  const [origin, setOrigin] = useState(SITES[0]);
  const [stops, setStops] = useState([{ dest: SITES[1], qty: 1 }]);
  const [contents, setContents] = useState("");
  const [contact, setContact] = useState("");
  const [phone, setPhone] = useState("");
  const [instructions, setInstructions] = useState("");
  const [weight, setWeight] = useState(10);
  const [due, setDue] = useState("15:30");
  const [cool, setCool] = useState(false);
  const [error, setError] = useState("");

  const rows = useMemo(() => {
    if (!c || !c.rates[service]) return [];
    return calculate(origin, stops, c.rates[service]);
  }, [c, service, origin, stops]);
  const hasZeroLeg = rows.some((x) => x.leg === 0);

  if (!c) return <p>No client.</p>;
  const total = rows.reduce((n, r) => n + r.value, 0);

  const addStop = () => {
    setError("");
    setStops((prev) => {
      const last = prev[prev.length - 1]?.dest;
      const dest = SITES.find((s) => s !== last) ?? SITES[0];
      return [...prev, { dest, qty: 1 }];
    });
  };

  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!rows.length) {
          setError("Choose a customized service to price this request.");
          return;
        }
        if (hasZeroLeg) {
          setError("Consecutive stops must be different facilities.");
          return;
        }
        setError("");
        const [h, m] = due.split(":").map(Number);
        void submitRequest({
          accountIdx,
          service,
          origin,
          stops,
          contents,
          contact,
          phone,
          instructions,
          weight,
          due: h * 60 + m,
          cool,
        }).then((ok) => {
          if (ok) onDone();
        });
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

      <div className="grid gap-3">
        <label className="grid gap-1.5 text-sm font-semibold">Pickup facility
          <select
            className="input"
            value={origin}
            onChange={(e) => {
              const nextOrigin = e.target.value;
              setError("");
              setOrigin(nextOrigin);
              setStops((prev) =>
                prev.map((stop, idx) =>
                  idx === 0 && stop.dest === nextOrigin
                    ? { ...stop, dest: SITES.find((s) => s !== nextOrigin) ?? SITES[0] }
                    : stop
                )
              );
            }}
          >
            {SITES.map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>
        {stops.map((s, i) => (
          <fieldset key={i} className="grid gap-3 rounded-xl border border-ink/10 bg-sand/50 p-3.5">
            <div className="flex items-center justify-between">
              <legend className="label">Drop-off {i + 1}</legend>
              {stops.length > 1 && (
                <button
                  type="button"
                  className="btn btn-sm btn-ghost !text-red-700"
                  onClick={() => {
                    setError("");
                    setStops((prev) => prev.filter((_, j) => j !== i));
                  }}
                >
                  Remove
                </button>
              )}
            </div>
            <div className="grid gap-3 sm:grid-cols-[1fr_130px]">
              <label className="grid gap-1.5 text-sm font-semibold">Facility
                <select
                  className="input"
                  value={s.dest}
                  onChange={(e) => {
                    setError("");
                    const dest = e.target.value;
                    setStops((prev) => prev.map((p, j) => (j === i ? { ...p, dest } : p)));
                  }}
                >
                  {SITES.map((x) => <option key={x}>{x}</option>)}
                </select>
              </label>
              <label className="grid gap-1.5 text-sm font-semibold">Items
                <input
                  className="input tnum" type="number" min={1} value={s.qty}
                  onChange={(e) => setStops((prev) => prev.map((p, j) => (j === i ? { ...p, qty: +e.target.value } : p)))}
                />
              </label>
            </div>
          </fieldset>
        ))}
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
      {error && (
        <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-3 text-sm font-medium text-red-700 ring-1 ring-red-600/20">
          {error}
        </p>
      )}
      <button className="btn btn-primary btn-lg sticky bottom-0 z-10 shadow-sticky" disabled={rows.length === 0}>
        Submit delivery request
      </button>
    </form>
  );
}
