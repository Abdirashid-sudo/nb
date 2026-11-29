import { describe, expect, it } from "vitest";
import { mapOrgUserRows, mapStaffRows } from "@/lib/account-mapping";

describe("account row mapping", () => {
  it("maps snake_case staff rows so the admin dashboard can list invited users", () => {
    const mapped = mapStaffRows([
      {
        id: "u1",
        email: "new@nbcourier.com",
        role: "Dispatcher",
        account_type: "staff",
        status: "active",
        organization_id: null,
        display_name: "New Hire",
      },
    ]);

    expect(mapped).toEqual([
      {
        id: "u1",
        email: "new@nbcourier.com",
        role: "Dispatcher",
        accountType: "staff",
        status: "active",
        organizationId: null,
        displayName: "New Hire",
      },
    ]);
    expect(mapped[0].accountType).toBe("staff");
  });

  it("defaults missing type and status instead of hiding the row", () => {
    const [mapped] = mapStaffRows([{ id: "u2", email: "x@y.com", role: "Driver" }]);
    expect(mapped.accountType).toBe("staff");
    expect(mapped.status).toBe("active");
    expect(mapped.displayName).toBeNull();
    expect(mapped.organizationId).toBeNull();
  });

  it("maps organization users including their organization id", () => {
    const mapped = mapOrgUserRows([
      {
        id: "c1",
        email: "am@clinic.org",
        role: "Account Manager",
        status: "active",
        organization_id: "org-1",
        display_name: "Clinic AM",
      },
    ]);
    expect(mapped[0]).toMatchObject({
      id: "c1",
      role: "Account Manager",
      organizationId: "org-1",
      displayName: "Clinic AM",
    });
  });

  it("returns an empty array for malformed RPC data", () => {
    expect(mapStaffRows(null)).toEqual([]);
    expect(mapStaffRows({})).toEqual([]);
    expect(mapOrgUserRows(undefined)).toEqual([]);
  });
});
