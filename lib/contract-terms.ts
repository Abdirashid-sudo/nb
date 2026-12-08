import type { SupabaseClient } from "@supabase/supabase-js";
import { mapRateTermsJson, mapRateTermsRow } from "./account-mapping";
import type { RateTerms } from "./types";

export const RATE_COLUMNS =
  "base,rate,return_mode,premium,basis,units,tier,discount,pricing_model,included_miles," +
  "included_miles_scope,excess_rate,base_scope,distance_method,return_method,return_miles," +
  "quantity_mode,tiers,tier_reset,stops_enabled,included_stops,extra_stop_fee," +
  "stop_charge_basis,stop_charge_scope,waiting_enabled,included_wait_minutes," +
  "wait_increment_minutes,wait_increment_rate,partial_increment,waiting_scope," +
  "minimum_quantity,minimum_affects_tiers,minimum_charge,minimum_charge_scope,currency," +
  "item_types,locations";

const VERSION_COLUMNS = "id,version,contract_number,effective_date,terms";

export interface ResolvedTerms {
  terms: RateTerms;
  versionId?: string;
  version?: number;
  contractNumber?: string;
  effectiveDate?: string;
}

/**
 * Resolve the contract terms that apply to an order: the version it was priced
 * under, else the active version for the client+service, else the rate cache.
 */
export async function resolveOrderTerms(
  sb: SupabaseClient,
  opts: {
    contractVersionId?: string | null;
    clientId?: string | null;
    accountSlot?: number | null;
    service: string;
  }
): Promise<ResolvedTerms | null> {
  if (opts.contractVersionId) {
    const { data: version } = await sb
      .from("contract_versions")
      .select(VERSION_COLUMNS)
      .eq("id", opts.contractVersionId)
      .maybeSingle();
    if (version?.terms) {
      return {
        terms: mapRateTermsJson(version.terms),
        versionId: String(version.id),
        version: Number(version.version),
        contractNumber: version.contract_number ?? undefined,
        effectiveDate: version.effective_date ?? undefined,
      };
    }
  }

  let clientId = opts.clientId ?? null;
  if (!clientId && opts.accountSlot !== null && opts.accountSlot !== undefined) {
    const { data: client } = await sb
      .from("clients")
      .select("id")
      .eq("slot", opts.accountSlot)
      .maybeSingle();
    clientId = client?.id ?? null;
  }
  if (!clientId) return null;

  const { data: active } = await sb
    .from("contract_versions")
    .select(VERSION_COLUMNS)
    .eq("client_id", clientId)
    .eq("service", opts.service)
    .eq("status", "Active")
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (active?.terms) {
    return {
      terms: mapRateTermsJson(active.terms),
      versionId: String(active.id),
      version: Number(active.version),
      contractNumber: active.contract_number ?? undefined,
      effectiveDate: active.effective_date ?? undefined,
    };
  }

  const { data: rateRow } = await sb
    .from("client_rates")
    .select(RATE_COLUMNS)
    .eq("client_id", clientId)
    .eq("service", opts.service)
    .maybeSingle();
  if (rateRow) return { terms: mapRateTermsRow(rateRow as unknown as Record<string, unknown>) };
  return null;
}
