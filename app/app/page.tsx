"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Header } from "@/components/Header";
import { Stat } from "@/components/ui";
import { Cases, DispatchBoard, FleetView } from "@/components/Dispatch";
import { Instructions, Ledger, MyRoute } from "@/components/Driver";
import { ClientPortal, Contracts, NewRequestForm } from "@/components/Client";
import { Administration, Benefits, Financials, ReviewChecklist, TeamMessages } from "@/components/Ops";
import { ClientManagement } from "@/components/ClientManagement";
import { Invoices } from "@/components/Invoices";
import { AuditLog } from "@/components/Audit";
import { OrderDialog, QuickOrderForm } from "@/components/OrderDialog";
import { ManageContract, Modal, RegisterClient, TermsForm } from "@/components/AdminDialogs";
import { GlobalBusy, Toasts } from "@/components/Feedback";
import { useStore } from "@/lib/store";
import { allowedTabs, can } from "@/lib/auth";
import { isClientRole } from "@/lib/types";
import { queue } from "@/lib/dispatch";
import { money, sum, timeOf } from "@/lib/seed";

type Dialog =
  | null
  | { k: "new-request" }
  | { k: "quick-order" }
  | { k: "register" }
  | { k: "manage"; i: number }
  | { k: "terms"; i: number; t: number };

const TAB_ICONS: Record<string, string> = {
  "Dispatch board": "▦",
  Fleet: "🚐",
  Exceptions: "⚠",
  "Team messages": "✉",
  "Driver benefits": "★",
  Financials: "$",
  Invoices: "🧾",
  "Audit log": "🗂",
  Administration: "⚙",
  "Client Management": "◫",
  "Customized Service Arrangements": "◈",
  "Review checklist": "✓",
  "My route": "◎",
  Instructions: "✉",
  "My ledger": "$",
  Vehicle: "🚐",
};

