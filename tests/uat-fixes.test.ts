import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { invoiceDueDate, invoiceEligibility } from "@/lib/invoices";
import { locationAddress } from "@/lib/types";
import type { Invoice, Order } from "@/lib/types";
import { miles } from "@/lib/pricing";

const schema = readFileSync(
  fileURLToPath(new URL("../supabase/schema.sql", import.meta.url)),
  "utf8"
);

const order = (patch: Partial<Order>): Order => ({
  id: 1,
  from: "Main depot",
  to: "Central lab",
  cargo: "Specimen tubes",
  cool: false,
  weight: 5,
  qty: 1,
  driver: null,
  status: "Delivered",
  due: 900,
  mins: 30,
  mi: 12,
  value: 40,
  urgent: false,
  issue: "",
  history: [],
  instructions: "",
  account: 0,
  createdAt: "2026-12-10T10:00:00.000Z",
  ...patch,
});

describe("invoice eligibility", () => {
  const invoices: Invoice[] = [
    {
      id: "inv-1",
      clientId: "c1",
      periodStart: "2026-12-01",
      periodEnd: "2026-12-15",
      status: "Finalized",
      currency: "USD",
      subtotal: 40,
      adjustments: 0,
      total: 40,
      orderCount: 1,
      lines: [
        {
          id: "line-2",
          orderId: 2,
          quantity: 1,
          mileage: 12,
          baseFee: 10,
          mileageCharge: 30,
          waitingCharge: 0,
          adjustment: 0,
          lineTotal: 40,
        },
      ],
    },
  ];

  it("includes delivered, unbilled orders in range and explains every exclusion", () => {
    const result = invoiceEligibility(
      [
        order({ id: 1 }),
        order({ id: 2 }),
        order({ id: 3, status: "Draft" }),
        order({ id: 4, status: "In transit" }),
        order({ id: 5, createdAt: "2026-11-01T10:00:00.000Z" }),
        order({ id: 6, status: "Cancelled" }),
      ],
      0,
      "2026-12-01",
      "2026-12-15",
      invoices
    );
    expect(result.eligible.map((item) => item.id)).toEqual([1]);
    expect(result.eligible[0].value).toBe(40);
    expect(result.excluded.map((item) => item.order.id).sort()).toEqual([2, 3, 4, 5, 6]);
    expect(result.excluded.find((item) => item.order.id === 2)?.reason).toContain("Already billed");
    expect(result.excluded.find((item) => item.order.id === 3)?.reason).toContain("Draft");
    expect(result.excluded.find((item) => item.order.id === 5)?.reason).toContain("Outside billing period");
  });

  it("computes a net-30 due date from the period end", () => {
    expect(invoiceDueDate("2026-12-31")).toBe("2027-01-30");
  });
});

describe("location addresses and fallback distances", () => {
  it("prefers structured address fields and falls back to legacy text", () => {
    expect(
      locationAddress({ street: "1 Main St", suite: "Suite 2", city: "Springfield", state: "IL", zip: "62701" })
    ).toBe("1 Main St, Suite 2, Springfield IL 62701");
    expect(locationAddress({ address: "1 Main St, Springfield IL" })).toBe("1 Main St, Springfield IL");
  });

  it("keeps custom client sites priceable", () => {
    expect(miles("Main depot", "Central lab")).toBe(25);
    expect(miles("Main depot", "Custom clinic")).toBe(10);
    expect(miles("Custom clinic", "Custom clinic")).toBe(0);
  });
});

describe("UAT schema support", () => {
  it("creates profiles on organization invitation and supports acceptance", () => {
    expect(schema).toContain("insert into public.profiles");
    expect(schema).toContain("create or replace function public.accept_invitation");
    expect(schema).toMatch(/drop function if exists public\.assign_organization_user\(uuid, uuid, text\)/);
  });

  it("persists address snapshots, drafts and invoice due dates", () => {
    expect(schema).toContain("add column if not exists from_address text");
    expect(schema).toContain("add column if not exists to_address text");
    expect(schema).toContain("create or replace function public.submit_order");
    expect(schema).toContain("add column if not exists due_date date");
    expect(schema).toContain("already billed on another invoice");
  });

  it("tracks email provider delivery and structured client locations", () => {
    expect(schema).toContain("add column if not exists provider_id text");
    expect(schema).toContain("add column if not exists delivered_at timestamptz");
    expect(schema).toContain("p_status in ('success', 'delivered'");
    expect(schema).toContain("add column if not exists label text");
    expect(schema).toContain("add column if not exists street text");
  });
});
