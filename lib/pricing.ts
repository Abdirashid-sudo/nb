import { DISTANCES, SITES, money, sum } from "./seed";
import type { RateTerms } from "./types";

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

export function miles(a: string, b: string) {
  return DISTANCES[SITES.indexOf(a)][SITES.indexOf(b)];
}

export function calculate(origin: string, stops: StopInput[], t: RateTerms): PricedStop[] {
  let prior = origin;
  return stops.map(({ dest, qty }, idx) => {
    const leg = miles(prior, dest);
    const bill = miles(t.basis === "Previous stop" ? prior : origin, dest);
    const units =
      t.units === "Per trip"
        ? 1
        : Math.min(qty, t.tier) + Math.max(0, qty - t.tier) * (1 - t.discount / 100);
    const factor =
      t.returnMode === "Round trip"
        ? 2
        : t.returnMode === "Mileage premium"
          ? 1 + t.premium / 100
          : 1;
    const base = idx === 0 ? t.base : 0;
    const value = Math.round((base + bill * t.rate * factor * units) * 100) / 100;
    const breakdown = `Base ${money(base)} + ${bill} mi × $${t.rate}/mi × ${factor} return factor × ${units} billable units = ${money(value)}`;
    prior = dest;
    return { dest, qty, leg, bill, value, breakdown };
  });
}

export function contractTotal(rows: PricedStop[]) {
  return sum(rows, (x) => x.value);
}
