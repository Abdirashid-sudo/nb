import { NextResponse } from "next/server";
import { rpcErrorResponse, withCaller } from "@/lib/server-state";

export async function POST(req: Request) {
  return withCaller(req, async (sb, _ctx, body) => {
    const stops = Array.isArray(body.stops) ? body.stops : [];
    const { error } = await sb.rpc("create_request", {
      p_account_slot: Number(body.accountIdx),
      p_service: String(body.service ?? ""),
      p_origin: String(body.origin ?? ""),
      p_stops: stops,
      p_contents: String(body.contents ?? ""),
      p_contact: String(body.contact ?? ""),
      p_phone: String(body.phone ?? ""),
      p_instructions: String(body.instructions ?? ""),
      p_weight: Number(body.weight ?? 0),
      p_due: Number(body.due),
      p_cool: !!body.cool,
    });
    if (error) return rpcErrorResponse(error);
    return NextResponse.json({ ok: true });
  });
}
