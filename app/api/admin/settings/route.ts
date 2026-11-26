import { NextResponse } from "next/server";
import { rpcErrorResponse, withCaller } from "@/lib/server-state";

export async function POST(req: Request) {
  return withCaller(req, async (sb, _ctx, body) => {
    if (typeof body.financial === "boolean") {
      const { error } = await sb.rpc("set_financial", { p_value: body.financial });
      if (error) return rpcErrorResponse(error);
    }
    if (body.interval !== undefined) {
      const interval = Number(body.interval);
      if (![3, 5, 10].includes(interval)) {
        return NextResponse.json({ error: "Unknown interval." }, { status: 400 });
      }
      const { error } = await sb.rpc("set_reminder_interval", { p_minutes: interval });
      if (error) return rpcErrorResponse(error);
    }
    return NextResponse.json({ ok: true });
  });
}
