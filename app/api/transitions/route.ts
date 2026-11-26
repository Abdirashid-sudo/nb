import { NextResponse } from "next/server";
import { rpcErrorResponse, withCaller } from "@/lib/server-state";

const ACTIONS = new Set([
  "pickup", "deliver", "offline_proof", "wrong_address", "camera_failed",
  "assist", "resolve", "approve", "reject",
]);

export async function POST(req: Request) {
  return withCaller(req, async (sb, _ctx, body) => {
    const orderId = Number(body.orderId);
    const action = String(body.action ?? "");
    if (!Number.isInteger(orderId) || !ACTIONS.has(action)) {
      return NextResponse.json({ error: "Invalid transition." }, { status: 400 });
    }
    const { error } = await sb.rpc("transition_order", {
      p_order_id: orderId,
      p_action: action,
      p_note: String(body.note ?? ""),
      p_loc: String(body.loc ?? ""),
    });
    if (error) return rpcErrorResponse(error);
    return NextResponse.json({ ok: true });
  });
}
