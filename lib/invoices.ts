import type { Invoice, InvoiceLine, Order, PricingSnapshot } from "./types";

/** Build an invoice line from an order's stored pricing snapshot. */
export function invoiceLineFromOrder(order: Order): InvoiceLine {
  const snapshot: PricingSnapshot | undefined = order.pricingSnapshot;
  const line =
    snapshot?.lines?.find((candidate) => candidate.dest === order.to) ?? snapshot?.lines?.[0];
  const baseFee = line?.baseFee ?? 0;
  const mileageCharge = line?.mileageCharge ?? 0;
  const waitingCharge = line?.waitingCharge ?? order.waitingCharge ?? 0;
  const mileageBasis = snapshot?.settings?.distanceMethod
    ? String(snapshot.settings.distanceMethod)
    : undefined;

  return {
    id: `line-${order.id}`,
    orderId: order.id,
    orderNumber: order.id,
    service: order.cargo,
    quantity: order.qty,
    fromSite: order.from,
    toSite: order.to,
    mileage: line?.distance ?? order.mi,
    mileageBasis,
    mileageRate: line?.combinedRate,
    baseFee,
    mileageCharge,
    waitingCharge,
    adjustment: 0,
    lineTotal: order.value,
  };
}

export function invoiceTotals(lines: InvoiceLine[]): number {
  return Math.round(lines.reduce((sum, line) => sum + line.lineTotal, 0) * 100) / 100;
}

/** Billing trigger: an order is eligible once delivered. */
export const INVOICE_BILLING_TRIGGER = "Delivered";

export function invoiceDueDate(periodEnd: string, netDays = 30): string {
  const date = new Date(`${periodEnd}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return periodEnd;
  date.setUTCDate(date.getUTCDate() + netDays);
  return date.toISOString().slice(0, 10);
}

export function orderOnInvoice(order: Order, invoices: Invoice[]): string | undefined {
  if (order.invoiceId) return order.invoiceId;
  for (const invoice of invoices) {
    if (invoice.status === "Void") continue;
    if ((invoice.lines ?? []).some((line) => line.orderId === order.id)) return invoice.id;
  }
  return undefined;
}

export interface InvoiceExclusion {
  order: Order;
  reason: string;
}

export interface InvoiceEligibility {
  eligible: Order[];
  excluded: InvoiceExclusion[];
  expectedTotal: number;
}

/**
 * Explain exactly which orders in the selected client and period can be
 * billed, and why the others are excluded. The date basis is the order's
 * submission date (createdAt); orders without a timestamp are legacy seed
 * rows and are considered in range.
 */
export function invoiceEligibility(
  orders: Order[],
  clientAccount: number,
  periodStart: string,
  periodEnd: string,
  invoices: Invoice[]
): InvoiceEligibility {
  const eligible: Order[] = [];
  const excluded: InvoiceExclusion[] = [];
  const clientOrders = orders.filter((order) => order.account === clientAccount);
  for (const order of clientOrders) {
    if (order.status === "Draft") {
      excluded.push({ order, reason: "Draft — not submitted yet" });
      continue;
    }
    if (order.status === "Cancelled") {
      excluded.push({ order, reason: "Cancelled order" });
      continue;
    }
    if (order.status !== INVOICE_BILLING_TRIGGER) {
      excluded.push({ order, reason: `Not delivered (${order.status}) — billing trigger is ${INVOICE_BILLING_TRIGGER}` });
      continue;
    }
    const invoiced = orderOnInvoice(order, invoices);
    if (invoiced) {
      excluded.push({ order, reason: `Already billed on invoice ${invoiced}` });
      continue;
    }
    const date = order.createdAt?.slice(0, 10);
    if (date && periodStart && periodEnd && (date < periodStart || date > periodEnd)) {
      excluded.push({ order, reason: `Outside billing period (service date ${date})` });
      continue;
    }
    eligible.push(order);
  }
  const expectedTotal = Math.round(eligible.reduce((sum, order) => sum + order.value, 0) * 100) / 100;
  return { eligible, excluded, expectedTotal };
}
