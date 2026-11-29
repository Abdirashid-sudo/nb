import { describe, expect, it } from "vitest";
import { safeNextPath } from "@/lib/supabase-config";

describe("safeNextPath", () => {
  it("allows internal paths", () => {
    expect(safeNextPath("/app")).toBe("/app");
    expect(safeNextPath("/app/dispatch")).toBe("/app/dispatch");
  });

  it("rejects external or malformed redirects", () => {
    expect(safeNextPath("https://evil.example")).toBe("/app");
    expect(safeNextPath("//evil.example")).toBe("/app");
    expect(safeNextPath("/\\evil.example")).toBe("/app");
    expect(safeNextPath("app")).toBe("/app");
    expect(safeNextPath(null)).toBe("/app");
    expect(safeNextPath(undefined)).toBe("/app");
  });
});
