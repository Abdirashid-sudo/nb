"use client";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { can } from "@/lib/auth";
import { queue } from "@/lib/dispatch";
import { sum, timeOf } from "@/lib/seed";
import { Avatar, Card, EmptyState, FleetMap, SectionHeader, StatusBadge } from "./ui";

const FILTERS = ["All", "Unassigned", "Assigned", "In transit", "Delivered", "Pending review", "Draft"] as const;
const DATE_FILTERS = ["All dates", "Today", "Last 7 days"] as const;

function dueTone(due: number) {
  const now = 630; // demo clock 10:30
  const left = due - now;
  if (left < 0) return "text-red-700 font-bold";
  if (left <= 45) return "text-amber-800 font-bold";
  return "text-ink/70 tnum";
}

export function DispatchBoard() {
  const { db, filter, setFilter, setActiveOrder, submitOrder } = useStore();
  const [dateFilter, setDateFilter] = useState<(typeof DATE_FILTERS)[number]>("All dates");
  const inDateRange = (createdAt?: string) => {
    if (dateFilter === "All dates" || !createdAt) return true;
    const created = new Date(createdAt);
    if (Number.isNaN(created.getTime())) return true;
    if (dateFilter === "Today") return created.toDateString() === new Date().toDateString();
    return Date.now() - created.getTime() <= 7 * 24 * 60 * 60 * 1000;
  };
  const visibleOrders = db.orders.filter((o) => inDateRange(o.createdAt));
  const orders = visibleOrders.filter((o) => filter === "All" || o.status === filter);
  const counts = Object.fromEntries(
    FILTERS.map((f) => [f, f === "All" ? visibleOrders.length : visibleOrders.filter((o) => o.status === f).length])
  );

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0">
        <Card className="!p-0 overflow-hidden">
          <div className="p-4 sm:p-5 pb-3">
            <SectionHeader
              eyebrow="Live queue"
              title="Order queue"
              sub={`${orders.length} stops · sorted by due time`}
              action={
                <span className="tnum hidden rounded-lg bg-sand px-2 py-1 text-[12px] font-bold text-muted sm:inline">
                  10:30 AM
                </span>
              }
            />
            {/* Filter chips — standard dispatch pattern beats a dropdown */}
            <div className="mt-3 flex items-center gap-1.5 overflow-x-auto nice-scroll pb-1" role="group" aria-label="Filter by date">
              {DATE_FILTERS.map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setDateFilter(option)}
                  className={`shrink-0 rounded-full px-2.5 py-1.5 text-[12px] font-semibold ring-1 ring-inset transition ${
                    dateFilter === option
                      ? "bg-ink text-white ring-ink"
                      : "bg-white text-muted ring-ink/10 hover:ring-ink/25"
                  }`}
                >
                  {option}
                </button>
              ))}
            </div>
            <div className="mt-2 flex gap-1.5 overflow-x-auto nice-scroll pb-1" role="tablist" aria-label="Filter by status">
              {FILTERS.map((f) => (
                <button
                  key={f}
                  role="tab"
                  aria-selected={filter === f}
                  onClick={() => setFilter(f)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-2 text-[13px] font-semibold ring-1 ring-inset transition ${
                    filter === f
                      ? "bg-pine-800 text-white ring-pine-800"
                      : "bg-white text-ink/70 ring-ink/10 hover:ring-ink/25"
                  }`}
                >
                  {f}
                  <span className={`tnum rounded-full px-1.5 text-[11px] font-bold ${filter === f ? "bg-white/20" : "bg-ink/[0.07]"}`}>
                    {counts[f]}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Desktop table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-[13.5px]">
              <thead>
                <tr className="bg-sand/70 text-left text-[11px] font-bold uppercase tracking-wider text-muted">
                  <th className="px-4 py-2.5 font-bold">Order / destination</th>
                  <th className="px-2 py-2.5 font-bold">Status</th>
                  <th className="px-2 py-2.5 font-bold">Driver</th>
                  <th className="px-2 py-2.5 font-bold text-right">Due</th>
                  <th className="px-4 py-2.5" />
                </tr>
              </thead>
              <tbody>
                {orders.map((o) => (
                  <tr key={o.id} className="row-hover border-t border-ink/[0.07]">
                    <td className="px-4 py-3">
                      <div className="font-bold text-ink">{o.to}</div>
                      <div className="mt-0.5 text-[12px] text-muted">
                        <span className="tnum font-semibold">NB-{o.id}</span> · {o.cargo} · {o.qty} totes
                      </div>
                    </td>
                    <td className="px-2 py-3"><StatusBadge status={o.status} /></td>
                    <td className="px-2 py-3 text-[13px] text-ink/70">
                      {o.driver !== null ? db.drivers[o.driver]?.name ?? "—" : <span className="text-muted">— unassigned</span>}
                    </td>
                    <td className={`px-2 py-3 text-right text-[13px] ${dueTone(o.due)}`}>{timeOf(o.due)}</td>
                    <td className="px-4 py-3 text-right">
                      {o.status === "Draft" ? (
                        <button className="btn btn-sm btn-primary" onClick={() => { void submitOrder(o.id); }}>Submit</button>
                      ) : null}
                      <button className="btn btn-sm ml-1" onClick={() => setActiveOrder(o.id)}>Open →</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {orders.length === 0 && (
              <div className="p-4"><EmptyState title="No orders in this view" body="Try a different status filter." /></div>
            )}
          </div>

          {/* Mobile cards — thumb-friendly 2-line pattern */}
          <div className="grid gap-2 p-3 md:hidden">
            {orders.map((o) => (
              <button
                key={o.id}
                onClick={() => setActiveOrder(o.id)}
                className="rounded-xl border border-ink/10 bg-white p-3.5 text-left shadow-sm active:bg-pine-50"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-[15px] font-bold">{o.to}</span>
                  <StatusBadge status={o.status} />
                </div>
                <div className="mt-1 flex items-center justify-between gap-2 text-[13px] text-muted">
                  <span className="truncate">NB-{o.id} · {o.cargo}</span>
                  <span className={`shrink-0 ${dueTone(o.due)}`}>{timeOf(o.due)}</span>
                </div>
                {o.status === "Draft" && (
                  <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-ink/[0.07] pt-1.5">
                    <span className="text-[11.5px] font-semibold text-amber-800">Draft — not submitted</span>
                    <span className="btn btn-sm btn-primary !min-h-[32px]" role="button">Submit</span>
                  </div>
                )}
              </button>
            ))}
            {orders.length === 0 && <EmptyState title="No orders in this view" />}
          </div>
        </Card>
      </div>

      <aside className="grid content-start gap-4">
        <Card>
          <SectionHeader eyebrow="Live map" title="Specialized network" sub="Coverage" />
          <div className="mt-3"><FleetMap /></div>
          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
            {[
              [String(db.drivers.filter((d) => d.online).length), "online"],
              [String(db.orders.filter((o) => o.status === "Unassigned").length), "unassigned"],
              [String(db.orders.filter((o) => o.issue).length), "cases"],
            ].map(([v, l]) => (
              <div key={l} className="rounded-xl bg-sand px-2 py-2">
                <div className="tnum text-lg font-bold leading-6">{v}</div>
                <div className="text-[11px] font-medium text-muted">{l}</div>
              </div>
            ))}
          </div>
        </Card>
        <Card>
          <SectionHeader
            eyebrow="Exceptions"
            title="Needs attention"
            sub="Cases & confirmation review"
            action={<span className="tab-count">{db.orders.filter((o) => o.issue || o.status === "Pending review").length}</span>}
          />
          <div className="mt-2"><Cases compact /></div>
        </Card>
      </aside>
    </div>
  );
}

export function Cases({ compact = false }: { compact?: boolean }) {
  const { db, setActiveOrder } = useStore();
  const items = db.orders.filter((o) => o.issue || o.status === "Pending review");
  if (!items.length)
    return (
      <div className={compact ? "py-2" : ""}>
        <EmptyState icon="✓" title="All clear" body="No open service cases." />
      </div>
    );
  return (
    <div>
      {items.map((o) => (
        <div key={o.id} className="flex items-start gap-3 border-t border-ink/[0.07] py-3 first:border-t-0">
          <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-amber-100 text-[15px]" aria-hidden>⚠</span>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-bold">NB-{o.id} · {o.to}</div>
            <div className="mt-0.5 line-clamp-2 text-[13px] text-muted">{o.issue || "Evidence awaiting review"}</div>
            <div className="mt-1.5 flex items-center gap-2">
              <StatusBadge status={o.status} />
              <button className="btn btn-sm" onClick={() => setActiveOrder(o.id)}>Review case</button>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function FleetView({ driverOnly = false }: { driverOnly?: boolean }) {
  const { db, role, driverIdx, setActiveOrder, setDriverOnline } = useStore();
  const isDriver = role === "Driver";
  const isOps = role === "Dispatcher" || role === "Manager" || role === "Admin";
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {db.drivers.map((d, i) => {
        if (driverOnly && i !== driverIdx) return null;
        const q = queue(db, i);
        const finish = timeOf(630 + sum(q, (o) => o.mins));
        return (
          <Card key={d.name} className="card-hover flex flex-col">
            <div className="flex items-start gap-3">
              <Avatar name={d.name} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h2 className="truncate text-[16px] font-bold tracking-tight">{d.name}</h2>
                  <span className={`dot shrink-0 ${d.online ? "bg-emerald-500" : "bg-slate-300"}`} title={d.online ? "Online" : "Offline"} />
                </div>
                <p className="truncate text-[13px] text-muted">{d.car} · {d.cap} totes</p>
              </div>
              <span className={`badge ${d.online ? "badge-green" : "badge-gray"}`}>
                {d.online ? "Online" : "Offline"}
              </span>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-sand p-2.5 text-center">
              <div>
                <div className="tnum text-lg font-bold leading-6">{q.length}</div>
                <div className="text-[11px] font-medium text-muted">open stops</div>
              </div>
              <div>
                <div className="tnum text-lg font-bold leading-6">{finish}</div>
                <div className="text-[11px] font-medium text-muted">est. finish</div>
              </div>
            </div>

            <p className="mt-2 truncate text-[12.5px] text-muted">
              {d.cool ? "❄ Coolant ready" : "No coolant"} · {d.lift} lb lift
            </p>

            <div className="mt-auto flex flex-wrap gap-2 border-t border-ink/[0.07] pt-3">
              <button
                className="btn btn-sm flex-1"
                disabled={!q[0]}
                onClick={() => {
                  const first = q[0];
                  if (first) setActiveOrder(first.id);
                }}
              >
                {q[0] ? (isDriver ? "View my queue" : "View queue") : "No open stops"}
              </button>
              {(isOps || (isDriver && i === driverIdx)) && (
                <button
                  className="btn btn-sm"
                  onClick={() => { void setDriverOnline(i, !d.online); }}
                >
                  {d.online ? "Go offline" : "Go online"}
                </button>
              )}
            </div>
          </Card>
        );
      })}
      {db.drivers.length === 0 && (
        <div className="col-span-full">
          <EmptyState
            icon="🚐"
            title="No fleet accounts yet"
            body={
              can(role, "admin")
                ? "No fleet accounts have been added yet."
                : "The workspace is empty. Ask a manager or admin to load the fleet."
            }
          />
        </div>
      )}
    </div>
  );
}
