import { DISTANCES, SITES, money, sum } from "./seed";
import type {
  BaseFeeScope,
  DistanceMethod,
  IncludedMileageScope,
  PartialIncrement,
  PricingSnapshot,
  QuantityMode,
  QuantityTier,
  RateTerms,
  ReturnMethod,
  StopChargeBasis,
  StopChargeScope,
  TierReset,
  WaitingAllowanceScope,
} from "./types";

export interface StopInput {
  dest: string;
  qty: number;
}

export interface PricedStop extends StopInput {
  leg: number;
  bill: number;
  value: number;
  breakdown: string;
}

/** Everything the engine needs to price a request. */
export interface PricingInput {
  origin: string;
  stops: StopInput[];
  /** Total recorded waiting minutes, or a per-stop breakdown. */
  waitMinutes?: number;
  waitByStop?: number[];
  /** Override the distance lookup (routing/tests). Defaults to the site matrix. */
  distance?: (from: string, to: string) => number;
}

export interface PricingLine {
  index: number;
  dest: string;
  qty: number;
  /** Raw distance for the segment/destination under the selected method. */
  distance: number;
  /** Distance after return treatment. */
  billableMiles: number;
  coveredMiles: number;
  excessMiles: number;
  /** Quantity basis: delivered-at-destination or onboard, per the method. */
  quantityBasis: number;
  /** Effective per-mile rate after quantity tiers (includes item multiplier). */
  combinedRate: number;
  baseFee: number;
  mileageCharge: number;
  stopFee: number;
  waitingCharge: number;
  minimumAdjustment: number;
  value: number;
  breakdown: string;
}

export interface PricingSettings {
  pricingModel: string;
  distanceMethod: DistanceMethod;
  returnMethod: ReturnMethod;
  baseScope: BaseFeeScope;
  includedMiles: number;
  includedMilesScope: IncludedMileageScope;
  quantityMode: QuantityMode;
  tierReset: TierReset;
  stopsEnabled: boolean;
  stopChargeBasis: StopChargeBasis;
  stopChargeScope: StopChargeScope;
  waitingEnabled: boolean;
  waitingScope: WaitingAllowanceScope;
  partialIncrement: PartialIncrement;
  currency: string;
}

export interface PricingResult {
  lines: PricingLine[];
  currency: string;
  settings: PricingSettings;
  totals: {
    base: number;
    mileage: number;
    stops: number;
    waiting: number;
    minimumAdjustment: number;
    total: number;
  };
  /** Ordered, human-readable calculation trace for the audit record. */
  steps: string[];
}

export function miles(a: string, b: string) {
  if (a === b) return 0;
  const from = SITES.indexOf(a);
  const to = SITES.indexOf(b);
  if (from >= 0 && to >= 0) return DISTANCES[from][to];
  // Client-directory sites outside the demo matrix use a stable fallback
  // distance so address verification does not block order entry.
  return 10;
}

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const money2 = (value: number) => money(round2(value));

function resolveSettings(t: RateTerms): PricingSettings {
  const distanceMethod: DistanceMethod =
    t.distanceMethod ??
    (t.basis === "Original pickup"
      ? "Original pickup to each destination"
      : "Consecutive segments by destination quantity");

  const returnMethod: ReturnMethod =
    t.returnMethod ?? (t.returnMode === "Round trip" ? "Double mileage" : "One way");

  const includedMiles = Math.max(0, t.includedMiles ?? 0);
  const pricingModel =
    t.pricingModel ??
    (includedMiles > 0 ? "Base fee with included mileage" : "Mileage from first mile");

  const quantityMode: QuantityMode =
    t.quantityMode ??
    (t.units === "Per trip"
      ? "None"
      : t.tier > 0 || t.discount > 0
        ? "Tiered per item"
        : "Per item");

  return {
    pricingModel,
    distanceMethod,
    returnMethod,
    baseScope: t.baseScope ?? "Entire request",
    includedMiles,
    includedMilesScope: t.includedMilesScope ?? "Entire request",
    quantityMode,
    tierReset: t.tierReset ?? "Each destination",
    stopsEnabled: !!t.stopsEnabled || (t.extraStopFee ?? 0) > 0,
    stopChargeBasis: t.stopChargeBasis ?? "Delivery visits",
    stopChargeScope: t.stopChargeScope ?? "Entire request",
    waitingEnabled: !!t.waitingEnabled || (t.waitIncrementRate ?? 0) > 0,
    waitingScope: t.waitingScope ?? "Per order",
    partialIncrement: t.partialIncrement ?? "Round up",
    currency: t.currency ?? "USD",
  };
}

