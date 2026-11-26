import { NextResponse } from "next/server";
import { rpcErrorResponse, withCaller } from "@/lib/server-state";

const KINDS = new Set(["Encouragement", "General announcement", "Weather advisory"]);

export async function POST(req: Request) {
  return withCaller(req, async (sb, _ctx, body) => {
    const kind = String(body.kind ?? "Encouragement");
    const target = String(body.target ?? "all");
    const message = String(body.message ?? "").trim();
    if (!KINDS.has(kind) || !message) {
      return NextResponse.json({ error: "Message text is required." }, { status: 400 });
    }
    const { error } = await sb.rpc("compose_team_post", {
      p_kind: kind,
      p_audience: target,
      p_body: message,
      p_daily: String(body.freq ?? "") === "Daily",
    });
    if (error) return rpcErrorResponse(error);
    return NextResponse.json({ ok: true });
  });
}
