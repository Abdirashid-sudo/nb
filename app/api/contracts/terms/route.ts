import { NextResponse } from "next/server";
import { audit, rpcErrorResponse, withCaller } from "@/lib/server-state";

export async function POST(req: Request) {
  return withCaller(req, async (sb, ctx, body) => {
    const slot = Number(body.slot);
    const service = String(body.service ?? "").trim();
    const terms = body.terms;
    if (!Number.isInteger(slot) || !service || typeof terms !== "object" || terms === null) {
      return NextResponse.json({ error: "Invalid terms." }, { status: 400 });
    }
    const { data, error } = await sb.rpc("save_rate_terms", {
      p_slot: slot,
      p_service: service,
      p_terms: terms,
    });
    if (error) return rpcErrorResponse(error);
    await audit(sb, ctx, req, {
      action: "contract.terms.saved",
      entityType: "contract_version",
      entityId: (data as { contract_version_id?: string } | null)?.contract_version_id ?? null,
      metadata: { slot, service, version: (data as { version?: number } | null)?.version ?? null },
      newValues: terms as unknown,
    });
    return NextResponse.json({ ok: true, ...(data as Record<string, unknown>) });
  });
}
