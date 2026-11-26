import { NextResponse } from "next/server";
import { rpcErrorResponse, withCaller } from "@/lib/server-state";

export async function POST(req: Request) {
  return withCaller(req, async (sb, _ctx, body) => {
    const name = String(body.name ?? "").trim();
    if (!name) {
      return NextResponse.json({ error: "Organization name is required." }, { status: 400 });
    }
    const { error } = await sb.rpc("add_client", {
      p_name: name,
      p_contact: String(body.contact ?? ""),
    });
    if (error) return rpcErrorResponse(error);
    return NextResponse.json({ ok: true });
  });
}
