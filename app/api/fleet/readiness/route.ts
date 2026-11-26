import { NextResponse } from "next/server";
import { rpcErrorResponse, withCaller } from "@/lib/server-state";

export async function POST(req: Request) {
  return withCaller(req, async (sb, _ctx, body) => {
    const slot = Number(body.slot);
    const lift = Number(body.lift);
    const cap = Number(body.cap);
    if (!Number.isInteger(slot) || !(lift >= 1) || !(cap >= 1)) {
      return NextResponse.json({ error: "Limits must be at least 1." }, { status: 400 });
    }
    const { error } = await sb.rpc("save_readiness", {
      p_slot: slot,
      p_lift: lift,
      p_cap: cap,
      p_cool: !!body.cool,
      p_uniform: !!body.uniform,
      p_clear: !!body.clear,
    });
    if (error) return rpcErrorResponse(error);
    return NextResponse.json({ ok: true });
  });
}
