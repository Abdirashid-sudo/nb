import { describe, expect, it } from "vitest";
import { seedDb } from "@/lib/seed";
import { CLIENT_ROLES, STAFF_ROLES, isClientRole } from "@/lib/types";

describe("demo seed data", () => {
  const db = seedDb();

  it("includes staff and organization users", () => {
    expect(db.staff?.length).toBeGreaterThan(0);
    expect(db.orgUsers?.length).toBeGreaterThan(0);

    for (const member of db.staff ?? []) {
      expect([...STAFF_ROLES, ...CLIENT_ROLES, "Client"]).toContain(member.role);
      expect(["staff", "client"]).toContain(member.accountType);
    }
    for (const user of db.orgUsers ?? []) {
      expect(CLIENT_ROLES).toContain(user.role as (typeof CLIENT_ROLES)[number]);
    }
  });

  it("gives organizations an explicit active status", () => {
    expect(db.clients.length).toBeGreaterThan(0);
    for (const client of db.clients) {
      expect(client.status).toBe("active");
      expect(client.active).toBe(true);
    }
  });

  it("maps orders to an account slot", () => {
    expect(db.orders.length).toBeGreaterThan(0);
    for (const order of db.orders) {
      expect(typeof order.account).toBe("number");
      expect(order.account).toBeGreaterThanOrEqual(0);
      expect(order.account).toBeLessThan(db.clients.length);
    }
  });

  it("assigns staff roles only to staff accounts and client roles to client users", () => {
    for (const member of db.staff ?? []) {
      if (member.accountType === "staff") {
        expect(isClientRole(member.role)).toBe(false);
      } else {
        expect(isClientRole(member.role)).toBe(true);
      }
    }
  });
});
