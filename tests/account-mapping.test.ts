import { describe, expect, it } from "vitest";
import {
  mapContractDocumentRow,
  mapContractVersionRow,
  mapInvoiceAdjustmentRow,
  mapInvoiceLineRow,
  mapInvoiceRow,
  mapAuditEventRow,
  mapEmailMessageRow,
  mapClientLocationRow,
  mapClientDepartmentRow,
  mapOrgUserRows,
  mapRateTermsRow,
  mapStaffRows,
} from "@/lib/account-mapping";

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

describe("contract rule mapping", () => {
  it("maps the Contract Rules columns including their defaults", () => {
    const terms = mapRateTermsRow({
      base: "25",
      rate: "2",
      return_mode: "One way",
      basis: "Original pickup",
      units: "Per item",
      tier: "3",
      discount: "25",
      pricing_model: "Base fee with included mileage",
      included_miles: "10",
      included_miles_scope: "Entire request",
      distance_method: "Original pickup to each destination",
      quantity_mode: "Tiered per item",
      tiers: [{ upTo: 3, rate: 2 }, { upTo: null, discountPct: 25 }],
      minimum_affects_tiers: false,
      currency: "USD",
    });
    expect(terms).toMatchObject({
      base: 25,
      rate: 2,
      includedMiles: 10,
      pricingModel: "Base fee with included mileage",
      distanceMethod: "Original pickup to each destination",
      quantityMode: "Tiered per item",
      minimumAffectsTiers: false,
    });
    expect(terms.tiers).toEqual([
      { upTo: 3, rate: 2 },
      { upTo: null, discountPct: 25 },
    ]);
  });

  it("maps a versioned contract row with metadata and terms", () => {
    const version = mapContractVersionRow({
      id: "v1",
      client_id: "c1",
      service: "Specimen tubes",
      contract_number: "NB-2026-0142",
      version: 3,
      status: "Active",
      currency: "USD",
      effective_date: "2026-01-01",
      terms: { base: 10, rate: 1.5, pricingModel: "Mileage from first mile" },
      approved_by_name: "Manager",
    });
    expect(version).toMatchObject({
      id: "v1",
      clientId: "c1",
      service: "Specimen tubes",
      contractNumber: "NB-2026-0142",
      version: 3,
      status: "Active",
      effectiveDate: "2026-01-01",
      approvedBy: "Manager",
    });
    expect(version.terms.base).toBe(10);
    // Legacy defaults fill any fields the stored snapshot omits.
    expect(version.terms.returnMode).toBe("One way");
    expect(version.terms.units).toBe("Per item");
  });

  it("maps a contract document row with its version and uploader", () => {
    const document = mapContractDocumentRow({
      id: "d1",
      client_id: "c1",
      service: "Specimen tubes",
      kind: "Signed agreement",
      file_name: "agreement.pdf",
      storage_path: "c1/123-agreement.pdf",
      size_bytes: 2048,
      version: 2,
      status: "Signed",
      effective_date: "2026-01-01",
      uploaded_by_name: "Manager",
      uploaded_at: "2026-01-02T10:00:00Z",
    });
    expect(document).toMatchObject({
      id: "d1",
      clientId: "c1",
      service: "Specimen tubes",
      kind: "Signed agreement",
      fileName: "agreement.pdf",
      storagePath: "c1/123-agreement.pdf",
      version: 2,
      status: "Signed",
      uploadedBy: "Manager",
    });
  });
});

describe("invoice mapping", () => {
  it("maps invoice, line and adjustment rows", () => {
    const invoice = mapInvoiceRow({
      id: "i1",
      client_id: "c1",
      period_start: "2026-01-01",
      period_end: "2026-01-31",
      status: "Finalized",
      subtotal: "250.50",
      adjustments: "-10",
      total: "240.50",
      order_count: 3,
      finalized_by_name: "Manager",
    });
    expect(invoice).toMatchObject({
      id: "i1",
      clientId: "c1",
      status: "Finalized",
      subtotal: 250.5,
      adjustments: -10,
      total: 240.5,
      orderCount: 3,
      finalizedBy: "Manager",
    });

    const line = mapInvoiceLineRow({
      id: "l1",
      order_id: 42,
      order_number: 42,
      service: "Specimen tubes",
      quantity: 2,
      mileage: 12,
      base_fee: 10,
      mileage_charge: 36,
      waiting_charge: 10,
      line_total: 56,
    });
    expect(line).toMatchObject({ orderId: 42, quantity: 2, baseFee: 10, mileageCharge: 36, waitingCharge: 10, lineTotal: 56 });

    const adjustment = mapInvoiceAdjustmentRow({ id: "a1", amount: "-10", reason: "Credit" });
    expect(adjustment).toMatchObject({ amount: -10, reason: "Credit" });
  });
});

describe("audit mapping", () => {
  it("maps an audit event with actor, context and values", () => {
    const event = mapAuditEventRow({
      id: "a1",
      created_at: "2026-01-02T10:00:00Z",
      actor_email: "manager@nbmed.test",
      actor_name: "Morgan",
      actor_role: "Manager",
      action: "invoice.finalized",
      entity_type: "invoice",
      entity_id: "inv-1",
      result: "success",
      reason: "Month end",
      new_values: { total: 100 },
      ip: "10.0.0.1",
      user_agent: "Test",
    });
    expect(event).toMatchObject({
      id: "a1",
      actorEmail: "manager@nbmed.test",
      actorRole: "Manager",
      action: "invoice.finalized",
      entityType: "invoice",
      entityId: "inv-1",
      result: "success",
      ip: "10.0.0.1",
    });
    expect(event.newValues).toEqual({ total: 100 });
  });
});

describe("email message mapping", () => {
  it("maps delivery status, attempts and recipient", () => {
    const message = mapEmailMessageRow({
      id: "e1",
      created_at: "2026-01-02T10:00:00Z",
      purpose: "registration_received",
      recipient: "client@facility.org",
      subject: "We received your registration",
      status: "failed",
      error: "Mailbox unavailable",
      attempts: 2,
      last_attempt_at: "2026-01-02T10:05:00Z",
    });
    expect(message).toMatchObject({
      id: "e1",
      purpose: "registration_received",
      recipient: "client@facility.org",
      status: "failed",
      error: "Mailbox unavailable",
      attempts: 2,
    });
  });
});

describe("client location and department mapping", () => {
  it("maps active locations and departments", () => {
    const location = mapClientLocationRow({
      id: "loc1",
      client_id: "c1",
      name: "Valley hospital",
      address: "1 Main St",
      phone: "555",
      active: true,
    });
    expect(location).toMatchObject({ id: "loc1", clientId: "c1", name: "Valley hospital", active: true });

    const department = mapClientDepartmentRow({
      id: "dep1",
      client_id: "c1",
      name: "Lab",
      contact_email: "lab@facility.org",
      active: false,
    });
    expect(department).toMatchObject({ id: "dep1", name: "Lab", contactEmail: "lab@facility.org", active: false });
  });
});
