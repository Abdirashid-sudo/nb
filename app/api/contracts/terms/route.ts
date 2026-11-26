import { NextResponse } from "next/server";
import { rpcErrorResponse, withCaller } from "@/lib/server-state";

export async function POST(req: Request) {
  return withCaller(req, async (sb, _ctx, body) => {
    const slot = Number(body.slot);
    const service = String(body.service ?? "").trim();
    const terms = body.terms;
    if (!Number.isInteger(slot) || !service || typeof terms !== "object" || terms === null) {
      return NextResponse.json({ error: "Invalid terms." }, { status: 400 });
    }
    const { error } = await sb.rpc("save_rate_terms", {
      p_slot: slot,
      p_service: service,
      p_terms: terms,
    });
    if (error) return rpcErrorResponse(error);
    return NextResponse.json({ ok: true });
  });
}
