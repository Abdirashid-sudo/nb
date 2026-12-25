import { NextResponse } from "next/server";
import { audit, rpcErrorResponse, withCaller } from "@/lib/server-state";
import { mapRateTermsRow } from "@/lib/account-mapping";
import { buildPricingSnapshot, priceContract, type SnapshotMeta } from "@/lib/pricing";
import { notifyOrderEvent } from "@/lib/order-notifications";

const RATE_COLUMNS =
  "base,rate,return_mode,premium,basis,units,tier,discount,pricing_model,included_miles," +
  "included_miles_scope,excess_rate,base_scope,distance_method,return_method,return_miles," +
  "quantity_mode,tiers,tier_reset,stops_enabled,included_stops,extra_stop_fee," +
  "stop_charge_basis,stop_charge_scope,waiting_enabled,included_wait_minutes," +
  "wait_increment_minutes,wait_increment_rate,partial_increment,waiting_scope," +
  "minimum_quantity,minimum_affects_tiers,minimum_charge,minimum_charge_scope,currency,item_types,locations";

export async function POST(req: Request) {
  return withCaller(req, async (sb, ctx, body) => {
    let accountSlot = Number(body.accountSlot ?? body.accountIdx);
    if (ctx.accountType === "client") {
      // Client users may only order for their own active organization.
      accountSlot = ctx.clientIdx;
    }
    const service = String(body.service ?? "");
    const origin = String(body.origin ?? "");
    const pickupRaw = body.pickup && typeof body.pickup === "object"
      ? (body.pickup as Record<string, unknown>)
      : {};
    const pickup = {
      address: String(pickupRaw.address ?? ""),
      label: String(pickupRaw.label ?? ""),
      locationId: String(pickupRaw.locationId ?? ""),
      custom: !!pickupRaw.custom,
    };
    const stops = Array.isArray(body.stops)
      ? body.stops.map((stop) => {
          const value = stop as Record<string, unknown>;
          return {
            dest: String(value.dest ?? ""),
            qty: Number(value.qty ?? 1),
            address: String(value.address ?? ""),
            label: String(value.label ?? ""),
            locationId: String(value.locationId ?? ""),
            custom: !!value.custom,
          };
        })
      : [];
    const status = body.status === "Draft" ? "Draft" : "Unassigned";

    // Price with the same engine the preview uses, then record the exact
    // figures against the orders. The RPC still re-checks authorization.
    let pricing: { dest: string; qty: number; miles: number; value: number; breakdown: string }[] | null = null;
    let snapshot: ReturnType<typeof buildPricingSnapshot> | null = null;
    let contractVersionId: string | null = null;
    let pricingVersion: number | null = null;
    if (stops.length && service) {
      const { data: client } = await sb
        .from("clients")
        .select("id")
        .eq("slot", accountSlot)
        .maybeSingle();
      if (client?.id) {
        const { data: rateRow } = await sb
          .from("client_rates")
          .select(RATE_COLUMNS)
          .eq("client_id", client.id)
          .eq("service", service)
          .maybeSingle();
        if (rateRow) {
          const result = priceContract(
            { origin, stops },
            mapRateTermsRow(rateRow as unknown as Record<string, unknown>)
          );
          pricing = result.lines.map((line) => ({
            dest: line.dest,
            qty: line.qty,
            miles: line.distance,
            value: line.value,
            breakdown: line.breakdown,
          }));
          const { data: version } = await sb
            .from("contract_versions")
            .select("id,version,contract_number,effective_date")
            .eq("client_id", client.id)
            .eq("service", service)
            .eq("status", "Active")
            .order("version", { ascending: false })
            .limit(1)
            .maybeSingle();
          if (version) {
            contractVersionId = String(version.id);
            pricingVersion = Number(version.version);
            const meta: SnapshotMeta = {
              contractVersionId,
              contractNumber: (version.contract_number as string | null) ?? undefined,
              version: pricingVersion,
              pricingEffectiveDate: (version.effective_date as string | null) ?? undefined,
            };
            snapshot = buildPricingSnapshot(result, { origin, stops }, meta);
          } else {
            snapshot = buildPricingSnapshot(result, { origin, stops });
          }
        }
      }
    }

    const { data, error } = await sb.rpc("create_request", {
      p_account_slot: accountSlot,
      p_service: service,
      p_origin: origin,
      p_stops: stops,
      p_contents: String(body.contents ?? ""),
      p_contact: String(body.contact ?? ""),
      p_phone: String(body.phone ?? ""),
      p_instructions: String(body.instructions ?? ""),
      p_weight: Number(body.weight ?? 0),
      p_due: Number(body.due),
      p_cool: !!body.cool,
      p_pricing: pricing,
      p_snapshot: snapshot,
      p_contract_version_id: contractVersionId,
      p_pricing_version: pricingVersion,
      p_pickup: pickup,
      p_status: status,
    });
    if (error) return rpcErrorResponse(error);
    const ids = ((data as { ids?: unknown } | null)?.ids as unknown[] | undefined) ?? [];
    await audit(sb, ctx, req, {
      action: status === "Draft" ? "order.draft.saved" : "order.created",
      entityType: "order",
      metadata: {
        ids,
        service,
        accountSlot,
        stops,
        contractVersionId,
      },
    });
    if (status !== "Draft") {
      for (const id of ids) {
        await notifyOrderEvent(sb, ctx, { orderId: Number(id), event: "order_submitted" });
      }
    }
    return NextResponse.json({ ok: true, ids });
  });
}
