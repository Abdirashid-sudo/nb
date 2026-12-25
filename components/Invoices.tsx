"use client";
import { useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { money } from "@/lib/seed";
import type { Invoice } from "@/lib/types";
import { INVOICE_BILLING_TRIGGER, invoiceEligibility } from "@/lib/invoices";
import { Badge, Card, EmptyState, SectionHeader } from "./ui";

const iso = (date: Date) => date.toISOString().slice(0, 10);
const today = () => iso(new Date());
const monthStart = () => {
  const now = new Date();
  return iso(new Date(now.getFullYear(), now.getMonth(), 1));
};

export function Invoices() {
  const { db, generateInvoice, finalizeInvoice, adjustInvoice, pushToast } = useStore();
  const clients = db.clients;
  const [clientIdx, setClientIdx] = useState(0);
  const client = clients[clientIdx];
  const clientKey = client ? client.id ?? String(client.slot ?? clientIdx) : "";
  const [periodStart, setPeriodStart] = useState(monthStart());
  const [periodEnd, setPeriodEnd] = useState(today());
  const [busy, setBusy] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [adjustAmount, setAdjustAmount] = useState("");
  const [adjustReason, setAdjustReason] = useState("");

  const invoices = useMemo(
    () =>
      (db.invoices ?? [])
        .filter((invoice) => invoice.clientId === clientKey)
        .slice()
        .sort((a, b) => b.periodStart.localeCompare(a.periodStart)),
    [db.invoices, clientKey]
  );

  const delivered = db.orders.filter((order) => order.account === clientIdx && order.status === "Delivered");
  const totalSince = (days: number) => {
    const since = new Date();
    since.setDate(since.getDate() - days);
    const cutoff = since.toISOString();
    return delivered
      .filter((order) => !order.createdAt || order.createdAt >= cutoff)
      .reduce((sum, order) => sum + order.value, 0);
  };

  const openInvoice = invoices.find((invoice) => invoice.id === openId) ?? null;
  const eligibility = invoiceEligibility(
    db.orders,
    clientIdx,
    periodStart,
    periodEnd,
    db.invoices ?? []
  );

  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {[
          ["Today", money(totalSince(0)), "Delivered today"],
          ["Last 7 days", money(totalSince(7)), "Rolling week"],
          ["Last 30 days", money(totalSince(30)), "Rolling month"],
        ].map(([label, value, hint]) => (
          <Card key={label} className="!p-4">
            <div className="text-[12px] font-medium text-muted">{label}</div>
            <div className="tnum text-[22px] font-bold tracking-tight">{value}</div>
            <div className="text-[12px] text-muted">{hint}</div>
          </Card>
        ))}
      </div>

      <Card>
        <SectionHeader
          eyebrow="Billing"
          title="Generate an invoice"
          sub={`Billing trigger: ${INVOICE_BILLING_TRIGGER}. Bills delivered, not-yet-invoiced orders in the selected period. Finalizing publishes it to the client portal and prevents duplicate billing.`}
        />
        <div className="mt-3 grid gap-3 sm:grid-cols-4">
          <label className="grid gap-1.5 text-sm font-semibold sm:col-span-2">Client
            <select className="input" value={clientIdx} onChange={(e) => setClientIdx(+e.target.value)}>
              {clients.map((c, i) => <option key={c.name} value={i}>{c.name}{c.accountNumber ? ` · ${c.accountNumber}` : ""}</option>)}
            </select>
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">Period start
            <input className="input" type="date" value={periodStart} onChange={(e) => setPeriodStart(e.target.value)} />
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">Period end
            <input className="input" type="date" value={periodEnd} onChange={(e) => setPeriodEnd(e.target.value)} />
          </label>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button
            className="btn btn-primary"
            disabled={busy || eligibility.eligible.length === 0}
            onClick={async () => {
              setBusy(true);
              await generateInvoice(clientIdx, periodStart, periodEnd);
              setBusy(false);
            }}
          >
            {busy ? "Generating…" : `Generate invoice (${eligibility.eligible.length} eligible · ${money(eligibility.expectedTotal)})`}
          </button>
          {eligibility.eligible.length === 0 && (
            <span className="text-[12.5px] text-amber-900">No eligible orders for this client and period — see exclusions below.</span>
          )}
        </div>
        <div className="mt-4 grid gap-3 border-t border-ink/[0.07] pt-3 sm:grid-cols-2">
          <div>
            <div className="label">Eligible orders ({eligibility.eligible.length})</div>
            <div className="mt-2 grid gap-1.5">
              {eligibility.eligible.map((order) => (
                <div key={order.id} className="flex items-center justify-between gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-[12.5px] ring-1 ring-emerald-600/15">
                  <span className="min-w-0 truncate">
                    <b className="tnum">NB-{order.id}</b> · {order.from} → {order.to}
                    <span className="text-muted"> · {order.createdAt?.slice(0, 10) ?? "legacy date"}</span>
                  </span>
                  <span className="tnum font-bold">{money(order.value)}</span>
                </div>
              ))}
              {eligibility.eligible.length === 0 && <p className="text-[12.5px] text-muted">No orders can be billed in this period.</p>}
            </div>
          </div>
          <div>
            <div className="label">Excluded orders & reasons ({eligibility.excluded.length})</div>
            <div className="mt-2 grid gap-1.5">
              {eligibility.excluded.map(({ order, reason }) => (
                <div key={order.id} className="rounded-xl bg-sand px-3 py-2 text-[12.5px]">
                  <div className="truncate font-semibold tnum">NB-{order.id} · {order.to}</div>
                  <div className="text-muted">{reason}</div>
                </div>
              ))}
              {eligibility.excluded.length === 0 && <p className="text-[12.5px] text-muted">No excluded orders for this client.</p>}
            </div>
          </div>
        </div>
      </Card>

      <Card className="!p-0 overflow-hidden">
        <div className="p-4 sm:p-5">
          <SectionHeader eyebrow="Ledger" title="Invoices" sub={`${invoices.length} invoice${invoices.length === 1 ? "" : "s"} for ${client?.name ?? "client"}`} />
        </div>
        <div className="divide-y divide-ink/[0.07]">
          {invoices.map((invoice) => (
            <InvoiceRow
              key={invoice.id}
              invoice={invoice}
              open={openId === invoice.id}
              onToggle={() => setOpenId(openId === invoice.id ? null : invoice.id)}
              onFinalize={async () => {
                setBusy(true);
                await finalizeInvoice(invoice.id);
                setBusy(false);
              }}
            />
          ))}
          {invoices.length === 0 && <div className="p-4"><EmptyState title="No invoices yet" body="Generate one from delivered orders." /></div>}
        </div>
      </Card>

      {openInvoice?.status === "Finalized" && (
        <Card>
          <SectionHeader eyebrow="Correction" title="Adjust a finalized invoice" sub="Adjustments never change the original lines; they are recorded separately." />
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <label className="grid gap-1.5 text-sm font-semibold">Amount ($)
              <input className="input tnum" type="number" step="0.01" value={adjustAmount} onChange={(e) => setAdjustAmount(e.target.value)} placeholder="e.g. -15 or 25" />
            </label>
            <label className="grid gap-1.5 text-sm font-semibold sm:col-span-2">Reason
              <input className="input" value={adjustReason} onChange={(e) => setAdjustReason(e.target.value)} placeholder="Why the invoice is being adjusted" />
            </label>
          </div>
          <button
            className="btn btn-primary mt-3"
            disabled={busy}
            onClick={async () => {
              const amount = Number(adjustAmount);
              if (!Number.isFinite(amount) || amount === 0) {
                pushToast("Enter a non-zero adjustment.", "error");
                return;
              }
              if (!adjustReason.trim()) {
                pushToast("An adjustment reason is required.", "error");
                return;
              }
              setBusy(true);
              const ok = await adjustInvoice(openInvoice.id, amount, adjustReason.trim());
              setBusy(false);
              if (ok) {
                setAdjustAmount("");
                setAdjustReason("");
              }
            }}
          >
            Record adjustment
          </button>
        </Card>
      )}

      {openInvoice && (
        <Card className="!p-0 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 p-4 sm:p-5">
            <div>
              <div className="label">Invoice detail</div>
              <div className="mt-0.5 text-[15px] font-bold">
                {openInvoice.periodStart} → {openInvoice.periodEnd} · {openInvoice.status}
                {openInvoice.dueDate ? ` · Due ${openInvoice.dueDate}` : ""}
              </div>
            </div>
            <div className="tnum text-right text-[13px]">
              <div>Subtotal {money(openInvoice.subtotal)}</div>
              <div>Adjustments {money(openInvoice.adjustments)}</div>
              <div className="text-[15px] font-bold">Total {money(openInvoice.total)}</div>
              {openInvoice.dueDate && <div className="text-[12px] text-muted">Due {openInvoice.dueDate}</div>}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[12.5px]">
              <thead className="bg-sand text-[11px] uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-3 py-2">Order</th>
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2">Service</th>
                  <th className="px-3 py-2">Route</th>
                  <th className="px-3 py-2 text-right">Qty</th>
                  <th className="px-3 py-2 text-right">Miles</th>
                  <th className="px-3 py-2 text-right">Base</th>
                  <th className="px-3 py-2 text-right">Mileage</th>
                  <th className="px-3 py-2 text-right">Waiting</th>
                  <th className="px-3 py-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink/[0.06]">
                {(openInvoice.lines ?? []).map((line) => (
                  <tr key={line.id}>
                    <td className="px-3 py-2 font-semibold tnum">NB-{line.orderNumber ?? line.orderId}</td>
                    <td className="px-3 py-2 text-muted">{line.serviceDate ?? "—"}</td>
                    <td className="px-3 py-2">{line.service ?? "—"}</td>
                    <td className="px-3 py-2 text-muted">{line.fromSite} → {line.toSite}</td>
                    <td className="px-3 py-2 text-right tnum">{line.quantity}</td>
                    <td className="px-3 py-2 text-right tnum">{line.mileage}</td>
                    <td className="px-3 py-2 text-right tnum">{money(line.baseFee)}</td>
                    <td className="px-3 py-2 text-right tnum">{money(line.mileageCharge)}</td>
                    <td className="px-3 py-2 text-right tnum">{money(line.waitingCharge)}</td>
                    <td className="px-3 py-2 text-right tnum font-semibold">{money(line.lineTotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {(openInvoice.adjustmentEntries?.length ?? 0) > 0 && (
            <div className="border-t border-ink/[0.07] p-4">
              <div className="label">Adjustments</div>
              <div className="mt-2 grid gap-1 text-[12.5px]">
                {openInvoice.adjustmentEntries!.map((entry) => (
                  <div key={entry.id} className="flex items-center justify-between gap-2 rounded-lg bg-sand px-2.5 py-1.5">
                    <span>{entry.reason}{entry.createdBy ? ` · ${entry.createdBy}` : ""}</span>
                    <span className="tnum font-semibold">{money(entry.amount)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

function InvoiceRow({
  invoice,
  open,
  onToggle,
  onFinalize,
}: {
  invoice: Invoice;
  open: boolean;
  onToggle: () => void;
  onFinalize: () => void;
}) {
  return (
    <div className="px-4 py-3 sm:px-5">
      <div className="flex flex-wrap items-center gap-2">
        <button className="min-w-0 flex-1 text-left" onClick={onToggle} aria-expanded={open}>
          <div className="truncate text-sm font-bold">{invoice.periodStart} → {invoice.periodEnd}</div>
          <div className="text-[12.5px] text-muted">
            {invoice.orderCount} orders · {invoice.currency}
            {invoice.dueDate ? ` · due ${invoice.dueDate}` : ""}
          </div>
        </button>
        <Badge tone={invoice.status === "Finalized" ? "green" : invoice.status === "Void" ? "red" : "amber"}>{invoice.status}</Badge>
        <span className="tnum w-24 text-right text-sm font-bold">{money(invoice.total)}</span>
        {invoice.status === "Draft" && (
          <button className="btn btn-sm btn-primary" onClick={onFinalize}>Finalize &amp; publish</button>
        )}
        <button className="btn btn-sm" onClick={onToggle}>{open ? "Hide" : "View"}</button>
      </div>
      {invoice.status === "Finalized" && (invoice.finalizedBy || invoice.finalizedAt) && (
        <div className="mt-1 text-[11.5px] text-muted">
          Finalized{invoice.finalizedBy ? ` by ${invoice.finalizedBy}` : ""}{invoice.finalizedAt ? ` · ${new Date(invoice.finalizedAt).toLocaleDateString()}` : ""}
          {invoice.adjustments ? ` · adjustments ${money(invoice.adjustments)}` : ""}
        </div>
      )}
    </div>
  );
}
