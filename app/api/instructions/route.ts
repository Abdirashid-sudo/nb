import { NextResponse } from "next/server";
import { rpcErrorResponse, withCaller } from "@/lib/server-state";

export async function POST(req: Request) {
  return withCaller(req, async (sb, _ctx, body) => {
    const orderId = Number(body.orderId);
    const text = String(body.text ?? "").trim();
    if (!Number.isInteger(orderId) || !text) {
      return NextResponse.json({ error: "Instruction text is required." }, { status: 400 });
    }
    const { error } = await sb.rpc("send_instruction", { p_order_id: orderId, p_text: text });
    if (error) return rpcErrorResponse(error);
    return NextResponse.json({ ok: true });
  });
}
