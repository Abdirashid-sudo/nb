import { NextResponse } from "next/server";
import { audit, callerContext, rpcErrorResponse } from "@/lib/server-state";
import { isAdminConfigured, supabaseAdmin } from "@/lib/supabase-admin";

const MAX_BYTES = 15 * 1024 * 1024;

function safeName(name: string): string {
  return name.replace(/[^\w.\-]+/g, "_").slice(-120) || "document";
}

export async function POST(req: Request) {
  const caller = await callerContext();
  if ("error" in caller) return caller.error;
  const { sb, ctx } = caller;
  if (ctx.role !== "Admin" && ctx.role !== "Manager") {
    return NextResponse.json({ error: "Only an Administrator or Manager can upload contract documents." }, { status: 403 });
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "Invalid upload." }, { status: 400 });
  }

  const file = form.get("file");
  if (!file || typeof file === "string") {
    return NextResponse.json({ error: "Choose a document to upload." }, { status: 400 });
  }
  if (file.size === 0) {
    return NextResponse.json({ error: "The document is empty." }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "The document exceeds the 15 MB limit." }, { status: 400 });
  }

  const clientId = String(form.get("clientId") ?? "").trim();
  if (!clientId) {
    return NextResponse.json({ error: "Choose an organization." }, { status: 400 });
  }
  const { data: client } = await sb.from("clients").select("id").eq("id", clientId).maybeSingle();
  if (!client) {
    return NextResponse.json({ error: "Organization not found." }, { status: 404 });
  }

  const admin = supabaseAdmin();
  if (!admin || !isAdminConfigured()) {
    return NextResponse.json(
      { error: "Document storage isn't configured. Add SUPABASE_SERVICE_ROLE_KEY and the `contracts` bucket." },
      { status: 503 }
    );
  }

  const kind = String(form.get("kind") ?? "Agreement");
  const service = String(form.get("service") ?? "").trim();
  const effectiveDate = String(form.get("effectiveDate") ?? "").trim();
  const notes = String(form.get("notes") ?? "").trim();
  const path = `${clientId}/${Date.now()}-${safeName(file.name)}`;

  const upload = await admin.storage.from("contracts").upload(path, file, {
    contentType: file.type || "application/octet-stream",
    upsert: false,
  });
  if (upload.error) {
    return NextResponse.json({ error: upload.error.message || "Could not store the document." }, { status: 502 });
  }

  const { data, error } = await sb.rpc("add_contract_document", {
    p_client_id: clientId,
    p_service: service,
    p_kind: kind,
    p_file_name: file.name,
    p_storage_path: path,
    p_mime_type: file.type || null,
    p_size_bytes: file.size,
    p_effective_date: effectiveDate || null,
    p_notes: notes,
  });
  if (error) {
    await admin.storage.from("contracts").remove([path]);
    return rpcErrorResponse(error);
  }

  await audit(sb, ctx, req, {
    action: "contract.document.uploaded",
    entityType: "contract_document",
    entityId: (data as { id?: string } | null)?.id ?? null,
    clientId,
    metadata: { kind, service, fileName: file.name, version: (data as { version?: number } | null)?.version ?? null },
  });

  return NextResponse.json({ ok: true, ...(data as Record<string, unknown>) });
}

export async function GET(req: Request) {
  const caller = await callerContext();
  if ("error" in caller) return caller.error;
  const { sb } = caller;

  const id = new URL(req.url).searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "A document id is required." }, { status: 400 });
  }

  const { data: document, error } = await sb
    .from("contract_documents")
    .select("storage_path,client_id")
    .eq("id", id)
    .maybeSingle();
  if (error) return rpcErrorResponse(error);
  if (!document?.storage_path) {
    return NextResponse.json({ error: "Document not found." }, { status: 404 });
  }

  const admin = supabaseAdmin();
  if (!admin || !isAdminConfigured()) {
    return NextResponse.json({ error: "Document storage isn't configured." }, { status: 503 });
  }
  const { data: signed, error: signError } = await admin.storage
    .from("contracts")
    .createSignedUrl(document.storage_path as string, 60 * 10);
  if (signError || !signed?.signedUrl) {
    return NextResponse.json({ error: "Could not open the document." }, { status: 502 });
  }
  await audit(sb, caller.ctx, req, {
    action: "contract.document.downloaded",
    entityType: "contract_document",
    entityId: id,
    clientId: (document.client_id as string | null) ?? null,
  });
  return NextResponse.json({ url: signed.signedUrl });
}
