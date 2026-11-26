"use client";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { queue } from "@/lib/dispatch";
import { money, sum, timeOf } from "@/lib/seed";
import { Card, EmptyState, SectionHeader, StatusBadge } from "./ui";

export function MyRoute() {
  const { db, driverIdx, setActiveOrder, serverMode } = useStore();
  // Server mode already returns the 70% share as the value.
  const share = serverMode ? 1 : 0.7;
  const stops = queue(db, driverIdx);
  if (!stops.length) return <Card><EmptyState icon="✓" title="Route clear" body="No open stops assigned. Dispatch will push new work here." /></Card>;

  const [first, ...rest] = stops;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="grid min-w-0 content-start gap-3">
        {/* Next-stop hero — core driver-app pattern: one primary action */}
        <div className="overflow-hidden rounded-2xl border border-pine-800/20 bg-pine-950 p-5 text-white shadow-pop sm:p-6">
          <div className="flex items-center justify-between gap-2">
            <span className="label !text-lime-soft">Up next · Stop 1 of {stops.length}</span>
            <StatusBadge status={first.status} />
          </div>
          <h2 className="mt-2 text-[24px] font-bold leading-tight tracking-tight sm:text-[28px]">{first.to}</h2>
          <p className="mt-1 text-[13.5px] text-white/70">
            {first.from} → {first.to} · {first.cargo} · {first.qty} totes · Due {timeOf(first.due)}
          </p>
          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
            {[
              [timeOf(first.due), "due"],
              [timeOf(630 + first.mins), "eta"],
              [`${first.mi} mi`, "leg"],
            ].map(([v, l]) => (
              <div key={l} className="rounded-xl bg-white/10 px-2 py-2.5 ring-1 ring-white/10">
                <div className="tnum text-[15px] font-bold">{v}</div>
                <div className="text-[11px] font-medium uppercase tracking-wider text-white/60">{l}</div>
              </div>
            ))}
          </div>
          <div className="mt-4 flex gap-2">
            <button className="btn btn-lg flex-1 !border-transparent !bg-lime-soft !text-pine-950 hover:!bg-white" onClick={() => setActiveOrder(first.id)}>
              Open stop →
            </button>
          </div>
        </div>

        {/* Remaining timeline */}
        {rest.length > 0 && (
          <div className="relative grid gap-3 pl-1">
            <div className="timeline-rail" aria-hidden />
            {rest.map((o, idx) => (
              <div key={o.id} className="relative flex gap-3">
                <span className="z-10 mt-4 grid h-8 w-8 shrink-0 place-items-center rounded-full border-2 border-white bg-pine-100 text-[13px] font-bold text-pine-800 shadow-sm tnum">
                  {idx + 2}
                </span>
                <Card className="card-hover flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="truncate text-[15px] font-bold">{o.to}</h3>
                    <StatusBadge status={o.status} />
                  </div>
                  <p className="mt-1 text-[13px] text-muted">
                    {o.cargo} · {o.qty} totes · Due {timeOf(o.due)} · ETA {timeOf(630 + sum(stops.slice(0, idx + 2), (x) => x.mins))}
                  </p>
                  <button className="btn btn-sm mt-2.5 w-full sm:w-auto" onClick={() => setActiveOrder(o.id)}>
                    Open stop
                  </button>
                </Card>
              </div>
            ))}
          </div>
        )}
      </div>

      <aside className="grid content-start gap-4">
        <Card>
          <SectionHeader eyebrow="Today" title="Route summary" />
          <dl className="mt-3 space-y-2 text-[13.5px]">
            <div className="flex justify-between"><dt className="text-muted">Stops</dt><dd className="tnum font-bold">{stops.length}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Est. finish</dt><dd className="tnum font-bold">{timeOf(630 + sum(stops, (o) => o.mins))}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Projected share</dt><dd className="tnum font-bold">{money(sum(stops, (o) => o.value * share))}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Total miles</dt><dd className="tnum font-bold">{sum(stops, (o) => o.mi)} mi</dd></div>
          </dl>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-sand">
            <div className="h-full w-1/3 rounded-full bg-pine-700" />
          </div>
          <p className="mt-1.5 text-[12px] text-muted">1 of {stops.length} stops in progress</p>
        </Card>
        <Card>
          <SectionHeader title="Good to know" sub="Receiving entrances · confirm tote count with clerk." />
        </Card>
      </aside>
    </div>
  );
}

