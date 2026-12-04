import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  new URL(
    "../supabase/migrations/20261203230000_create_education_assessments.sql",
    import.meta.url,
  ),
  "utf8",
).replace(/\r\n/g, "\n");

describe("Education OS assessment schema contract", () => {
  it("stores subjects, assessments, and results as separate organization-owned records", () => {
    expect(migration).toContain("create table public.school_subjects");
    expect(migration).toContain("create table public.school_assessments");
    expect(migration).toContain("create table public.school_assessment_results");
    expect(migration).toMatch(
      /foreign key \(organization_id, subject_id\)\s+references public\.school_subjects \(organization_id, id\)/,
    );
    expect(migration).toMatch(
      /foreign key \(organization_id, enrollment_id\)\s+references public\.student_enrollments \(organization_id, id\)/,
    );
  });

  it("requires active Education OS entitlement and assessment permission at the database boundary", () => {
    expect(migration).toContain(
      "public.is_organization_product_active(organization_id, 'school_os')",
    );
    expect(migration).toContain(
      "public.current_user_has_permission(organization_id, 'school.assessments.read')",
    );
    expect(migration).toContain(
      "public.current_user_has_permission(organization_id, 'school.assessments.manage')",
    );
    expect(migration).toContain("alter table public.school_assessment_results enable row level security");
    expect(migration).not.toContain("('teacher', 'school.assessments.read')");
  });

  it("locks marks during moderation and requires a complete active roster before review", () => {
    expect(migration).toMatch(
      /where a\.organization_id = new\.organization_id\s+and a\.id = new\.assessment_id\s+for update/,
    );
    expect(migration).toContain("v_assessment_status <> 'marking'");
    expect(migration).toContain("Record an outcome for every active student before moderation.");
    expect(migration).toContain("'approve_moderation'");
    expect(migration).toContain("'return_for_correction'");
    expect(migration).toContain("'publish'");
    expect(migration).toContain("public.audit_events");
  });

  it("keeps assessment state transitions behind an organization-scoped permission RPC", () => {
    expect(migration).toContain(
      "create or replace function public.transition_school_assessment(",
    );
    expect(migration).toContain("where a.organization_id = p_organization_id");
    expect(migration).toContain(
      "grant execute on function public.transition_school_assessment(uuid, uuid, text, text)",
    );
    expect(migration).toContain(
      "revoke all on public.school_subjects, public.school_assessments, public.school_assessment_results",
    );
  });
});
