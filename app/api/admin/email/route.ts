import { NextResponse } from "next/server";
import { audit, rpcErrorResponse, withCaller } from "@/lib/server-state";
import { resendEmailMessage } from "@/lib/email";

export async function POST(req: Request) {
  return withCaller(req, async (sb, ctx, body) => {
    if (ctx.role !== "Admin" && ctx.role !== "Manager") {
      return NextResponse.json({ error: "Only an Administrator or Manager can resend email." }, { status: 403 });
    }
    const id = String(body.id ?? "");
    if (!id) return NextResponse.json({ error: "Invalid email message." }, { status: 400 });

    const { data: row, error } = await sb
      .from("email_messages")
      .select("id,recipient,subject,body_html,body_text,reply_to")
      .eq("id", id)
      .maybeSingle();
    if (error) return rpcErrorResponse(error);
    if (!row) return NextResponse.json({ error: "Email message not found." }, { status: 404 });

    const result = await resendEmailMessage(sb, row);
    await audit(sb, ctx, req, {
      action: "email.retried",
      entityType: "email_message",
      entityId: id,
      result: result.ok ? "success" : "failure",
      reason: result.error,
    });
    return NextResponse.json({ ok: result.ok, error: result.error ?? null, skipped: !!result.skipped });
  });
}