export function Instructions() {
  const { db, driverIdx, ackInstruction } = useStore();
  const items = db.msgs.filter((m) => m.driver === driverIdx);
  if (!items.length) return <Card><EmptyState icon="✉" title="No instructions" body="Dispatch instructions for your stops will appear here." /></Card>;
  const pending = items.filter((m) => !m.ack).length;
  return (
    <div className="grid gap-3">
      {pending > 0 && (
        <div className="flex items-center gap-3 rounded-2xl border border-amber-600/25 bg-amber-50 p-4 text-sm">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-amber-100 text-lg" aria-hidden>⚠</span>
          <div>
            <p className="font-bold text-amber-900">{pending} instruction{pending > 1 ? "s" : ""} need{pending > 1 ? "" : "s"} acknowledgement</p>
            <p className="text-[13px] text-amber-800/80">Tap Acknowledge once read — reminders stop automatically.</p>
          </div>
        </div>
      )}
      {items.map((m) => (
        <Card key={m.key} className={m.ack ? "" : "!border-amber-600/30"}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="label">NB-{m.id} · Dispatch instruction</div>
              <h2 className="mt-1 text-[16px] font-bold leading-snug">{m.text}</h2>
            </div>
            {m.ack ? <span className="badge badge-green shrink-0">✓ Read</span> : <span className="badge badge-amber shrink-0">● New</span>}
          </div>
          {!m.ack && (
            <button
              className="btn btn-primary mt-3 w-full sm:w-auto"
              onClick={() => { void ackInstruction(m.key); }}
            >
              Acknowledge
            </button>
          )}
        </Card>
      ))}
    </div>
  );
}

export function Ledger({ driver = false }: { driver?: boolean }) {
  const { db, driverIdx, serverMode } = useStore();
  // In server mode the API already returns the driver's 70% share as the
  // value; in local mode the share is derived here. Never double-apply.
  const share = driver && !serverMode ? 0.7 : 1;
  const orders = driver ? db.orders.filter((o) => o.driver === driverIdx) : db.orders;
  const open = orders.filter((o) => o.status !== "Delivered");
  const done = orders.filter((o) => o.status === "Delivered");
  const download = () => {
    const csv =
      "Order,Status,Value,Route miles\n" +
      orders.map((o) => [o.id, o.status, ((o.value || 0) * share).toFixed(2), o.mi].join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/plain" }));
    a.download = "new-breed-ledger.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {[
          ["Delivered", money(sum(done, (o) => o.value) * share), `${done.length} stops`],
          ["Open", money(sum(open, (o) => o.value) * share), `${open.length} stops`],
          ["Route miles", String(sum(orders, (o) => o.mi)), "estimated"],
        ].map(([l, v, h]) => (
          <Card key={l} className="!p-4">
            <div className="text-[12px] font-medium text-muted">{l}</div>
            <div className="tnum text-[22px] font-bold tracking-tight">{v}</div>
            <div className="text-[12px] text-muted">{h}</div>
          </Card>
        ))}
      </div>
      <Card className="!p-0 overflow-hidden">
        <div className="p-4 sm:p-5 pb-2">
          <SectionHeader
            eyebrow={driver ? "Earnings" : "Ledger"}
            title={driver ? "Driver earnings & mileage" : "Order values"}
            sub={driver ? "70% agreement · mileage is estimated" : undefined}
            action={<button className="btn btn-sm" onClick={download}>⬇ Export CSV</button>}
          />
        </div>
        <div className="divide-y divide-ink/[0.07]">
          {orders.map((o) => (
            <div key={o.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-bold">NB-{o.id} · {o.to}</div>
                <div className="text-[12.5px] text-muted">{driver ? `${o.mi} route miles` : o.cargo}</div>
              </div>
              <StatusBadge status={o.status} />
              <span className="tnum w-20 text-right text-sm font-bold">{money(o.value * share)}</span>
            </div>
          ))}
          {orders.length === 0 && <div className="p-4"><EmptyState title="No orders yet" /></div>}
        </div>
      </Card>
    </div>
  );
}

export function ReadinessEditor({ index, onDone }: { index: number; onDone: () => void }) {
  const { db, saveReadiness } = useStore();
  const d = db.drivers[index];
  const [lift, setLift] = useState(d.lift);
  const [cap, setCap] = useState(d.cap);
  const [cool, setCool] = useState(d.cool);
  const [uniform, setUniform] = useState(d.uniform);
  const [clear, setClear] = useState(d.clear);
  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        void saveReadiness(index, { lift, cap, cool, uniform, clear }).then((ok) => {
          if (ok) onDone();
        });
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1.5 text-sm font-semibold">Lift limit (lb)
          <input className="input tnum" type="number" min={1} value={lift} onChange={(e) => setLift(+e.target.value)} required />
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">Tote capacity
          <input className="input tnum" type="number" min={1} value={cap} onChange={(e) => setCap(+e.target.value)} required />
        </label>
      </div>
      <div className="grid gap-2 rounded-xl bg-sand p-3">
        {[
          ["Coolant verified", cool, setCool, "❄"],
          ["Uniform ready", uniform, setUniform, "🦺"],
          ["Client clearance verified", clear, setClear, "✓"],
        ].map(([label, v, set, icon]) => (
          <label key={label as string} className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-lg bg-white px-3 py-2 text-sm font-medium shadow-sm ring-1 ring-ink/10">
            <input type="checkbox" className="h-5 w-5 accent-pine-800" checked={v as boolean} onChange={(e) => (set as (b: boolean) => void)(e.target.checked)} />
            <span aria-hidden>{icon as string}</span> {label as string}
          </label>
        ))}
      </div>
      <div className="flex gap-2">
        <button className="btn flex-1" type="button" onClick={onDone}>Cancel</button>
        <button className="btn btn-primary flex-1">Save profile</button>
      </div>
    </form>
  );
}
