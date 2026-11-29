import { NextResponse } from "next/server";
import { rpcErrorResponse, withCaller } from "@/lib/server-state";

export async function POST(req: Request) {
  return withCaller(req, async (sb, _ctx, body) => {
    const id = Number(body.id);
    const qty = Number(body.qty);
    const weight = Number(body.weight);
    const due = Number(body.due);

    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: "Invalid order." }, { status: 400 });
    }
    if (!Number.isInteger(qty) || qty < 1) {
      return NextResponse.json({ error: "Quantity must be at least 1." }, { status: 400 });
    }
    if (!Number.isFinite(weight) || weight < 0) {
      return NextResponse.json({ error: "Weight must be 0 or more." }, { status: 400 });
    }
    if (!Number.isInteger(due) || due < 0 || due > 1439) {
      return NextResponse.json({ error: "Invalid due time." }, { status: 400 });
    }

    const { error } = await sb.rpc("update_order", {
      p_order_id: id,
      p_from: String(body.from ?? ""),
      p_to: String(body.to ?? ""),
      p_cargo: String(body.cargo ?? ""),
      p_description: String(body.description ?? ""),
      p_contact: String(body.contact ?? ""),
      p_phone: String(body.phone ?? ""),
      p_instructions: String(body.instructions ?? ""),
      p_qty: qty,
      p_weight: weight,
      p_cool: !!body.cool,
      p_due: due,
      p_urgent: !!body.urgent,
    });
    if (error) return rpcErrorResponse(error);
    return NextResponse.json({ ok: true });
  });
}
