"use client";
import { useEffect, useState } from "react";
import { useStore, type WaitingInput } from "@/lib/store";
import { isClientRole, type Order } from "@/lib/types";
import { can } from "@/lib/auth";
import { reason } from "@/lib/dispatch";
import { SITES, money, timeOf } from "@/lib/seed";
import { StatusBadge, useDialogBehavior } from "./ui";

export function OrderDialog() {
  const {
    db, role, activeOrder, setActiveOrder, driverIdx, clientIndex, serverMode,
    assignDriver, sendInstruction, resolveCase, reviewProof,
    confirmPickup, captureProof, requestAssistance, deleteOrder, recordWaiting, submitOrder,
  } = useStore();
  const [note, setNote] = useState("");
  const [loc, setLoc] = useState("At approved stop");
  const [pickupOpen, setPickupOpen] = useState(false);
  const [pickupNote, setPickupNote] = useState("");
  const [editing, setEditing] = useState(false);

  const close = () => {
    setActiveOrder(null);
    setPickupOpen(false);
  };

  useDialogBehavior(close, activeOrder !== null);

  // Never carry one order's draft location/notes into the next order.
  useEffect(() => {
    setNote("");
    setLoc("At approved stop");
    setPickupOpen(false);
    setPickupNote("");
    setEditing(false);
  }, [activeOrder]);

  if (activeOrder === null) return null;
  const o = db.orders.find((x) => x.id === activeOrder);
  if (!o) return null;
  const isDriver = role === "Driver";
  const isOps = role === "Dispatcher" || role === "Manager" || role === "Admin";
  // Authorization: drivers see only their stops, clients only their account.
  if (isDriver && o.driver !== driverIdx) return null;
  if (isClientRole(role) && o.account !== clientIndex) return null;
  // Server mode returns the driver's 70% share as the value already.
  const displayValue = isDriver && !serverMode ? o.value * 0.7 : o.value;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-pine-950/60 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Order NB-${o.id}`}
      onClick={close}
    >
      <div
        className="dialog-sheet max-h-[92dvh] overflow-y-auto bg-white shadow-pop"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header — route summary first (standard courier detail pattern) */}
        <div className="sticky top-0 border-b border-ink/[0.08] bg-white/95 p-5 pb-4 backdrop-blur">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
            <div className="tnum text-[11px] font-bold uppercase tracking-wider text-muted">Order NB-{o.id} · Due {timeOf(o.due)}</div>
            <h2 className="mt-0.5 text-balance text-[19px] font-bold leading-snug tracking-tight">{o.from} → {o.to}</h2>
            <p className="mt-0.5 text-[13px] text-muted">{o.cargo} · {o.qty} totes · {o.weight} lb/unit</p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {can(role, "edit-order") && (
                <button className="btn btn-sm" onClick={() => setEditing((value) => !value)} aria-expanded={editing}>
                  {editing ? "Cancel" : "Edit"}
                </button>
              )}
              <button className="btn btn-sm !h-11 !w-11 !rounded-full !p-0" aria-label="Close" onClick={close}>✕</button>
            </div>
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <StatusBadge status={o.status} />
            {o.cool && <span className="badge badge-blue">❄ Coolant</span>}
            {o.urgent && <span className="badge badge-red">Urgent</span>}
            <span className="tnum ml-auto text-[13px] font-bold">
              {isOps && !can(role, "financials", db.financial)
                ? `${o.mi} mi`
                : `${money(displayValue)}${isDriver ? " share" : ""} · ${o.mi} mi`}
            </span>
          </div>
        </div>

        <div className="grid gap-4 p-5">
          {editing && <OrderEditForm order={o} onDone={() => setEditing(false)} />}

          {/* Facts */}
          <dl className="grid gap-2 rounded-xl bg-sand p-3.5 text-[13.5px]">
            <div className="flex gap-2">
              <dt className="w-24 shrink-0 font-semibold text-muted">Pickup</dt>
              <dd className="min-w-0">
                <span className="font-semibold">{o.from}</span>
                {o.fromAddressLabel ? <span className="text-muted"> · {o.fromAddressLabel}</span> : null}
                <div className="text-[12.5px] text-muted">{o.fromAddress || "No address captured on this order"}</div>
              </dd>
            </div>
            <div className="flex gap-2">
              <dt className="w-24 shrink-0 font-semibold text-muted">Drop-off</dt>
              <dd className="min-w-0">
                <span className="font-semibold">{o.to}</span>
                {o.toAddressLabel ? <span className="text-muted"> · {o.toAddressLabel}</span> : null}
                <div className="text-[12.5px] text-muted">{o.toAddress || "No address captured on this order"}</div>
              </dd>
            </div>
            <div className="flex gap-2"><dt className="w-24 shrink-0 font-semibold text-muted">Driver</dt><dd className="font-medium">{o.driver !== null && db.drivers[o.driver] ? db.drivers[o.driver].name : "Awaiting assignment"}</dd></div>
            {o.contact && <div className="flex gap-2"><dt className="w-24 shrink-0 font-semibold text-muted">Contact</dt><dd>{o.contact} · {o.phone}</dd></div>}
            {o.description && <div className="flex gap-2"><dt className="w-24 shrink-0 font-semibold text-muted">Contents</dt><dd>{o.description}</dd></div>}
            {o.instructions && <div className="flex gap-2"><dt className="w-24 shrink-0 font-semibold text-muted">Notes</dt><dd>{o.instructions}</dd></div>}
            {(role === "Admin" || (role === "Manager" && db.financial)) && o.breakdown && (
              <div className="flex gap-2"><dt className="w-24 shrink-0 font-semibold text-muted">Pricing</dt><dd className="text-muted">{o.breakdown}</dd></div>
            )}
          </dl>

          {o.pricingSnapshot && (role === "Admin" || (role === "Manager" && db.financial)) && (
            <details className="rounded-xl border border-ink/10 bg-sand/50 p-3 text-[12.5px]">
              <summary className="cursor-pointer font-semibold">Pricing audit snapshot</summary>
              <div className="mt-2 grid gap-1 text-muted">
                <div>
                  Contract {o.pricingSnapshot.contractNumber || "—"} · v{o.pricingSnapshot.version ?? "—"}
                  {o.pricingRevision ? ` · revision ${o.pricingRevision}` : ""} · {o.pricingSnapshot.currency}
                </div>
                <div>
                  Calculated {new Date(o.pricingSnapshot.calculatedAt).toLocaleString()} · {o.pricingSnapshot.rounding}
                </div>
                <div>Distance source: {o.pricingSnapshot.distanceSource}</div>
                <div>Sequence: {o.pricingSnapshot.sequence.join(" → ")}</div>
                <div className="flex flex-wrap gap-1">
                  {o.pricingSnapshot.lines.map((line) => (
                    <span key={line.index} className="rounded-full bg-white px-2 py-0.5 ring-1 ring-ink/10">
                      {line.dest} · {line.qty} × {line.billableMiles} mi = {money(line.value)}
                    </span>
                  ))}
                </div>
                <div className="mt-1 font-semibold text-ink">
                  Base {money(o.pricingSnapshot.totals.base)} · Mileage {money(o.pricingSnapshot.totals.mileage)}
                  {o.pricingSnapshot.totals.stops ? ` · Stops ${money(o.pricingSnapshot.totals.stops)}` : ""}
                  {o.pricingSnapshot.totals.waiting ? ` · Waiting ${money(o.pricingSnapshot.totals.waiting)}` : ""}
                  {o.pricingSnapshot.totals.minimumAdjustment ? ` · Minimum ${money(o.pricingSnapshot.totals.minimumAdjustment)}` : ""}
                  {" "}= {money(o.pricingSnapshot.totals.total)}
                </div>
                <ol className="mt-1 list-decimal pl-4">
                  {o.pricingSnapshot.steps.map((step, i) => <li key={i}>{step}</li>)}
                </ol>
                {o.pricingHistory && o.pricingHistory.length > 0 && (
                  <div className="mt-2 border-t border-ink/10 pt-2">
                    <div className="font-semibold text-ink">Earlier calculations</div>
                    {o.pricingHistory.map((entry, i) => (
                      <div key={i} className="mt-1">
                        Revision {entry.revision} · {money(entry.snapshot.totals.total)} · {entry.reason}
                        {entry.actor ? ` · ${entry.actor}` : ""}
                        {entry.at ? ` · ${new Date(entry.at).toLocaleDateString()}` : ""}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </details>
          )}

          {o.status === "Draft" && (isOps || isClientRole(role)) && (
            <section className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-600/25 bg-amber-50 p-3.5 text-sm">
              <span className="badge badge-amber">Draft · not submitted</span>
              <span className="text-amber-900">This order is not in the dispatch queue yet.</span>
              <button
                className="btn btn-sm btn-primary ml-auto"
                onClick={() => { void submitOrder(o.id); }}
              >
                Submit order
              </button>
            </section>
          )}

          {(isDriver || isOps) && (
            <section className="rounded-xl border border-ink/10 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold">Waiting time</h3>
                {o.waitMinutes != null && (
                  <span className="tnum text-[12.5px] font-semibold text-ink">
                    {o.waitMinutes} min{o.waitingCharge !== undefined ? ` · ${money(o.waitingCharge)}` : ""}
                  </span>
                )}
              </div>
              {o.waitMinutes != null ? (
                <div className="mt-1 grid gap-0.5 text-[12.5px] text-muted">
                  {o.waitReason && <div>Reason: {o.waitReason}</div>}
                  {o.waitStart && <div>Waiting {shortDateTime(o.waitStart)}{o.waitEnd ? ` → ${shortDateTime(o.waitEnd)}` : ""}</div>}
                  {o.waitArrival && <div>Arrived {shortDateTime(o.waitArrival)}</div>}
                  {o.waitRecordedBy && <div>Recorded by {o.waitRecordedBy}{o.waitRecordedAt ? ` · ${shortDateTime(o.waitRecordedAt)}` : ""}</div>}
                  {o.waitingHistory && o.waitingHistory.length > 0 && (
                    <details className="mt-1">
                      <summary className="cursor-pointer font-semibold">Correction history</summary>
                      {o.waitingHistory.map((entry, i) => (
                        <div key={i} className="mt-0.5">
                          {entry.waitMinutes} min · {entry.explanation}
                          {entry.actor ? ` · ${entry.actor}` : ""}
                          {entry.at ? ` · ${shortDateTime(entry.at)}` : ""}
                        </div>
                      ))}
                    </details>
                  )}
                </div>
              ) : (
                <p className="mt-1 text-[12.5px] text-muted">No waiting recorded yet.</p>
              )}
              {(isDriver || role === "Admin" || role === "Manager") && (
                <WaitingForm
                  order={o}
                  isCorrection={o.waitMinutes != null}
                  onSubmit={recordWaiting}
                />
              )}
            </section>
          )}

          {o.photo && <img alt="Pickup evidence" className="max-h-[200px] w-full rounded-xl border border-ink/10 object-cover" src={o.photo} />}

          {isOps && ["Assigned", "Unassigned"].includes(o.status) && (
            <section>
              <h3 className="text-sm font-bold">Assignment check</h3>
              <p className="text-[12.5px] text-muted">Eligibility is verified per driver (cooler, lift, clearance).</p>
              <div className="mt-2 grid gap-2">
                {db.drivers.map((p, i) => {
                  const r = reason(db, o.id, i);
                  return (
                    <div key={p.name} className={`flex items-center justify-between gap-2 rounded-xl border p-3 text-sm ${r ? "border-ink/10 bg-sand/50" : "border-pine-800/20 bg-white shadow-sm"}`}>
                      <div className="min-w-0">
                        <div className="truncate font-bold">{p.name}</div>
                        <div className={`text-[12.5px] ${r ? "text-muted" : "text-emerald-700 font-medium"}`}>{r || "✓ Eligible"}</div>
                      </div>
                      {o.driver === i ? (
                        <span className="badge badge-blue shrink-0">Assigned</span>
                      ) : !r ? (
                        <button
                          className="btn btn-sm btn-primary shrink-0"
                          onClick={() => { void assignDriver(o.id, i); }}
                        >
                          Assign
                        </button>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {isOps && o.driver !== null && o.status !== "Delivered" && (
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (!note.trim()) return;
                void sendInstruction(o.id, note.trim()).then((ok) => {
                  if (ok) setNote("");
                });
              }}
            >
              <input className="input" required name="note" aria-label="Driver instruction" placeholder="Message driver… e.g. Use dock B" value={note} onChange={(e) => setNote(e.target.value)} />
              <button className="btn btn-primary shrink-0">Send</button>
            </form>
          )}

          {o.issue ? (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-600/25 bg-amber-50 p-3.5 text-sm">
              <span aria-hidden className="text-base">⚠</span>
              <div className="flex-1">
                <b>Open case:</b> {o.issue}
                {isOps && (
                  <div><button className="btn btn-sm mt-2" onClick={() => { void resolveCase(o.id); }}>Resolve case</button></div>
                )}
              </div>
            </div>
          ) : null}

          {isOps && o.status === "Pending review" && (
            <div className="flex flex-wrap gap-2">
              <button className="btn btn-primary flex-1" onClick={() => { void reviewProof(o.id, true); }}>✓ Approve evidence</button>
              <button className="btn flex-1" onClick={() => { void reviewProof(o.id, false); }}>Request new confirmation</button>
            </div>
          )}

          {isDriver && o.status !== "Delivered" && (
            <div className="grid gap-2.5">
              <button className="btn" onClick={() => { void requestAssistance(o.id); }}>
                Request dispatch assistance
              </button>
              {o.status === "Assigned" && !pickupOpen && (
                <button className="btn btn-primary btn-lg" onClick={() => setPickupOpen(true)}>Document pickup</button>
              )}
              {pickupOpen && (
                <form
                  className="grid gap-2.5 rounded-xl border border-pine-800/20 bg-pine-50 p-3.5"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void confirmPickup(o.id, pickupNote).then((ok) => {
                      if (ok) {
                        setPickupOpen(false);
                        setPickupNote("");
                      }
                    });
                  }}
                >
                  <label className="grid gap-1.5 text-sm font-semibold">Pickup note
                    <input className="input" value={pickupNote} onChange={(e) => setPickupNote(e.target.value)} placeholder="Totes collected, clerk initials…" />
                  </label>
                  <small className="text-[12.5px] text-muted">{serverMode ? "A note completes the handoff." : "Photo upload is stubbed in this demo; a note completes the handoff."}</small>
                  <button className="btn btn-primary">Confirm items collected</button>
                </form>
              )}
              {o.status === "In transit" && (
                <div className="rounded-xl border border-ink/10 p-3.5">
                  <h3 className="text-sm font-bold">Delivery confirmation</h3>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <select className="input !w-auto flex-1" value={loc} onChange={(e) => setLoc(e.target.value)} aria-label="Confirmation location">
                      <option>At approved stop</option>
                      <option>Wrong address</option>
                      <option>Camera unavailable</option>
                      <option>Offline at approved stop</option>
                    </select>
                    <button
                      className="btn btn-primary"
                      onClick={() => { void captureProof(o.id, loc); }}
                    >
                      Capture
                    </button>
                  </div>
                  {o.failed && <p className="mt-2 text-[12.5px] text-muted">Link an image to the failed attempt for review.</p>}
                </div>
              )}
            </div>
          )}

          <section>
            <h3 className="text-sm font-bold">Order history</h3>
            <ol className="mt-1.5 space-y-0">
              {o.history.map((h, i) => (
                <li key={i} className="relative border-l-2 border-ink/10 py-1.5 pl-3 text-[13px] text-ink/80 first:pt-0 last:pb-0 ml-1">
                  <span className="absolute -left-[5px] top-2 h-2 w-2 rounded-full bg-ink/25" aria-hidden />
                  {h}
                </li>
              ))}
            </ol>
          </section>

          {can(role, "delete-order") && (
            <section className="rounded-xl border border-red-200 bg-red-50/60 p-3.5">
              <h3 className="text-sm font-bold text-red-800">Delete order</h3>
              <p className="mt-1 text-[12.5px] leading-snug text-red-700/80">
                Permanently removes this order, its history and instructions. This cannot be undone.
              </p>
              <button
                className="btn btn-danger mt-2 w-full"
                onClick={() => {
                  if (confirm(`Delete order NB-${o.id}? This cannot be undone.`)) {
                    void deleteOrder(o.id).then((ok) => {
                      if (ok) setActiveOrder(null);
                    });
                  }
                }}
              >
                Delete order NB-{o.id}
              </button>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

function OrderEditForm({ order, onDone }: { order: Order; onDone: () => void }) {
  const { updateOrder } = useStore();
  const [form, setForm] = useState({
    from: order.from,
    to: order.to,
    cargo: order.cargo,
    description: order.description ?? "",
    contact: order.contact ?? "",
    phone: order.phone ?? "",
    instructions: order.instructions ?? "",
    qty: order.qty,
    weight: order.weight,
    cool: order.cool,
    due: timeOf(order.due),
    urgent: order.urgent,
  });
  const [busy, setBusy] = useState(false);
  const set = (key: keyof typeof form, value: string | number | boolean) =>
    setForm((prev) => ({ ...prev, [key]: value } as typeof form));

  return (
    <form
      className="rounded-xl border border-pine-800/20 bg-pine-50/60 p-3.5"
      onSubmit={async (event) => {
        event.preventDefault();
        const [hours, minutes] = form.due.split(":").map(Number);
        const due = (hours || 0) * 60 + (minutes || 0);
        setBusy(true);
        const ok = await updateOrder({
          id: order.id,
          from: form.from.trim(),
          to: form.to.trim(),
          cargo: form.cargo.trim(),
          description: form.description.trim(),
          contact: form.contact.trim(),
          phone: form.phone.trim(),
          instructions: form.instructions.trim(),
          qty: Math.max(1, Math.trunc(Number(form.qty) || 1)),
          weight: Math.max(0, Number(form.weight) || 0),
          cool: form.cool,
          due,
          urgent: form.urgent,
        });
        setBusy(false);
        if (ok) onDone();
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold">Edit order details</h3>
        <span className="text-[11.5px] text-muted">Quantity or stop changes reprice under the contract; assignment is unchanged</span>
      </div>
      <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
        <label className="grid gap-1.5 text-sm font-semibold">Origin
          <input className="input" list="edit-sites" required value={form.from} onChange={(e) => set("from", e.target.value)} />
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">Destination
          <input className="input" list="edit-sites" required value={form.to} onChange={(e) => set("to", e.target.value)} />
        </label>
        <label className="grid gap-1.5 text-sm font-semibold sm:col-span-2">Cargo
          <input className="input" required value={form.cargo} onChange={(e) => set("cargo", e.target.value)} />
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">Quantity
          <input className="input tnum" type="number" min={1} step={1} required value={form.qty} onChange={(e) => set("qty", Number(e.target.value))} />
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">Weight per unit (lb)
          <input className="input tnum" type="number" min={0} step={0.1} required value={form.weight} onChange={(e) => set("weight", Number(e.target.value))} />
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">Due time
          <input className="input tnum" type="time" required value={form.due} onChange={(e) => set("due", e.target.value)} />
        </label>
        <div className="flex items-end gap-4 pb-1">
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input className="h-5 w-5 accent-pine-800" type="checkbox" checked={form.cool} onChange={(e) => set("cool", e.target.checked)} />
            Coolant
          </label>
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input className="h-5 w-5 accent-pine-800" type="checkbox" checked={form.urgent} onChange={(e) => set("urgent", e.target.checked)} />
            Urgent
          </label>
        </div>
        <label className="grid gap-1.5 text-sm font-semibold">Contact
          <input className="input" value={form.contact} onChange={(e) => set("contact", e.target.value)} placeholder="Receiving contact" />
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">Phone
          <input className="input" type="tel" value={form.phone} onChange={(e) => set("phone", e.target.value)} placeholder="Contact phone" />
        </label>
        <label className="grid gap-1.5 text-sm font-semibold sm:col-span-2">Contents
          <textarea className="input min-h-[64px]" rows={2} value={form.description} onChange={(e) => set("description", e.target.value)} />
        </label>
        <label className="grid gap-1.5 text-sm font-semibold sm:col-span-2">Instructions
          <textarea className="input min-h-[64px]" rows={2} value={form.instructions} onChange={(e) => set("instructions", e.target.value)} />
        </label>
      </div>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <button className="btn btn-primary flex-1" type="submit" disabled={busy} aria-busy={busy}>
          {busy ? "Saving…" : "Save changes"}
        </button>
        <button className="btn" type="button" onClick={onDone} disabled={busy}>Cancel</button>
      </div>
      <datalist id="edit-sites">
        {SITES.map((site) => <option key={site} value={site} />)}
      </datalist>
    </form>
  );
}

export function QuickOrderForm({ onDone }: { onDone: () => void }) {
  const { quickOrder } = useStore();
  const [f, setF] = useState({ from: "", to: "", cargo: "", qty: 1, weight: 8, due: "14:30", mins: 45, cool: false });
  const set = (k: string, v: string | number | boolean) => setF((p) => ({ ...p, [k]: v }));
  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        const [h, m] = f.due.split(":").map(Number);
        void quickOrder({
          from: f.from, to: f.to, cargo: f.cargo,
          qty: +f.qty, weight: +f.weight, cool: f.cool,
          mins: +f.mins, due: h * 60 + m,
        }).then((ok) => {
          if (ok) onDone();
        });
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1.5 text-sm font-semibold">Pickup facility
          <input className="input" required value={f.from} placeholder="e.g. North clinic" onChange={(e) => set("from", e.target.value)} />
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">Receiving facility
          <input className="input" required value={f.to} placeholder="e.g. Central laboratory" onChange={(e) => set("to", e.target.value)} />
        </label>
      </div>
      <label className="grid gap-1.5 text-sm font-semibold">Cargo description
        <input className="input" required value={f.cargo} placeholder="e.g. Surgical Instruments & Trays" onChange={(e) => set("cargo", e.target.value)} />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="grid gap-1.5 text-sm font-semibold">Totes
          <input className="input tnum" type="number" min={1} value={f.qty} onChange={(e) => set("qty", +e.target.value)} />
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">Heaviest unit (lb)
          <input className="input tnum" type="number" min={1} value={f.weight} onChange={(e) => set("weight", +e.target.value)} />
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">Due today
          <input className="input tnum" type="time" value={f.due} onChange={(e) => set("due", e.target.value)} />
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">Route min
          <input className="input tnum" type="number" min={1} value={f.mins} onChange={(e) => set("mins", +e.target.value)} />
        </label>
      </div>
      <label className="flex min-h-[48px] cursor-pointer items-center gap-2.5 rounded-xl bg-sand px-3.5 text-sm font-semibold ring-1 ring-ink/10">
        <input type="checkbox" className="h-5 w-5 accent-pine-800" checked={f.cool} onChange={(e) => set("cool", e.target.checked)} /> ❄ Requires coolant
      </label>
      <button className="btn btn-primary btn-lg">Create order</button>
    </form>
  );
}

function shortDateTime(iso?: string): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

function toLocalInput(iso?: string): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const toIso = (value: string): string | undefined => {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
};

function WaitingForm({
  order,
  isCorrection,
  onSubmit,
}: {
  order: Order;
  isCorrection: boolean;
  onSubmit: (input: WaitingInput) => Promise<boolean>;
}) {
  const [arrival, setArrival] = useState(toLocalInput(order.waitArrival));
  const [start, setStart] = useState(toLocalInput(order.waitStart));
  const [end, setEnd] = useState(toLocalInput(order.waitEnd));
  const [reason, setReason] = useState(order.waitReason ?? "");
  const [explanation, setExplanation] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const minutes =
    start && end
      ? Math.max(0, Math.round((new Date(end).getTime() - new Date(start).getTime()) / 60000))
      : 0;

  return (
    <form
      className="mt-2 grid gap-2 rounded-xl bg-sand/60 p-3"
      onSubmit={async (event) => {
        event.preventDefault();
        setErr("");
        if (!reason.trim()) {
          setErr("Enter the reason for the delay.");
          return;
        }
        if (isCorrection && !explanation.trim()) {
          setErr("Explain the correction so the original values stay auditable.");
          return;
        }
        setBusy(true);
        const ok = await onSubmit({
          orderId: order.id,
          arrival: toIso(arrival),
          waitStart: toIso(start),
          waitEnd: toIso(end),
          waitMinutes: minutes,
          reason: reason.trim(),
          explanation: explanation.trim() || undefined,
        });
        setBusy(false);
        if (ok) setExplanation("");
      }}
    >
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="grid gap-1 text-[12px] font-semibold">Arrival
          <input className="input !min-h-[38px] text-[13px]" type="datetime-local" value={arrival} onChange={(e) => setArrival(e.target.value)} />
        </label>
        <label className="grid gap-1 text-[12px] font-semibold">Waiting start
          <input className="input !min-h-[38px] text-[13px]" type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />
        </label>
        <label className="grid gap-1 text-[12px] font-semibold">Waiting end
          <input className="input !min-h-[38px] text-[13px]" type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} />
        </label>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="grid gap-1 text-[12px] font-semibold">Reason for delay
          <input className="input !min-h-[38px] text-[13px]" required value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Dock unavailable, paperwork…" />
        </label>
        <label className="grid gap-1 text-[12px] font-semibold">Billable time
          <input className="input !min-h-[38px] bg-white text-[13px]" value={`${minutes} min`} readOnly />
        </label>
      </div>
      {isCorrection && (
        <label className="grid gap-1 text-[12px] font-semibold">Correction explanation
          <input className="input !min-h-[38px] text-[13px]" value={explanation} onChange={(e) => setExplanation(e.target.value)} placeholder="Why the recorded times changed" />
        </label>
      )}
      {err && <p role="alert" className="text-[12px] font-semibold text-red-700">{err}</p>}
      <button className="btn btn-sm" type="submit" disabled={busy} aria-busy={busy}>
        {busy ? "Saving…" : isCorrection ? "Save correction" : "Record waiting"}
      </button>
    </form>
  );
}
