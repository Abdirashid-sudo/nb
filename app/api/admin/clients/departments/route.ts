import { NextResponse } from "next/server";
import { audit, rpcErrorResponse, withCaller } from "@/lib/server-state";

export async function POST(req: Request) {
  return withCaller(req, async (sb, ctx, body) => {
    const clientId = String(body.clientId ?? "");
    const name = String(body.name ?? "").trim();
    if (!clientId || !name) {
      return NextResponse.json({ error: "A client and department name are required." }, { status: 400 });
    }
    const id = body.id ? String(body.id) : null;
    const { error } = await sb.rpc("upsert_client_department", {
      p_client_id: clientId,
      p_id: id,
      p_name: name,
      p_contact_name: String(body.contactName ?? ""),
      p_contact_email: String(body.contactEmail ?? ""),
      p_phone: String(body.phone ?? ""),
      p_notes: String(body.notes ?? ""),
      p_active: body.active !== false,
    });
    if (error) return rpcErrorResponse(error);
    await audit(sb, ctx, req, {
      action: id ? "client.department.updated" : "client.department.added",
      entityType: "client_department",
      entityId: id,
      clientId,
      newValues: { name, active: body.active !== false },
    });
    return NextResponse.json({ ok: true });
  });
}
