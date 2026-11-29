import { describe, expect, it } from "vitest";
import { DEMO_ACCOUNTS, demoAccountById, demoTabFor } from "@/lib/demo-auth";
import { ALL_ROLES } from "@/lib/auth";
import { isClientRole } from "@/lib/types";

describe("demo accounts", () => {
  it("covers every role so each dashboard can be reviewed", () => {
    const roles = new Set(DEMO_ACCOUNTS.map((account) => account.role));
    for (const role of ALL_ROLES) {
      expect(roles.has(role)).toBe(true);
    }
  });

  it("marks staff and client accounts correctly", () => {
    for (const account of DEMO_ACCOUNTS) {
      if (isClientRole(account.role)) {
        expect(account.accountType).toBe("client");
        expect(account.organizationId).toBeTruthy();
        expect(account.clientIdx).not.toBeNull();
      } else {
        expect(account.accountType).toBe("staff");
        expect(account.organizationId).toBeNull();
      }
      expect(account.status).toBe("active");
    }
  });

  it("resolves demo sessions by id", () => {
    expect(demoAccountById("admin")?.role).toBe("Admin");
    expect(demoAccountById("client-north-valley")?.role).toBe("Account Manager");
    expect(demoAccountById("missing")).toBeNull();
    expect(demoAccountById(undefined)).toBeNull();
  });

  it("routes each account to its starting tab", () => {
    expect(demoTabFor({ role: "Admin" })).toBe("Dispatch board");
    expect(demoTabFor({ role: "Driver" })).toBe("My route");
    expect(demoTabFor({ role: "Account Manager" })).toBe("Client portal");
    expect(demoTabFor({ role: "Operational User" })).toBe("Client portal");
  });
});
