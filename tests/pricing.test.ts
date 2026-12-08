import { describe, expect, it } from "vitest";
import { buildPricingSnapshot, calculate, priceContract, waitingChargeFor } from "@/lib/pricing";
import { STANDARD_RATE } from "@/lib/seed";
import type { RateTerms } from "@/lib/types";

const BASE: RateTerms = {
  base: 0,
  rate: 1,
  returnMode: "One way",
  premium: 0,
  basis: "Previous stop",
  units: "Per trip",
  tier: 0,
  discount: 0,
};

// Distances from the worked multi-destination example in the specification.
const LEGS: Record<string, number> = {
  "O>A": 10,
  "A>B": 8,
  "B>C": 12,
  "O>B": 16,
  "O>C": 25,
  "O>D": 40,
  "C>D": 10,
  "B>D": 30,
  "A>D": 38,
};
const distance = (from: string, to: string) => LEGS[`${from}>${to}`] ?? 0;

describe("base fee with included mileage", () => {
  it("charges only excess miles at the additional-mile rate", () => {
    const terms: RateTerms = {
      ...BASE,
      base: 25,
      rate: 2,
      pricingModel: "Base fee with included mileage",
      includedMiles: 10,
      includedMilesScope: "Entire request",
      baseScope: "Entire request",
      quantityMode: "None",
    };
    const result = priceContract(
      { origin: "O", stops: [{ dest: "A", qty: 1 }], distance: () => 16 },
      terms
    );
    expect(result.lines[0].excessMiles).toBe(6);
    expect(result.totals.mileage).toBe(12);
    expect(result.totals.total).toBe(37);
  });

  it("matches the quantity-tier example ($25 + 6 × $9 = $79)", () => {
    const terms: RateTerms = {
      ...BASE,
      base: 25,
      rate: 2,
      pricingModel: "Base fee with included mileage",
      includedMiles: 10,
      includedMilesScope: "Entire request",
      baseScope: "Entire request",
      quantityMode: "Tiered per item",
      tiers: [
        { upTo: 3, rate: 2 },
        { upTo: null, rate: 1.5 },
      ],
      tierReset: "Each destination",
    };
    const result = priceContract(
      { origin: "O", stops: [{ dest: "A", qty: 5 }], distance: () => 16 },
      terms
    );
    expect(result.lines[0].combinedRate).toBe(9);
    expect(result.totals.total).toBe(79);
  });

  it("uses a separate additional-mile rate when provided", () => {
    const terms: RateTerms = {
      ...BASE,
      base: 25,
      rate: 1.5,
      excessRate: 2.5,
      includedMiles: 10,
      includedMilesScope: "Entire request",
      quantityMode: "None",
    };
    const result = priceContract(
      { origin: "O", stops: [{ dest: "A", qty: 1 }], distance: () => 16 },
      terms
    );
    expect(result.totals.mileage).toBe(15);
    expect(result.totals.total).toBe(40);
  });

  it("charges nothing for a delivery exactly at the included-mileage limit", () => {
    const terms: RateTerms = {
      ...BASE,
      base: 25,
      rate: 2,
      includedMiles: 10,
      includedMilesScope: "Entire request",
      quantityMode: "None",
    };
    const result = priceContract(
      { origin: "O", stops: [{ dest: "A", qty: 1 }], distance: () => 10 },
      terms
    );
    expect(result.lines[0].excessMiles).toBe(0);
    expect(result.totals.total).toBe(25);
  });
});

describe("quantity tiers", () => {
  it("sums explicit per-item rates: 3 × $20 + 2 × $15 = $90", () => {
    const terms: RateTerms = {
      ...BASE,
      rate: 20,
      quantityMode: "Tiered per item",
      tiers: [
        { upTo: 3, rate: 20 },
        { upTo: null, rate: 15 },
      ],
      tierReset: "Each destination",
    };
    const result = priceContract(
      { origin: "O", stops: [{ dest: "A", qty: 5 }], distance: () => 1 },
      terms
    );
    expect(result.lines[0].combinedRate).toBe(90);
    expect(result.totals.mileage).toBe(90);
  });

  it("treats an explicit rate and an equivalent percentage discount the same", () => {
    const explicit: RateTerms = {
      ...BASE,
      rate: 2,
      quantityMode: "Tiered per item",
      tiers: [{ upTo: 3, rate: 2 }, { upTo: null, rate: 1.5 }],
    };
    const discounted: RateTerms = {
      ...BASE,
      rate: 2,
      quantityMode: "Tiered per item",
      tiers: [{ upTo: 3, rate: 2 }, { upTo: null, discountPct: 25 }],
    };
    const input = { origin: "O", stops: [{ dest: "A", qty: 5 }], distance: () => 10 };
    expect(priceContract(input, explicit).totals.total).toBe(90);
    expect(priceContract(input, discounted).totals.total).toBe(90);
  });
});