function resolveTiers(t: RateTerms, settings: PricingSettings): QuantityTier[] {
  if (settings.quantityMode !== "Tiered per item") return [];
  if (t.tiers && t.tiers.length) return t.tiers;
  // Mirror the legacy "first N full price, then a discount" rule.
  const tiers: QuantityTier[] = [{ upTo: t.tier > 0 ? t.tier : null, rate: t.rate }];
  if (t.discount > 0) tiers.push({ upTo: null, discountPct: t.discount });
  return tiers;
}

function tierRate(tier: QuantityTier | undefined, standardRate: number): number {
  if (!tier) return standardRate;
  if (typeof tier.rate === "number") return tier.rate;
  return standardRate * (1 - (tier.discountPct ?? 0) / 100);
}

function tierForPosition(position: number, tiers: QuantityTier[]): QuantityTier | undefined {
  return tiers.find((tier) => tier.upTo === null || position <= tier.upTo) ?? tiers[tiers.length - 1];
}

function incrementCount(
  billableMinutes: number,
  incrementMinutes: number,
  treatment: PartialIncrement
): number {
  if (billableMinutes <= 0 || incrementMinutes <= 0) return 0;
  const raw = billableMinutes / incrementMinutes;
  if (treatment === "Proportional") return raw;
  if (treatment === "Full increments only") return Math.floor(raw);
  return Math.ceil(raw - 1e-9);
}

export interface WaitingCharge {
  billableMinutes: number;
  increments: number;
  incrementRate: number;
  charge: number;
}

/**
 * Calculate the waiting charge from a contract's waiting rules. Exposed so a
 * driver-recorded waiting event can be priced the same way as the engine.
 */
export function waitingChargeFor(
  t: RateTerms,
  input: { waitMinutes?: number; waitByStop?: number[] }
): WaitingCharge {
  const incrementRate = Math.max(0, t.waitIncrementRate ?? 0);
  const enabled = !!t.waitingEnabled || incrementRate > 0;
  const incrementMinutes = Math.max(1, t.waitIncrementMinutes ?? 10);
  const allowance = Math.max(0, t.includedWaitMinutes ?? 0);
  const treatment = t.partialIncrement ?? "Round up";

  let billableMinutes = 0;
  if ((t.waitingScope ?? "Per order") === "Per stop" && input.waitByStop?.length) {
    billableMinutes = input.waitByStop.reduce((n, m) => n + Math.max(0, m - allowance), 0);
  } else {
    const total = input.waitMinutes ?? (input.waitByStop ?? []).reduce((n, m) => n + m, 0);
    billableMinutes = Math.max(0, total - allowance);
  }

  const increments = enabled ? incrementCount(billableMinutes, incrementMinutes, treatment) : 0;
  return {
    billableMinutes,
    increments,
    incrementRate,
    charge: round2(increments * incrementRate),
  };
}

interface Segment {
  dest: string;
  qty: number;
  distance: number;
  quantityBasis: number;
}

function buildSegments(
  origin: string,
  stops: StopInput[],
  method: DistanceMethod,
  distanceFn: (a: string, b: string) => number
): Segment[] {
  const onboardAfter = new Array<number>(stops.length);
  let remaining = 0;
  for (let i = stops.length - 1; i >= 0; i--) {
    remaining += stops[i].qty;
    onboardAfter[i] = remaining;
  }
  let prior = origin;
  return stops.map((stop, index) => {
    const distance =
      method === "Original pickup to each destination"
        ? distanceFn(origin, stop.dest)
        : distanceFn(prior, stop.dest);
    prior = stop.dest;
    const quantityBasis =
      method === "Consecutive segments by onboard quantity" ? onboardAfter[index] : stop.qty;
    return { dest: stop.dest, qty: stop.qty, distance, quantityBasis };
  });
}

/**
 * Price a request against the contract's rules and return an itemized,
 * reproducible calculation. Mirrors the Contract Rules specification:
 * base fee + included mileage, quantity tiers, the three distance methods,
 * return travel, stop charges, waiting time and minimums.
 */
