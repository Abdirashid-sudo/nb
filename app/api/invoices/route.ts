import { NextResponse } from "next/server";
import { audit, rpcErrorResponse, withCaller } from "@/lib/server-state";

interface OrderRow {
  id: unknown;
  cargo?: string | null;
  qty?: unknown;
  from_site?: string | null;
  to_site?: string | null;
  route_mi?: unknown;
  value?: unknown;
  waiting_charge?: unknown;
  created_at?: string | null;
  pricing_snapshot?: {
    lines?: Array<{
      dest?: string;
      distance?: number;
      combinedRate?: number;
      baseFee?: number;
      mileageCharge?: number;
      waitingCharge?: number;
    }>;
    settings?: Record<string, unknown>;
  } | null;
}

function lineFromRow(row: OrderRow) {
  const snapshot = row.pricing_snapshot ?? undefined;
  const line =
    snapshot?.lines?.find((candidate) => candidate.dest === row.to_site) ?? snapshot?.lines?.[0];
  return {
    orderId: Number(row.id),
    serviceDate: row.created_at ? String(row.created_at).slice(0, 10) : null,
    orderNumber: Number(row.id),
    service: row.cargo ?? "",
    quantity: Number(row.qty ?? 1),
    fromSite: row.from_site ?? "",
    toSite: row.to_site ?? "",
    mileage: line?.distance ?? Number(row.route_mi ?? 0),
    mileageBasis: snapshot?.settings?.distanceMethod
      ? String(snapshot.settings.distanceMethod)
      : null,
    mileageRate: line?.combinedRate ?? null,
    baseFee: line?.baseFee ?? 0,
    mileageCharge: line?.mileageCharge ?? 0,
    waitingCharge: line?.waitingCharge ?? Number(row.waiting_charge ?? 0),
    lineTotal: Number(row.value ?? 0),
    snapshot: row.pricing_snapshot ?? null,
  };
}

export async function POST(req: Request) {
  return withCaller(req, async (sb, ctx, body) => {
    if (ctx.role !== "Admin" && ctx.role !== "Manager") {
      return NextResponse.json({ error: "Only an Administrator or Manager can manage invoices." }, { status: 403 });
    }
    const action = String(body.action ?? "generate");

    if (action === "generate") {
      const slot = Number(body.clientSlot);
      const periodStart = String(body.periodStart ?? "");
      const periodEnd = String(body.periodEnd ?? "");
      if (!Number.isInteger(slot) || !/^\d{4}-\d{2}-\d{2}$/.test(periodStart) || !/^\d{4}-\d{2}-\d{2}$/.test(periodEnd)) {
        return NextResponse.json({ error: "Choose a client and billing period." }, { status: 400 });
      }
      if (periodEnd < periodStart) {
        return NextResponse.json({ error: "The period end must be on or after the start." }, { status: 400 });
      }
      const { data: client } = await sb.from("clients").select("id").eq("slot", slot).maybeSingle();
      if (!client) return NextResponse.json({ error: "Organization not found." }, { status: 404 });

      const { data: existingInvoices } = await sb
        .from("invoices")
        .select("id,status")
        .eq("client_id", client.id)
        .neq("status", "Void");
      const billedOrderIds = new Set<number>();
      const invoiceIds = (existingInvoices ?? []).map((invoice) => String(invoice.id));
      if (invoiceIds.length) {
        const { data: existingLines } = await sb
          .from("invoice_lines")
          .select("order_id")
          .in("invoice_id", invoiceIds);
        for (const line of existingLines ?? []) {
          if (line.order_id != null) billedOrderIds.add(Number(line.order_id));
        }
      }

      const { data: orders, error } = await sb
        .from("orders")
        .select("id,cargo,qty,from_site,to_site,route_mi,value,waiting_charge,created_at,pricing_snapshot")
        .eq("account_slot", slot)
        .eq("status", "Delivered")
        .is("invoice_id", null)
        .gte("created_at", `${periodStart}T00:00:00`)
        .lte("created_at", `${periodEnd}T23:59:59`)
        .order("id");
      if (error) return rpcErrorResponse(error);
      const billable = (orders ?? []).filter((row) => !billedOrderIds.has(Number(row.id)));
      if (!billable.length) {
        return NextResponse.json({ error: "No delivered orders in that period are ready to invoice. Orders may already be billed or outside the selected period." }, { status: 400 });
      }

      const lines = billable.map((row) => lineFromRow(row as unknown as OrderRow));
      const { data, error: rpcError } = await sb.rpc("create_invoice_draft", {
        p_client_id: client.id,
        p_period_start: periodStart,
        p_period_end: periodEnd,
        p_lines: lines,
        p_notes: String(body.notes ?? ""),
      });
      if (rpcError) return rpcErrorResponse(rpcError);
      await audit(sb, ctx, req, {
        action: "invoice.generated",
        entityType: "invoice",
        entityId: (data as { id?: string } | null)?.id ?? null,
        clientId: client.id as string,
        metadata: { periodStart, periodEnd, orders: lines.length },
      });
      return NextResponse.json({ ok: true, ...(data as Record<string, unknown>) });
    }

    if (action === "finalize") {
      const invoiceId = String(body.invoiceId ?? "");
      if (!invoiceId) return NextResponse.json({ error: "Invalid invoice." }, { status: 400 });
      const { data, error } = await sb.rpc("finalize_invoice", { p_invoice_id: invoiceId });
      if (error) return rpcErrorResponse(error);
      await audit(sb, ctx, req, {
        action: "invoice.finalized",
        entityType: "invoice",
        entityId: invoiceId,
      });
      return NextResponse.json({ ok: true, ...(data as Record<string, unknown>) });
    }

    if (action === "adjust") {
      const invoiceId = String(body.invoiceId ?? "");
      const amount = Number(body.amount);
      const reason = String(body.reason ?? "").trim();
      const orderId = body.orderId == null || body.orderId === "" ? null : Number(body.orderId);
      if (!invoiceId || !Number.isFinite(amount) || amount === 0 || !reason) {
        return NextResponse.json({ error: "Enter an adjustment amount and reason." }, { status: 400 });
      }
      const { data, error } = await sb.rpc("add_invoice_adjustment", {
        p_invoice_id: invoiceId,
        p_order_id: orderId,
        p_amount: amount,
        p_reason: reason,
      });
      if (error) return rpcErrorResponse(error);
      await audit(sb, ctx, req, {
        action: "invoice.adjusted",
        entityType: "invoice",
        entityId: invoiceId,
        reason,
        newValues: { amount, orderId },
      });
      return NextResponse.json({ ok: true, ...(data as Record<string, unknown>) });
    }

    return NextResponse.json({ error: "Unknown invoice action." }, { status: 400 });
  });
}