describe("the three distance methods", () => {
  const stops = [
    { dest: "A", qty: 2 },
    { dest: "B", qty: 3 },
    { dest: "C", qty: 5 },
  ];
  const make = (method: RateTerms["distanceMethod"]): RateTerms => ({
    ...BASE,
    rate: 1,
    quantityMode: "Per item",
    distanceMethod: method,
  });

  it("charges original pickup to each destination ($193)", () => {
    const result = priceContract(
      { origin: "O", stops, distance },
      make("Original pickup to each destination")
    );
    expect(result.totals.total).toBe(193);
  });

  it("charges consecutive segments by destination quantity ($104)", () => {
    const result = priceContract(
      { origin: "O", stops, distance },
      make("Consecutive segments by destination quantity")
    );
    expect(result.totals.total).toBe(104);
  });

  it("charges consecutive segments by onboard quantity ($224)", () => {
    const result = priceContract(
      { origin: "O", stops, distance },
      make("Consecutive segments by onboard quantity")
    );
    expect(result.totals.total).toBe(224);
  });
});

describe("return travel", () => {
  it("doubles billable miles and applies included mileage after doubling", () => {
    const terms: RateTerms = {
      ...BASE,
      base: 25,
      rate: 2,
      includedMiles: 10,
      returnMode: "Round trip",
    };
    const result = priceContract(
      { origin: "O", stops: [{ dest: "A", qty: 1 }], distance: () => 8 },
      terms
    );
    expect(result.lines[0].billableMiles).toBe(16);
    expect(result.lines[0].excessMiles).toBe(6);
    expect(result.totals.total).toBe(37);
  });

  it("adds a defined return leg to the final segment", () => {
    const terms: RateTerms = {
      ...BASE,
      rate: 1,
      returnMethod: "Defined return leg",
      returnMiles: 8,
      quantityMode: "None",
    };
    const result = priceContract(
      { origin: "O", stops: [{ dest: "A", qty: 1 }], distance: () => 8 },
      terms
    );
    expect(result.lines[0].billableMiles).toBe(16);
  });
});

describe("stops, waiting and minimums", () => {
  it("charges one extra stop when four stops include three", () => {
    const stops = [
      { dest: "A", qty: 1 },
      { dest: "B", qty: 1 },
      { dest: "C", qty: 1 },
      { dest: "D", qty: 1 },
    ];
    const terms: RateTerms = {
      ...BASE,
      rate: 0,
      stopsEnabled: true,
      includedStops: 3,
      extraStopFee: 10,
      stopChargeBasis: "Delivery visits",
    };
    const result = priceContract({ origin: "O", stops, distance }, terms);
    expect(result.totals.stops).toBe(10);
    expect(result.totals.total).toBe(10);
  });

  it("bills waiting beyond the allowance and nothing at the boundary", () => {
    const terms: RateTerms = {
      ...BASE,
      rate: 0,
      waitingEnabled: true,
      includedWaitMinutes: 20,
      waitIncrementMinutes: 10,
      waitIncrementRate: 10,
      partialIncrement: "Round up",
    };
    const input = { origin: "O", stops: [{ dest: "A", qty: 1 }], distance };
    expect(priceContract({ ...input, waitMinutes: 30 }, terms).totals.waiting).toBe(10);
    expect(priceContract({ ...input, waitMinutes: 20 }, terms).totals.waiting).toBe(0);
  });

  it("applies a minimum charge to transportation only", () => {
    const terms: RateTerms = {
      ...BASE,
      rate: 1,
      minimumCharge: 50,
      minimumChargeScope: "Transportation only",
    };
    const result = priceContract(
      { origin: "O", stops: [{ dest: "A", qty: 1 }], distance: () => 10 },
      terms
    );
    expect(result.totals.minimumAdjustment).toBe(40);
    expect(result.totals.total).toBe(50);
  });
});

