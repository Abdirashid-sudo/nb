import { NextResponse } from "next/server";
import { rpcErrorResponse, withCaller } from "@/lib/server-state";

export async function POST(req: Request) {
  return withCaller(req, async (sb, _ctx, body) => {
    const key = String(body.key ?? "");
    if (!key) {
      return NextResponse.json({ error: "Invalid message." }, { status: 400 });
    }
    const { error } = await sb.rpc("mark_team_read", { p_post_id: key });
    if (error) return rpcErrorResponse(error);
    return NextResponse.json({ ok: true });
  });
}
