import type { DbShape, Order } from "./types";
import { sum } from "./seed";

export function queue(db: DbShape, i: number): Order[] {
  return db.orders
    .filter((o) => o.driver === i && o.status !== "Delivered")
    .sort(
      (a, b) =>
        Number(b.status === "In transit") - Number(a.status === "In transit") ||
        a.due - b.due
    );
}

/** Operational reason why driver i cannot take order o ('' = eligible). */
export function reason(db: DbShape, orderId: number, driverIdx: number): string {
  const o = db.orders.find((x) => x.id === orderId);
  const d = db.drivers[driverIdx];
  if (!o || !d) return "Unknown order or driver";
  if (!d.online) return "Offline";
  if (!d.uniform || !d.clear) return "Readiness or clearance missing";
  if (o.cool && !d.cool) return "Coolant missing";
  if (o.weight > d.lift) return "Individual lift exceeded";
  const q = queue(db, driverIdx).filter((x) => x.id !== o.id);
  if (o.qty + sum(q, (x) => x.qty) > d.cap) return "Vehicle capacity exceeded";
  let m = 630;
  const schedule = [...q, o].sort(
    (a, b) =>
      Number(b.status === "In transit") - Number(a.status === "In transit") ||
      a.due - b.due
  );
  if (schedule.some((x) => (m += x.mins) > x.due)) return "Deadline conflict";
  return "";
}

export function milesFor(a: string, b: string, sites: string[], matrix: number[][]) {
  return matrix[sites.indexOf(a)]?.[sites.indexOf(b)] ?? 0;
}