describe("legacy terms compatibility", () => {
  it("reproduces the pre-engine per-stop price", () => {
    const rows = calculate("Main depot", [{ dest: "Central lab", qty: 5 }], {
      ...STANDARD_RATE,
    });
    // 10 base + 25 mi × $1.50/mi × 5 items = 197.50
    expect(rows[0].value).toBe(197.5);
  });
});

describe("auditable pricing snapshot", () => {
  it("captures the contract version, sequence, totals and steps", () => {
    const terms: RateTerms = {
      ...BASE,
      base: 25,
      rate: 2,
      includedMiles: 10,
      quantityMode: "None",
    };
    const input = { origin: "O", stops: [{ dest: "A", qty: 1 }], distance: () => 16 };
    const result = priceContract(input, terms);
    const snapshot = buildPricingSnapshot(result, input, {
      contractVersionId: "cv-1",
      contractNumber: "NB-2026-0142",
      version: 4,
      pricingEffectiveDate: "2026-01-01",
      calculatedAt: "2026-01-02T10:00:00.000Z",
    });

    expect(snapshot.contractVersionId).toBe("cv-1");
    expect(snapshot.contractNumber).toBe("NB-2026-0142");
    expect(snapshot.version).toBe(4);
    expect(snapshot.pricingEffectiveDate).toBe("2026-01-01");
    expect(snapshot.sequence).toEqual(["O", "A"]);
    expect(snapshot.items).toEqual([{ dest: "A", qty: 1 }]);
    expect(snapshot.lines[0]).toMatchObject({ dest: "A", billableMiles: 16, excessMiles: 6 });
    expect(snapshot.totals.total).toBe(37);
    expect(snapshot.rounding).toMatch(/2 decimal/);
    expect(snapshot.steps.length).toBeGreaterThan(0);
  });

  it("keeps the prior calculation when a quantity change reprices the request", () => {
    const terms: RateTerms = {
      ...BASE,
      rate: 2,
      quantityMode: "Per item",
    };
    const first = buildPricingSnapshot(
      priceContract({ origin: "O", stops: [{ dest: "A", qty: 2 }], distance: () => 10 }, terms),
      { origin: "O", stops: [{ dest: "A", qty: 2 }], distance: () => 10 }
    );
    const second = buildPricingSnapshot(
      priceContract({ origin: "O", stops: [{ dest: "A", qty: 5 }], distance: () => 10 }, terms),
      { origin: "O", stops: [{ dest: "A", qty: 5 }], distance: () => 10 }
    );

    expect(first.totals.total).toBe(40);
    expect(second.totals.total).toBe(100);
    // The earlier snapshot is immutable, so the original charge stays traceable.
    expect(first.items).toEqual([{ dest: "A", qty: 2 }]);
    expect(first.totals.total).toBe(40);
  });
});

describe("waiting charge helper", () => {
  it("matches the worked example: 30 minutes, 20 included, $10 per 10 minutes", () => {
    const terms: RateTerms = {
      ...BASE,
      waitingEnabled: true,
      includedWaitMinutes: 20,
      waitIncrementMinutes: 10,
      waitIncrementRate: 10,
      partialIncrement: "Round up",
      waitingScope: "Per order",
    };
    expect(waitingChargeFor(terms, { waitMinutes: 30 }).charge).toBe(10);
    expect(waitingChargeFor(terms, { waitMinutes: 20 }).charge).toBe(0);
  });

  it("supports proportional and full-increment treatments", () => {
    const base: RateTerms = {
      ...BASE,
      waitingEnabled: true,
      includedWaitMinutes: 0,
      waitIncrementMinutes: 10,
      waitIncrementRate: 10,
    };
    expect(waitingChargeFor({ ...base, partialIncrement: "Proportional" }, { waitMinutes: 15 }).charge).toBe(15);
    expect(waitingChargeFor({ ...base, partialIncrement: "Full increments only" }, { waitMinutes: 15 }).charge).toBe(10);
  });
});
