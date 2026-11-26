import { NextResponse } from "next/server";
import { rpcErrorResponse, withCaller } from "@/lib/server-state";

export async function POST(req: Request) {
  return withCaller(req, async (sb, _ctx, body) => {
    const slot = Number(body.slot);
    if (!Number.isInteger(slot)) {
      return NextResponse.json({ error: "Invalid driver." }, { status: 400 });
    }
    const { error } = await sb.rpc("set_driver_online", { p_slot: slot, p_online: !!body.online });
    if (error) return rpcErrorResponse(error);
    return NextResponse.json({ ok: true });
  });
}
