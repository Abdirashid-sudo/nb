import { NextResponse } from "next/server";
import { rpcErrorResponse, withCaller } from "@/lib/server-state";

export async function POST(req: Request) {
  return withCaller(req, async (sb) => {
    const { error } = await sb.rpc("reset_demo");
    if (error) return rpcErrorResponse(error);
    return NextResponse.json({ ok: true });
  });
}