export default function DashboardPage() {
  const s = useStore();
  const { db, role, tab, setTab, driverIdx, clientIndex, organizationId, serverMode, ready, notice, dismissNotice, refresh } = s;
  const [dialog, setDialog] = useState<Dialog>(null);

  const isDriver = role === "Driver";
  // Server mode returns the driver's 70% share as the value already.
  const share = isDriver && !serverMode ? 0.7 : 1;
  const tabs = useMemo(() => allowedTabs(role, db.financial), [role, db.financial]);

  // If the stored tab isn't allowed for this fixed role, fall back safely.
  useEffect(() => {
    if (isClientRole(role)) return;
    if (!tabs.includes(tab)) setTab(tabs[0] ?? "Dispatch board");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, tabs.join("|")]);

  const orders = useMemo(
    () => (isDriver ? db.orders.filter((o) => o.driver === driverIdx) : db.orders),
    [db.orders, isDriver, driverIdx]
  );
  const open = orders.filter((o) => o.status !== "Delivered" && o.status !== "Draft" && o.status !== "Cancelled");
  const routeQueue = isDriver ? queue(db, driverIdx) : [];
  const unread = db.msgs.filter((m) => m.driver === driverIdx && !m.ack).length;
  const clientAccount = db.clients[clientIndex] ?? db.clients.find((c) => c.id === organizationId) ?? db.clients[0];
  const clientAccountIdx = clientAccount ? db.clients.indexOf(clientAccount) : -1;
  const attention = db.orders.filter((o) => o.issue || o.status === "Pending review").length;

  const tabCount = (t: string): number | null => {
    if (t === "My route") return routeQueue.length;
    if (t === "Instructions") return unread || null;
    if (t === "Exceptions") return attention || null;
    if (t === "Dispatch board") return open.length || null;
    if (t === "Team messages") {
      const me = role === "Driver" ? "d" + driverIdx : role.toLowerCase();
      const n = db.team.posts.filter((p) => p.to.includes(me) && !p.read.includes(me)).length;
      return n || null;
    }
    return null;
  };

  const title =
    isClientRole(role) ? "Client portal"
    : isDriver ? "Driver workspace"
    : tab === "Dispatch board" ? "Dispatch desk"
    : tab;

  // Breadcrumbs use the active section, not the generic workspace title.
  const sectionLabel =
    isClientRole(role) ? "Client portal"
    : tab === "Dispatch board" ? "Dispatch desk"
    : tab;

  const subtitle =
    isClientRole(role) ? "Request, track and review medical deliveries"
    : isDriver ? `${db.drivers[driverIdx]?.name ?? "Driver"} · ${routeQueue.length} stops · finish ~${timeOf(630 + sum(routeQueue, (o) => o.mins))}`
    : "Live orders, fleet and exceptions across the specialized network";

  const showFinancials = can(role, "financials", db.financial);
  const showAdmin = can(role, "admin");
  const canOrderOps = can(role, "quick-order");

  const renderBody = () => {
    if (isClientRole(role)) return <ClientPortal onNew={() => setDialog({ k: "new-request" })} />;
    // Server layout guarantees a profile; these guards stop forced-tab access.
    if (tab === "Financials" && !showFinancials)
      return <div className="card"><h2 className="section-title">Not authorized</h2><p className="section-sub">Order values are restricted to Admin, or Manager when enabled.</p></div>;
    if ((tab === "Administration" || tab === "Customized Service Arrangements") && !showAdmin)
      return <div className="card"><h2 className="section-title">Not authorized</h2><p className="section-sub">This section is restricted to Manager and Admin.</p></div>;
    // Forced/stale tabs must never fall back to an ops surface for drivers.
    if (!tabs.includes(tab)) return isDriver ? <MyRoute /> : <DispatchBoard />;

    switch (tab) {
      case "Dispatch board": return <DispatchBoard />;
      case "Fleet": return <FleetView />;
      case "Vehicle": return <FleetView driverOnly />;
      case "Exceptions":
        return (
          <div className="card"><div className="label">Exceptions</div><h2 className="section-title mt-0.5">Service cases &amp; confirmation review</h2><p className="section-sub">Resolve location mismatches and approve queued evidence.</p><div className="mt-3"><Cases /></div></div>
        );
      case "My route": return <MyRoute />;
      case "Instructions": return <Instructions />;
      case "My ledger": return <Ledger driver />;
      case "Financials": return <Financials />;
      case "Invoices": return <Invoices />;
      case "Audit log": return <AuditLog />;
      case "Administration": return <Administration onAddClient={() => setDialog({ k: "register" })} onOpenClientManagement={() => setTab("Client Management")} />;
      case "Client Management": return <ClientManagement onAddClient={() => setDialog({ k: "register" })} />;
      case "Customized Service Arrangements": return <Contracts onManage={(i) => setDialog({ k: "manage", i })} />;
      case "Team messages": return <TeamMessages />;
      case "Driver benefits": return <Benefits />;
      case "Review checklist": return <ReviewChecklist />;
      default: return <DispatchBoard />;
    }
  };

  const loading = serverMode && !ready;

  if (loading) {
    return (
      <div className="min-h-dvh">
        <Header />
        <main className="mx-auto max-w-[1280px] px-4 py-10 sm:px-6" aria-busy="true" aria-live="polite">
          {notice ? (
            <div className="card" role="alert">
              <div className="label">Workspace unavailable</div>
              <h1 className="section-title mt-1">Couldn&apos;t load your workspace</h1>
              <p className="section-sub">{notice}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  className="btn btn-primary"
                  onClick={() => { dismissNotice(); void refresh(); }}
                >
                  Try again
                </button>
              </div>
            </div>
          ) : (
            <div className="card" aria-label="Loading workspace">
              <div className="label">Loading</div>
              <h1 className="section-title mt-1">Opening your workspace…</h1>
              <div className="mt-4 grid gap-2" aria-hidden>
                <div className="h-4 animate-pulse rounded-lg bg-ink/10" />
                <div className="h-4 w-3/4 animate-pulse rounded-lg bg-ink/10" />
                <div className="h-4 w-1/2 animate-pulse rounded-lg bg-ink/10" />
              </div>
            </div>
          )}
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-dvh">
      <GlobalBusy />
      <Header />
      <main className="mx-auto max-w-[1280px] px-4 pb-28 sm:px-6 sm:pb-12">
        {/* Page hero — compact ops-console style */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-5 sm:pt-7">
          <div className="min-w-0">
            <nav aria-label="Breadcrumb" className="min-w-0">
              <ol className="flex min-w-0 items-center gap-1.5 text-[12px] font-medium text-muted">
                <li className="shrink-0">
                  <Link href="/app" className="transition hover:text-ink">Portal</Link>
                </li>
                <li aria-hidden className="shrink-0 text-ink/30">/</li>
                <li className="shrink-0 text-ink/70">{role}</li>
                <li aria-hidden className="shrink-0 text-ink/30">/</li>
                <li className="min-w-0 truncate text-ink" aria-current="page" title={sectionLabel}>
                  {sectionLabel}
                </li>
                <li className="ml-1 hidden shrink-0 items-center gap-1 rounded-full bg-pine-100 px-2 py-0.5 text-[11px] font-bold text-pine-800 md:inline-flex">
                  <span className="dot bg-emerald-500" /> Fixed account · 10:30 AM
                </li>
              </ol>
            </nav>
            <h1 className="mt-1.5 text-[26px] font-bold leading-tight tracking-tight text-ink sm:text-[32px]">
              {title}
            </h1>
            <p className="mt-0.5 max-w-[60ch] text-[13.5px] text-muted">{subtitle}</p>
          </div>
          <div className="flex w-full gap-2 sm:w-auto">
            {isClientRole(role) ? (
              <button className="btn btn-primary flex-1 sm:flex-none" onClick={() => setDialog({ k: "new-request" })}>+ New request</button>
            ) : isDriver ? null : (
              <>
                {canOrderOps && (
                  <>
                    <button className="btn flex-1 sm:flex-none" onClick={() => setDialog({ k: "quick-order" })}>＋ Quick order</button>
                    <button className="btn btn-primary btn-lg sm:!min-h-[44px] sm:!text-sm flex-1 sm:flex-none" onClick={() => setDialog({ k: "new-request" })}>＋ New request</button>
                  </>
                )}
              </>
            )}
          </div>
        </div>

        {/* KPI strip */}
        <section
          aria-label="Key metrics"
          className="mt-4 grid grid-cols-2 overflow-hidden rounded-2xl border border-ink/[0.08] bg-white shadow-card [&>*]:border-ink/[0.07] max-sm:[&>*:nth-child(n+3)]:border-t max-sm:[&>*:nth-child(odd)]:border-r sm:grid-cols-4 sm:[&>*+*]:border-l"
        >
          {isClientRole(role) ? (
            <>
              <Stat label="Customized services" value={String(Object.keys(clientAccount?.rates || {}).length)} icon="◈" tone="blue" hint="Active rate cards" />
              <Stat label="Delivery stops" value={String(db.orders.filter((o) => o.account === clientAccountIdx).length)} icon="📦" hint="This review period" />
              <Stat label="Delivered" value={String(db.orders.filter((o) => o.account === clientAccountIdx && o.status === "Delivered").length)} icon="✓" tone="green" hint="Delivery confirmed" />
              <Stat label="Account" value={clientAccount?.active ? "Active" : "Pending"} icon="●" tone={clientAccount?.active ? "green" : "amber"} hint={clientAccount?.name ?? ""} />
            </>
          ) : isDriver ? (
            <>
              <Stat label="My open stops" value={String(open.length)} icon="◎" hint={`${routeQueue.length} in optimized order`} />
              <Stat label="Est. finish" value={timeOf(630 + sum(open, (o) => o.mins))} icon="◷" hint="Includes dwell time" />
              <Stat label="Projected share" value={money(sum(open, (o) => o.value * share))} icon="$" tone="green" hint="70% agreement" />
              <Stat label="Unread instructions" value={String(unread)} icon="✉" tone={unread ? "amber" : "pine"} hint={unread ? "Tap Instructions" : "All caught up"} />
            </>
          ) : (
            <>
              <Stat label="Active orders" value={String(open.length)} icon="📦" tone="blue" hint={`${orders.filter((o) => o.status === "Unassigned").length} unassigned`} />
              <Stat label="In transit" value={String(orders.filter((o) => o.status === "In transit").length)} icon="🚐" tone="violet" hint="Live on road" />
              <Stat label="Delivered today" value={String(orders.length - open.length)} icon="✓" tone="green" hint="Delivery confirmed" />
              <Stat label="Drivers online" value={`${db.drivers.filter((d) => d.online).length} / ${db.drivers.length}`} icon="●" hint={attention ? `${attention} need review` : "Fleet ready"} tone={attention ? "amber" : "pine"} />
            </>
          )}
        </section>

        {/* Tabs — only allowed tabs render */}
        {tabs.length > 0 && !isClientRole(role) && (
          <div className="sticky top-16 z-20 -mx-4 bg-sand/95 px-4 backdrop-blur sm:mx-0 sm:px-0">
            <div className="mt-3 flex gap-5 overflow-x-auto border-b border-ink/10 nice-scroll" role="tablist" aria-label="Workspace sections">
              {tabs.map((t) => {
                const c = tabCount(t);
                return (
                  <button
                    key={t}
                    role="tab"
                    aria-selected={tab === t}
                    className={`tab-btn ${tab === t ? "tab-btn-on" : ""}`}
                    onClick={() => setTab(t)}
                  >
                    <span aria-hidden className="text-[13px] opacity-70">{TAB_ICONS[t] ?? "·"}</span>
                    {t}
                    {c !== null && <span className="tab-count">{c}</span>}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Body */}
        <div className="mt-4 sm:mt-5">
          {renderBody()}
        </div>

        {notice && (
          <div role="alert" className="mt-4 flex items-start gap-3 rounded-2xl border border-amber-600/25 bg-amber-50 p-4 text-sm text-amber-900">
            <span aria-hidden className="text-base">⚠</span>
            <p className="min-w-0 flex-1">{notice}</p>
            <button className="btn btn-sm shrink-0" onClick={dismissNotice}>Dismiss</button>
          </div>
        )}

        <footer className="mt-8 flex flex-wrap items-center gap-2 border-t border-ink/10 pt-4 text-[12.5px] text-muted">
          {!serverMode && (
            <button className="btn btn-sm ml-auto" onClick={() => { if (confirm("Reset demo data?")) { void s.resetDemo(); } }}>Reset demo</button>
          )}
        </footer>
      </main>

      {/* Mobile bottom nav — driver-first */}
      {isDriver && (
        <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-ink/10 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:hidden" aria-label="Driver sections">
          <div className="grid grid-cols-4 px-1">
            {[
              ["My route", "◎", `Route${routeQueue.length ? ` · ${routeQueue.length}` : ""}`],
              ["Instructions", "✉", unread ? `Inbox · ${unread}` : "Inbox"],
              ["My ledger", "$", "Pay"],
              ["Team messages", "◍", "Team"],
            ].map(([t, icon, short]) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                aria-current={tab === t ? "page" : undefined}
                className={`flex min-h-[60px] flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-bold ${tab === t ? "text-pine-900" : "text-muted"}`}
              >
                <span className={`relative grid h-7 w-12 place-items-center rounded-full text-[15px] ${tab === t ? "bg-pine-800 text-white" : "bg-transparent"}`} aria-hidden>
                  {icon}
                  {t === "Instructions" && unread > 0 && (
                    <span className="absolute -right-0.5 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white tnum">{unread}</span>
                  )}
                </span>
                {short}
              </button>
            ))}
          </div>
        </nav>
      )}

      <OrderDialog />
      <Toasts />

      {dialog?.k === "new-request" && (
          <Modal title="New delivery request" sub="Multi-stop pricing uses the client's customized service terms." onClose={() => setDialog(null)}>
          <NewRequestForm onDone={() => setDialog(null)} />
        </Modal>
      )}
      {dialog?.k === "quick-order" && canOrderOps && (
          <Modal title="Quick order" sub="Single stop, no customized pricing." onClose={() => setDialog(null)}>
          <QuickOrderForm onDone={() => setDialog(null)} />
        </Modal>
      )}
      {dialog?.k === "register" && showAdmin && (
          <Modal title="Add client" sub="Accounts start pending until an arrangement is activated." onClose={() => setDialog(null)}>
          <RegisterClient onDone={() => setDialog(null)} />
        </Modal>
      )}
      {dialog?.k === "manage" && showAdmin && (
          <Modal title={db.clients[dialog.i]?.name || "Manage arrangement"} sub="Negotiated terms · submitted orders keep quoted prices." onClose={() => setDialog(null)}>
          <ManageContract index={dialog.i} onTerms={(t) => setDialog({ k: "terms", i: dialog.i, t })} />
        </Modal>
      )}
      {dialog?.k === "terms" && showAdmin && (
        <Modal title="Service pricing" sub="Base + mileage, tiered per-stop discount." onClose={() => setDialog({ k: "manage", i: dialog.i })}>
          <TermsForm clientIdx={dialog.i} termIdx={dialog.t} onDone={() => setDialog({ k: "manage", i: dialog.i })} />
        </Modal>
      )}
    </div>
  );
}
