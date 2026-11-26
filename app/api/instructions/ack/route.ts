import { NextResponse } from "next/server";
import { rpcErrorResponse, withCaller } from "@/lib/server-state";

export async function POST(req: Request) {
  return withCaller(req, async (sb, _ctx, body) => {
    const key = Number(body.key);
    if (!Number.isInteger(key)) {
      return NextResponse.json({ error: "Invalid instruction." }, { status: 400 });
    }
    const { error } = await sb.rpc("ack_instruction", { p_instruction_id: key });
    if (error) return rpcErrorResponse(error);
    return NextResponse.json({ ok: true });
  });
}
