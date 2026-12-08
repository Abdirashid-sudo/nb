import { describe, expect, it } from "vitest";
import {
  ALL_ROLES,
  DEFAULT_ROLE_PERMISSIONS,
  ROLE_LABEL,
  allowedTabs,
  can,
  permissionsFor,
} from "@/lib/auth";
import {
  CLIENT_ROLES,
  STAFF_ROLES,
  isClientRole,
  isStaffRole,
  type Role,
} from "@/lib/types";

const LEGACY_CLIENT: Role = "Client";

describe("role taxonomy", () => {
  it("has exactly the four staff roles", () => {
    expect([...STAFF_ROLES]).toEqual(["Admin", "Manager", "Dispatcher", "Driver"]);
  });

  it("has exactly the three client-organization roles", () => {
    expect([...CLIENT_ROLES]).toEqual([
      "Account Manager",
      "Account Supervisor",
      "Operational User",
    ]);
  });

  it("classifies every role as staff or client", () => {
    for (const role of STAFF_ROLES) {
      expect(isStaffRole(role)).toBe(true);
      expect(isClientRole(role)).toBe(false);
    }
    for (const role of CLIENT_ROLES) {
      expect(isClientRole(role)).toBe(true);
      expect(isStaffRole(role)).toBe(false);
    }
    expect(isClientRole(LEGACY_CLIENT)).toBe(true);
    expect(isStaffRole(LEGACY_CLIENT)).toBe(false);
  });

  it("labels every role", () => {
    for (const role of ALL_ROLES) {
      expect(ROLE_LABEL[role]).toBeTruthy();
    }
    expect(ROLE_LABEL.Admin).toBe("Administrator");
  });

  it("grants staff administration to Admin only", () => {
    const adminPermissions = DEFAULT_ROLE_PERMISSIONS.Admin;
    expect(adminPermissions).toContain("manage-staff");
    expect(adminPermissions).toContain("approve-organizations");
    expect(DEFAULT_ROLE_PERMISSIONS.Manager).toContain("approve-organizations");
    for (const role of ALL_ROLES) {
      if (role === "Admin") continue;
      expect(DEFAULT_ROLE_PERMISSIONS[role]).not.toContain("manage-staff");
      if (role !== "Manager") {
        expect(DEFAULT_ROLE_PERMISSIONS[role]).not.toContain("approve-organizations");
      }
    }
  });
});

describe("dashboard tabs", () => {
  it("gives each staff role the right workspace sections", () => {
    expect(allowedTabs("Admin", true)).toEqual(
      expect.arrayContaining([
        "Dispatch board",
        "Financials",
        "Administration",
        "Customized Service Arrangements",
      ])
    );
    expect(allowedTabs("Manager", true)).toEqual(
      expect.arrayContaining(["Financials", "Administration", "Customized Service Arrangements"])
    );
    expect(allowedTabs("Driver", true)).toEqual(
      expect.arrayContaining(["My route", "Instructions", "My ledger", "Vehicle"])
    );

    const dispatcherTabs = allowedTabs("Dispatcher", true);
    expect(dispatcherTabs).toContain("Dispatch board");
    expect(dispatcherTabs).not.toContain("Administration");
    expect(dispatcherTabs).not.toContain("Customized Service Arrangements");
    expect(dispatcherTabs).not.toContain("Financials");

    const driverTabs = allowedTabs("Driver", true);
    expect(driverTabs).not.toContain("Administration");
    expect(driverTabs).not.toContain("Financials");
    expect(driverTabs).not.toContain("Dispatch board");
  });

  it("respects the manager financial flag", () => {
    expect(allowedTabs("Manager", false)).not.toContain("Financials");
    expect(allowedTabs("Manager", true)).toContain("Financials");
  });

  it("gives clients no operations tabs", () => {
    for (const role of [...CLIENT_ROLES, LEGACY_CLIENT]) {
      expect(allowedTabs(role, true)).toEqual([]);
    }
  });
});

describe("permission checks", () => {
  it("lets Admin do account and organization administration", () => {
    expect(can("Admin", "manage-staff")).toBe(true);
    expect(can("Admin", "approve-organizations")).toBe(true);
    expect(can("Admin", "admin")).toBe(true);
    expect(can("Admin", "Financials".toLowerCase())).toBe(true);
  });

  it("lets only Admin edit or delete orders", () => {
    expect(can("Admin", "edit-order")).toBe(true);
    expect(can("Admin", "delete-order")).toBe(true);
    for (const role of ["Manager", "Dispatcher", "Driver", ...CLIENT_ROLES, LEGACY_CLIENT] as Role[]) {
      expect(can(role, "edit-order")).toBe(false);
      expect(can(role, "delete-order")).toBe(false);
    }
  });

  it("lets Manager approve organizations but not administer staff", () => {
    expect(can("Manager", "admin")).toBe(true);
    expect(can("Manager", "contracts")).toBe(true);
    expect(can("Manager", "approve-organizations")).toBe(true);
    expect(can("Manager", "manage-staff")).toBe(false);
    expect(can("Manager", "financials", true)).toBe(true);
    expect(can("Manager", "financials", false)).toBe(false);
  });

  it("limits Dispatchers to delivery coordination", () => {
    expect(can("Dispatcher", "assign")).toBe(true);
    expect(can("Dispatcher", "quick-order")).toBe(true);
    expect(can("Dispatcher", "request-delivery")).toBe(true);
    expect(can("Dispatcher", "compose")).toBe(true);
    expect(can("Dispatcher", "admin")).toBe(false);
    expect(can("Dispatcher", "contracts")).toBe(false);
    expect(can("Dispatcher", "financials", true)).toBe(false);
    expect(can("Dispatcher", "manage-staff")).toBe(false);
  });

  it("limits Drivers to executing deliveries", () => {
    expect(can("Driver", "pickup")).toBe(true);
    expect(can("Driver", "deliver")).toBe(true);
    expect(can("Driver", "acknowledge")).toBe(true);
    expect(can("Driver", "assign")).toBe(false);
    expect(can("Driver", "admin")).toBe(false);
    expect(can("Driver", "compose")).toBe(false);
  });

  it("implements the client-role hierarchy", () => {
    for (const role of [...CLIENT_ROLES, LEGACY_CLIENT]) {
      expect(can(role, "request-delivery")).toBe(true);
      expect(can(role, "admin")).toBe(false);
      expect(can(role, "assign")).toBe(false);
    }
    expect(can("Account Manager", "manage-org-users")).toBe(true);
    expect(can("Account Supervisor", "manage-org-users")).toBe(false);
    expect(can("Operational User", "manage-org-users")).toBe(false);
    expect(can("Account Manager", "compose")).toBe(true);
    expect(can("Account Supervisor", "compose")).toBe(true);
    expect(can("Operational User", "compose")).toBe(false);
  });

  it("denies unknown actions", () => {
    expect(can("Admin", "not-a-real-action")).toBe(false);
  });

  it("only includes financials for Admin or a financial-enabled Manager", () => {
    expect(permissionsFor("Admin", false).has("financials")).toBe(true);
    expect(permissionsFor("Manager", false).has("financials")).toBe(false);
    expect(permissionsFor("Manager", true).has("financials")).toBe(true);
    expect(permissionsFor("Dispatcher", true).has("financials")).toBe(false);
  });
});
