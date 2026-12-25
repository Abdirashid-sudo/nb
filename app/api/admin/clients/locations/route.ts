import { NextResponse } from "next/server";
import { audit, rpcErrorResponse, withCaller } from "@/lib/server-state";

export async function POST(req: Request) {
  return withCaller(req, async (sb, ctx, body) => {
    const clientId = String(body.clientId ?? "");
    const name = String(body.name ?? "").trim();
    if (!clientId || !name) {
      return NextResponse.json({ error: "A client and location name are required." }, { status: 400 });
    }
    const id = body.id ? String(body.id) : null;
    const { error } = await sb.rpc("upsert_client_location", {
      p_client_id: clientId,
      p_id: id,
      p_name: name,
      p_address: String(body.address ?? ""),
      p_phone: String(body.phone ?? ""),
      p_contact: String(body.contact ?? ""),
      p_notes: String(body.notes ?? ""),
      p_active: body.active !== false,
      p_label: String(body.label ?? ""),
      p_street: String(body.street ?? ""),
      p_suite: String(body.suite ?? ""),
      p_city: String(body.city ?? ""),
      p_state: String(body.state ?? ""),
      p_zip: String(body.zip ?? ""),
    });
    if (error) return rpcErrorResponse(error);
    await audit(sb, ctx, req, {
      action: id ? "client.location.updated" : "client.location.added",
      entityType: "client_location",
      entityId: id,
      clientId,
      newValues: {
        name,
        label: body.label ?? "",
        active: body.active !== false,
      },
    });
    return NextResponse.json({ ok: true });
  });
}
