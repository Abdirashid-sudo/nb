import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const schema = readFileSync(
  fileURLToPath(new URL("../supabase/schema.sql", import.meta.url)),
  "utf8"
);

function has(pattern: RegExp | string): boolean {
  return typeof pattern === "string" ? schema.includes(pattern) : pattern.test(schema);
}

describe("account architecture in the database schema", () => {
  it("defines staff and client-organization roles", () => {
    for (const role of ["Dispatcher", "Manager", "Admin", "Driver"]) {
      expect(has(role)).toBe(true);
    }
    expect(has("'Account Manager'")).toBe(true);
    expect(has("'Account Supervisor'")).toBe(true);
    expect(has("'Operational User'")).toBe(true);
  });

  it("stores account type, status and organization membership", () => {
    expect(has(/profiles\s+add column if not exists account_type/i)).toBe(true);
    expect(has(/profiles\s+add column if not exists status/i)).toBe(true);
    expect(has(/profiles\s+add column if not exists organization_id/i)).toBe(true);
    expect(has(/clients\s+add column if not exists status/i)).toBe(true);
    expect(has(/clients\s+add column if not exists registration_email/i)).toBe(true);
    expect(has(/orders\s+add column if not exists organization_id/i)).toBe(true);
    expect(has("profiles_organization_fk")).toBe(true);
    expect(has("orders_organization_fk")).toBe(true);
  });

  it("keeps a configurable permission catalogue", () => {
    expect(has("create table if not exists public.permissions")).toBe(true);
    expect(has("create table if not exists public.role_permissions")).toBe(true);
    expect(has("create or replace function public.has_permission")).toBe(true);
    expect(has("'manage-staff'")).toBe(true);
    expect(has("'approve-organizations'")).toBe(true);
    expect(has("'manage-org-users'")).toBe(true);
    expect(has("'edit-order'")).toBe(true);
    expect(has("'delete-order'")).toBe(true);
  });

  it("enforces status and organization gating in caller helpers", () => {
    expect(has("p.status <> 'active'")).toBe(true);
    expect(has("c.status <> 'active'")).toBe(true);
    expect(has("create or replace function public.my_organization_id")).toBe(true);
    expect(has("create or replace function public.my_client_slot")).toBe(true);
    expect(has("create or replace function public.my_driver_slot")).toBe(true);
  });

  it("scopes client reads by organization", () => {
    expect(has(/organization_id = public\.my_organization_id\(\)/)).toBe(true);
    expect(has(/client_id = public\.my_organization_id\(\)/)).toBe(true);
    expect(has(/id = public\.my_org_id_any_status\(\)/)).toBe(true);
  });

  it("implements registration, approval and account lifecycle", () => {
    expect(has("create or replace function public.register_organization")).toBe(true);
    expect(has("create or replace function public.review_organization")).toBe(true);
    expect(has("create or replace function public.upsert_staff_profile")).toBe(true);
    expect(has("create or replace function public.assign_organization_user")).toBe(true);
    expect(has("create or replace function public.set_profile_status")).toBe(true);
    expect(has("create or replace function public.manage_organization_user")).toBe(true);
    expect(has("create or replace function public.list_profiles")).toBe(true);
    expect(has("create or replace function public.list_organization_users")).toBe(true);
    expect(has("'pending'")).toBe(true);
  });

  it("implements administrator-only order editing and deletion", () => {
    expect(has("create or replace function public.update_order")).toBe(true);
    expect(has("create or replace function public.delete_order")).toBe(true);
    expect(has("if not public.has_permission('edit-order')")).toBe(true);
    expect(has("if not public.has_permission('delete-order')")).toBe(true);
    expect(has("where permission in ('edit-order', 'delete-order') and role <> 'Admin'")).toBe(true);
  });

  it("supports driver-slot assignment during staff provisioning", () => {
    expect(has("p_driver_idx integer default null")).toBe(true);
    expect(has("Unknown driver slot")).toBe(true);
  });

  it("versions contract rules and stores pricing snapshots on orders", () => {
    expect(has("create table if not exists public.contract_versions")).toBe(true);
    expect(has("unique (client_id, service, version)")).toBe(true);
    expect(has("set status = 'Superseded'")).toBe(true);
    expect(has("contract_version_id")).toBe(true);
    expect(has("pricing_snapshot jsonb")).toBe(true);
    expect(has("p_snapshot jsonb default null")).toBe(true);
    expect(has("contract versions scoped read")).toBe(true);
  });

  it("stores contract-record identifiers and a billing contact", () => {
    expect(has("add column if not exists account_number text")).toBe(true);
    expect(has("add column if not exists company_identifier text")).toBe(true);
    expect(has("add column if not exists tax_id text")).toBe(true);
    expect(has("add column if not exists billing_contact_name text")).toBe(true);
    expect(has("add column if not exists billing_contact_email text")).toBe(true);
    expect(has("clients_account_number_idx")).toBe(true);
  });

  it("scopes contract rules to item types and locations", () => {
    expect(has("add column if not exists item_types jsonb")).toBe(true);
    expect(has("add column if not exists locations jsonb")).toBe(true);
    expect(has("v_item_types jsonb")).toBe(true);
    expect(has("v_locations jsonb")).toBe(true);
  });

  it("retains versioned contract documents", () => {
    expect(has("create table if not exists public.contract_documents")).toBe(true);
    expect(has("contract documents scoped read")).toBe(true);
    expect(has("create or replace function public.add_contract_document")).toBe(true);
    expect(has("values ('contracts', 'contracts', false)")).toBe(true);
  });

  it("produces itemized invoices that prevent duplicate billing", () => {
    expect(has("create table if not exists public.invoices")).toBe(true);
    expect(has("create table if not exists public.invoice_lines")).toBe(true);
    expect(has("create table if not exists public.invoice_adjustments")).toBe(true);
    expect(has("invoices_period_unique")).toBe(true);
    expect(has("create or replace function public.create_invoice_draft")).toBe(true);
    expect(has("create or replace function public.finalize_invoice")).toBe(true);
    expect(has("create or replace function public.add_invoice_adjustment")).toBe(true);
    expect(has("already billed on another invoice")).toBe(true);
  });

  it("manages client locations and departments", () => {
    expect(has("create table if not exists public.client_locations")).toBe(true);
    expect(has("create table if not exists public.client_departments")).toBe(true);
    expect(has("create or replace function public.upsert_client_location")).toBe(true);
    expect(has("create or replace function public.upsert_client_department")).toBe(true);
    expect(has("client locations scoped read")).toBe(true);
    expect(has("client departments scoped read")).toBe(true);
  });

  it("logs email delivery and supports retries", () => {
    expect(has("create table if not exists public.email_messages")).toBe(true);
    expect(has("create or replace function public.create_email_message")).toBe(true);
    expect(has("create or replace function public.update_email_message")).toBe(true);
    expect(has("create or replace function public.record_password_reset")).toBe(true);
    expect(has("email messages restricted read")).toBe(true);
  });

  it("keeps a restricted central audit history", () => {
    expect(has("create table if not exists public.audit_events")).toBe(true);
    expect(has("create or replace function public.record_audit_event")).toBe(true);
    expect(has("create or replace function public.record_login_attempt")).toBe(true);
    expect(has("audit events restricted read")).toBe(true);
    expect(has("actor_id uuid")).toBe(true);
    expect(has("user_agent text")).toBe(true);
  });

  it("records and audits driver waiting time", () => {
    expect(has("add column if not exists wait_minutes integer")).toBe(true);
    expect(has("add column if not exists waiting_charge numeric")).toBe(true);
    expect(has("add column if not exists waiting_history jsonb")).toBe(true);
    expect(has("create or replace function public.record_order_waiting")).toBe(true);
    expect(has("Explain the correction")).toBe(true);
  });

  it("records order pricing revisions without losing the prior calculation", () => {
    expect(has("pricing_revision")).toBe(true);
    expect(has("pricing_history jsonb")).toBe(true);
    expect(has("create or replace function public.apply_pricing_revision")).toBe(true);
    expect(has("'Pricing revision '")).toBe(true);
  });
});
