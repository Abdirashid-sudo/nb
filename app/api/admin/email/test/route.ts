import { NextResponse } from "next/server";
import { withCaller } from "@/lib/server-state";
import { emailConfigured, sendEmail } from "@/lib/email";

export async function POST(req: Request) {
  return withCaller(req, async (_sb, ctx, body) => {
    if (ctx.role !== "Admin") {
      return NextResponse.json({ error: "Only an Administrator can send test email." }, { status: 403 });
    }
    if (!emailConfigured()) {
      return NextResponse.json({ error: "Email sending isn't configured yet." }, { status: 503 });
    }
    const to = String(body.to ?? ctx.email ?? "").trim();
    if (!to) {
      return NextResponse.json({ error: "No recipient address." }, { status: 400 });
    }
    const result = await sendEmail({
      to,
      subject: "NB Courier email test",
      text: "Email delivery is configured correctly. This is a test message from NB Courier.",
      html: '<p style="font-family:Inter,Arial,sans-serif;font-size:14px;">Email delivery is configured correctly. This is a test message from <strong>NB Courier</strong>.</p>',
    });
    if (!result.ok) {
      return NextResponse.json({ error: "Test email could not be sent. Check your email configuration." }, { status: 502 });
    }
    return NextResponse.json({ ok: true });
  });
}
