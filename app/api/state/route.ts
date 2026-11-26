import { NextResponse } from "next/server";
import { callerContext, scopedState } from "@/lib/server-state";

export const dynamic = "force-dynamic";

export async function GET() {
  const c = await callerContext();
  if ("error" in c) return c.error;
  try {
    const db = await scopedState(c.sb, c.ctx);
    return NextResponse.json({ db });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Could not load workspace.";
    if (message.startsWith("setup:")) {
      return NextResponse.json({ error: message.slice("setup:".length) }, { status: 503 });
    }
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
