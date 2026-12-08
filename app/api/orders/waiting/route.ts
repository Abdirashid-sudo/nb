import { NextResponse } from "next/server";
import { audit, rpcErrorResponse, withCaller } from "@/lib/server-state";
import { resolveOrderTerms } from "@/lib/contract-terms";
import { waitingChargeFor } from "@/lib/pricing";

export async function POST(req: Request) {
  return withCaller(req, async (sb, ctx, body) => {
    const id = Number(body.orderId ?? body.id);
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: "Invalid order." }, { status: 400 });
    }

    const arrival = body.arrival ? String(body.arrival) : null;
    const waitStart = body.waitStart ? String(body.waitStart) : null;
    const waitEnd = body.waitEnd ? String(body.waitEnd) : null;
    const reason = String(body.reason ?? "");
    const explanation = String(body.explanation ?? "");

    let minutes = Number(body.waitMinutes);
    if (!Number.isFinite(minutes) || minutes < 0) {
      if (waitStart && waitEnd) {
        minutes = Math.max(0, Math.round((Date.parse(waitEnd) - Date.parse(waitStart)) / 60000));
      } else {
        minutes = 0;
      }
    }
    minutes = Math.max(0, Math.round(minutes));

    const { data: order, error: findError } = await sb
      .from("orders")
      .select("id,account_slot,organization_id,contract_version_id,cargo")
      .eq("id", id)
      .maybeSingle();
    if (findError) return rpcErrorResponse(findError);
    if (!order) return NextResponse.json({ error: "Order not found." }, { status: 404 });

    const resolved = await resolveOrderTerms(sb, {
      contractVersionId: order.contract_version_id,
      clientId: order.organization_id,
      accountSlot: order.account_slot,
      service: String(order.cargo),
    });
    const waiting = resolved
      ? waitingChargeFor(resolved.terms, { waitMinutes: minutes })
      : { billableMinutes: minutes, increments: 0, incrementRate: 0, charge: 0 };

    const { error } = await sb.rpc("record_order_waiting", {
      p_order_id: id,
      p_arrival: arrival,
      p_wait_start: waitStart,
      p_wait_end: waitEnd,
      p_wait_minutes: minutes,
      p_reason: reason,
      p_explanation: explanation,
      p_waiting_charge: waiting.charge,
    });
    if (error) return rpcErrorResponse(error);

    await audit(sb, ctx, req, {
      action: "order.waiting.recorded",
      entityType: "order",
      entityId: id,
      clientId: (order.organization_id as string | null) ?? null,
      reason: reason || undefined,
      metadata: { waitMinutes: minutes, waitingCharge: waiting.charge, corrected: !!body.explanation },
    });

    return NextResponse.json({
      ok: true,
      waitMinutes: minutes,
      waitingCharge: waiting.charge,
      increments: waiting.increments,
    });
  });
}
