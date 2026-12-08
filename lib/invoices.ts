import type { InvoiceLine, Order, PricingSnapshot } from "./types";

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
