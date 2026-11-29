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
});
