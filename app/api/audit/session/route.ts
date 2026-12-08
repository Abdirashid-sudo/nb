import { NextResponse } from "next/server";
import { audit, callerContext } from "@/lib/server-state";

export async function POST(req: Request) {
  const caller = await callerContext();
  if ("error" in caller) return NextResponse.json({ ok: true, skipped: true });
  await audit(caller.sb, caller.ctx, req, {
    action: "logout",
    entityType: "session",
    metadata: { email: caller.ctx.email },
  });
  return NextResponse.json({ ok: true });
}
