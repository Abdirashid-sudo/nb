import { NextResponse } from "next/server";
import { audit, rpcErrorResponse, withCaller } from "@/lib/server-state";
import { SITES } from "@/lib/seed";
import { buildPricingSnapshot, priceContract } from "@/lib/pricing";
import { resolveOrderTerms } from "@/lib/contract-terms";

export async function POST(req: Request) {
  return withCaller(req, async (sb, ctx, body) => {
    const id = Number(body.id);
    const qty = Number(body.qty);
    const weight = Number(body.weight);
    const due = Number(body.due);
    const from = String(body.from ?? "");
    const to = String(body.to ?? "");

    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: "Invalid order." }, { status: 400 });
    }
    if (!Number.isInteger(qty) || qty < 1) {
      return NextResponse.json({ error: "Quantity must be at least 1." }, { status: 400 });
    }
    if (!Number.isFinite(weight) || weight < 0) {
      return NextResponse.json({ error: "Weight must be 0 or more." }, { status: 400 });
    }
    if (!Number.isInteger(due) || due < 0 || due > 1439) {
      return NextResponse.json({ error: "Invalid due time." }, { status: 400 });
    }

    const { data: before, error: beforeError } = await sb
      .from("orders")
      .select("id,request_group,account_slot,organization_id,contract_version_id,from_site,to_site,cargo,qty")
      .eq("id", id)
      .maybeSingle();
    if (beforeError) return rpcErrorResponse(beforeError);
    if (!before) return NextResponse.json({ error: "Order not found." }, { status: 404 });

    // Quantity and destination changes create a new calculation version; other
    // operational edits leave the priced charge untouched.
    const pricingRelevant =
      before.to_site !== to || Number(before.qty) !== qty || before.from_site !== from;

    const { error } = await sb.rpc("update_order", {
      p_order_id: id,
      p_from: from,
      p_to: to,
      p_cargo: String(body.cargo ?? ""),
      p_description: String(body.description ?? ""),
      p_contact: String(body.contact ?? ""),
      p_phone: String(body.phone ?? ""),
      p_instructions: String(body.instructions ?? ""),
      p_qty: qty,
      p_weight: weight,
      p_cool: !!body.cool,
      p_due: due,
      p_urgent: !!body.urgent,
    });
    if (error) return rpcErrorResponse(error);
    if (!pricingRelevant) {
      await audit(sb, ctx, req, {
        action: "order.updated",
        entityType: "order",
        entityId: id,
        metadata: { repriced: false },
      });
      return NextResponse.json({ ok: true, repriced: false });
    }

    // Reload the request group in billing order with the edited values applied.
    const groupQuery = before.request_group == null
      ? sb.from("orders").select("id,from_site,to_site,cargo,qty,contract_version_id").eq("id", before.id)
      : sb.from("orders").select("id,from_site,to_site,cargo,qty,contract_version_id").eq("request_group", before.request_group);
    const { data: group, error: groupError } = await groupQuery.order("id");
    if (groupError) return rpcErrorResponse(groupError);
    if (!group?.length) return NextResponse.json({ ok: true, repriced: false });

    const origin = String(group[0].from_site);
    const stops = group.map((row) => ({ dest: String(row.to_site), qty: Number(row.qty) }));
    if (!SITES.includes(origin) || stops.some((stop) => !SITES.includes(stop.dest))) {
      return NextResponse.json({
        ok: true,
        repriced: false,
        reason: "Destination is outside the distance matrix; pricing left for review.",
      });
    }

    const edited = group.find((row) => Number(row.id) === id) ?? group[0];
    const resolved = await resolveOrderTerms(sb, {
      contractVersionId: edited.contract_version_id ?? before.contract_version_id,
      clientId: before.organization_id,
      accountSlot: before.account_slot,
      service: String(edited.cargo),
    });
    if (!resolved) {
      return NextResponse.json({
        ok: true,
        repriced: false,
        reason: "No active contract rules for this service; pricing left for review.",
      });
    }

    const result = priceContract({ origin, stops }, resolved.terms);
    const snapshot = buildPricingSnapshot(result, { origin, stops }, {
      contractVersionId: resolved.versionId,
      contractNumber: resolved.contractNumber,
      version: resolved.version,
      pricingEffectiveDate: resolved.effectiveDate,
    });
    const pricing = result.lines.map((line) => ({
      miles: line.distance,
      value: line.value,
      breakdown: line.breakdown,
    }));

    const { error: revisionError } = await sb.rpc("apply_pricing_revision", {
      p_order_id: id,
      p_stops: stops,
      p_pricing: pricing,
      p_snapshot: snapshot,
      p_contract_version_id: resolved.versionId ?? null,
      p_pricing_version: resolved.version ?? null,
    });
    if (revisionError) return rpcErrorResponse(revisionError);
    await audit(sb, ctx, req, {
      action: "order.repriced",
      entityType: "order",
      entityId: id,
      metadata: { repriced: true, origin, stops, contractVersionId: resolved.versionId ?? null },
    });
    return NextResponse.json({ ok: true, repriced: true });
  });
}
