import { NextResponse } from "next/server";
import { rpcErrorResponse, withCaller } from "@/lib/server-state";

export async function POST(req: Request) {
  return withCaller(req, async (sb, _ctx, body) => {
    const id = Number(body.id);
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: "Invalid order." }, { status: 400 });
    }
    const { error } = await sb.rpc("delete_order", { p_order_id: id });
    if (error) return rpcErrorResponse(error);
    return NextResponse.json({ ok: true });
  });
}