export function priceContract(input: PricingInput, t: RateTerms): PricingResult {
  const settings = resolveSettings(t);
  const tiers = resolveTiers(t, settings);
  // In the base-fee model the excess-mile rate may differ from the standard
  // rate; quantity tiers fall back to whichever rate applies.
  const standardRate =
    settings.pricingModel === "Base fee with included mileage" && typeof t.excessRate === "number"
      ? t.excessRate
      : t.rate;
  const mileageMultiplier = t.returnMode === "Mileage premium" ? 1 + t.premium / 100 : 1;
  const segments = buildSegments(input.origin, input.stops, settings.distanceMethod, input.distance ?? miles);

  const totalQty = segments.reduce((n, s) => n + s.qty, 0);
  const minimumQuantity = Math.max(0, t.minimumQuantity ?? 0);
  const minimumShortfall =
    minimumQuantity > totalQty && settings.quantityMode !== "None" ? minimumQuantity - totalQty : 0;
  const minimumAffectsTiers = t.minimumAffectsTiers !== false;

  const steps: string[] = [];
  steps.push(`Select contract rules · ${settings.pricingModel} · ${settings.distanceMethod}`);
  if (minimumShortfall > 0) {
    steps.push(
      `Minimum quantity ${minimumQuantity} applies to ${totalQty} items` +
        (minimumAffectsTiers ? " and raises the billable quantity" : "")
    );
  }

  let remainingAllowance = settings.includedMiles;
  let cumulativeQuantity = 0;

  const lines: PricingLine[] = segments.map((segment, index) => {
    const isLast = index === segments.length - 1;
    const segmentQty = segment.quantityBasis + (isLast ? minimumShortfall : 0);

    let billableMiles = segment.distance;
    if (settings.returnMethod === "Double mileage") billableMiles *= 2;
    if (settings.returnMethod === "Defined return leg" && isLast) {
      billableMiles += Math.max(0, t.returnMiles ?? 0);
    }

    // Included-mileage allowance (consumed in the saved billing sequence).
    let covered = 0;
    if (settings.includedMiles > 0) {
      if (settings.includedMilesScope === "Entire request") {
        covered = Math.min(billableMiles, remainingAllowance);
        remainingAllowance -= covered;
      } else {
        covered = Math.min(billableMiles, settings.includedMiles);
      }
    }
    const excess = Math.max(0, billableMiles - covered);

    // Quantity tiering.
    let combinedRate = standardRate * mileageMultiplier;
    if (settings.quantityMode === "Per item") {
      combinedRate = standardRate * mileageMultiplier * segmentQty;
    } else if (settings.quantityMode === "Tiered per item") {
      const start = settings.tierReset === "Entire request" ? cumulativeQuantity : 0;
      let total = 0;
      for (let pos = start + 1; pos <= start + segmentQty; pos++) {
        total += tierRate(tierForPosition(pos, tiers), standardRate);
      }
      combinedRate = total * mileageMultiplier;
    }
    cumulativeQuantity += segmentQty;

    const mileageCharge = round2(excess * combinedRate);

    // Base fee scope.
    let baseFee = 0;
    if (settings.baseScope === "Entire request") {
      baseFee = index === 0 ? t.base : 0;
    } else if (settings.baseScope === "Each destination") {
      baseFee = t.base;
    } else {
      baseFee = round2(t.base * segment.qty);
    }

    const breakdown =
      `Base ${money2(baseFee)} + ` +
      `${billableMiles} mi` +
      (covered > 0 ? ` (−${covered} included)` : "") +
      ` × $${round2(combinedRate)}/mi` +
      (settings.quantityMode === "None" ? "" : ` × ${segmentQty} billable units`) +
      ` = ${money2(baseFee + mileageCharge)}`;

    return {
      index,
      dest: segment.dest,
      qty: segment.qty,
      distance: segment.distance,
      billableMiles,
      coveredMiles: covered,
      excessMiles: excess,
      quantityBasis: segmentQty,
      combinedRate: round2(combinedRate),
      baseFee,
      mileageCharge,
      stopFee: 0,
      waitingCharge: 0,
      minimumAdjustment: 0,
      value: round2(baseFee + mileageCharge),
      breakdown,
    };
  });

  // Stop charges (request-level or per destination).
  if (settings.stopsEnabled) {
    const includedStops = Math.max(0, t.includedStops ?? 0);
    const extraStopFee = Math.max(0, t.extraStopFee ?? 0);
    const deliveries = segments.length;
    const pickups = 1;
    const chargeable =
      settings.stopChargeBasis === "Pickup visits"
        ? pickups
        : settings.stopChargeBasis === "Both"
          ? deliveries + pickups
          : deliveries;
    if (settings.stopChargeScope === "Each destination" && deliveries > 0) {
      const perStop = Math.max(0, deliveries - includedStops) / deliveries;
      const fee = round2(perStop * extraStopFee);
      lines.forEach((line) => {
        line.stopFee = fee;
        line.value = round2(line.value + fee);
      });
      steps.push(`Stops: ${deliveries} destinations, ${includedStops} included → ${money2(fee)} each`);
    } else {
      const additional = Math.max(0, chargeable - includedStops);
      const fee = round2(additional * extraStopFee);
      if (lines.length) {
        lines[0].stopFee = fee;
        lines[0].value = round2(lines[0].value + fee);
        lines[0].breakdown += ` + ${additional} extra stop(s) ${money2(fee)}`;
      }
      steps.push(`Stops: ${chargeable} chargeable, ${includedStops} included → ${money2(fee)}`);
    }
  }

  // Waiting charge.
  if (settings.waitingEnabled) {
    const waiting = waitingChargeFor(t, input);
    if (lines.length && waiting.charge > 0) {
      lines[lines.length - 1].waitingCharge = waiting.charge;
      lines[lines.length - 1].value = round2(lines[lines.length - 1].value + waiting.charge);
      lines[lines.length - 1].breakdown += ` + waiting ${waiting.increments}×${money2(waiting.incrementRate)} = ${money2(waiting.charge)}`;
    }
    steps.push(`Waiting: ${waiting.billableMinutes} billable min → ${waiting.increments} increment(s) → ${money2(waiting.charge)}`);
  }

  // Minimums.
  const baseTotal = round2(sum(lines, (l) => l.baseFee));
  const mileageTotal = round2(sum(lines, (l) => l.mileageCharge));
  const stopTotal = round2(sum(lines, (l) => l.stopFee));
  const waitingTotal = round2(sum(lines, (l) => l.waitingCharge));

  const minimumCharge = Math.max(0, t.minimumCharge ?? 0);
  if (minimumCharge > 0) {
    const transportation = round2(baseTotal + mileageTotal);
    const preMinimum = round2(transportation + stopTotal + waitingTotal);
    const compared = t.minimumChargeScope === "Transportation only" ? transportation : preMinimum;
    if (compared < minimumCharge) {
      const adjustment = round2(minimumCharge - compared);
      if (lines.length) {
        const last = lines[lines.length - 1];
        last.minimumAdjustment = adjustment;
        last.value = round2(last.value + adjustment);
        last.breakdown += ` + minimum adjustment ${money2(adjustment)}`;
      }
      steps.push(`Minimum charge ${money2(minimumCharge)} → adjustment ${money2(adjustment)}`);
    }
  }

  const total = round2(sum(lines, (l) => l.value));
  steps.push(`Total ${money2(total)} (${settings.currency})`);

  return {
    lines,
    currency: settings.currency,
    settings,
    totals: {
      base: baseTotal,
      mileage: mileageTotal,
      stops: stopTotal,
      waiting: waitingTotal,
      minimumAdjustment: round2(sum(lines, (l) => l.minimumAdjustment)),
      total,
    },
    steps,
  };
}

