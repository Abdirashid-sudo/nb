import { NextResponse } from "next/server";
import { rpcErrorResponse, withCaller } from "@/lib/server-state";

export async function POST(req: Request) {
  return withCaller(req, async (sb, _ctx, body) => {
    const slot = Number(body.slot);
    if (!Number.isInteger(slot)) {
      return NextResponse.json({ error: "Invalid client." }, { status: 400 });
    }
    const { error } = await sb.rpc("set_client_active", { p_slot: slot, p_active: !!body.active });
    if (error) return rpcErrorResponse(error);
    return NextResponse.json({ ok: true });
  });
}
