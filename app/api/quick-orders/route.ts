import { NextResponse } from "next/server";
import { rpcErrorResponse, withCaller } from "@/lib/server-state";

export async function POST(req: Request) {
  return withCaller(req, async (sb, _ctx, body) => {
    const { error } = await sb.rpc("create_quick_order", {
      p_from: String(body.from ?? ""),
      p_to: String(body.to ?? ""),
      p_cargo: String(body.cargo ?? ""),
      p_qty: Number(body.qty ?? 1),
      p_weight: Number(body.weight ?? 0),
      p_due: Number(body.due),
      p_mins: Number(body.mins ?? 30),
      p_cool: !!body.cool,
    });
    if (error) return rpcErrorResponse(error);
    return NextResponse.json({ ok: true });
  });
}