/**
 * Backwards-compatible per-stop calculation used by the request preview.
 * Prefer `priceContract` when you need the full breakdown and totals.
 */
export function calculate(origin: string, stops: StopInput[], t: RateTerms): PricedStop[] {
  const result = priceContract({ origin, stops }, t);
  return result.lines.map((line) => ({
    dest: line.dest,
    qty: line.qty,
    leg: line.distance,
    bill: line.billableMiles,
    value: line.value,
    breakdown: line.breakdown,
  }));
}

export function contractTotal(rows: PricedStop[]) {
  return sum(rows, (x) => x.value);
}

export interface SnapshotMeta {
  contractVersionId?: string;
  contractNumber?: string;
  version?: number;
  pricingEffectiveDate?: string;
  distanceSource?: string;
  calculatedAt?: string;
}

/**
 * Capture everything needed to reproduce a priced order: the contract version,
 * distances, quantities, settings, totals and the calculation trace.
 */
export function buildPricingSnapshot(
  result: PricingResult,
  input: PricingInput,
  meta: SnapshotMeta = {}
): PricingSnapshot {
  return {
    contractVersionId: meta.contractVersionId,
    contractNumber: meta.contractNumber,
    version: meta.version,
    currency: result.currency,
    pricingEffectiveDate: meta.pricingEffectiveDate,
    calculatedAt: meta.calculatedAt ?? new Date().toISOString(),
    rounding: "Half-up to 2 decimal places",
    distanceSource: meta.distanceSource ?? "Site distance matrix",
    sequence: [input.origin, ...input.stops.map((stop) => stop.dest)],
    items: input.stops.map((stop) => ({ dest: stop.dest, qty: stop.qty })),
    lines: result.lines.map((line) => ({ ...line })),
    totals: { ...result.totals },
    settings: { ...result.settings },
    steps: [...result.steps],
  };
}
