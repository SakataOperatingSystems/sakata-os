import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  new URL(
    "../supabase/migrations/20261116140000_add_task_product_origin.sql",
    import.meta.url,
  ),
  "utf8",
);
const accessMigration = readFileSync(
  new URL(
    "../supabase/migrations/20261116150000_enforce_task_product_access.sql",
    import.meta.url,
  ),
  "utf8",
).replace(/\r\n/g, "\n");
const workflowAutomation = readFileSync(
  new URL(
    "../supabase/migrations/20261006010000_create_bursar_task_automation.sql",
    import.meta.url,
  ),
  "utf8",
);
const admissionTaskClosure = readFileSync(
  new URL(
    "../supabase/migrations/20261004070000_cancel_converted_admission_workflow_tasks.sql",
    import.meta.url,
  ),
  "utf8",
).replace(/\r\n/g, "\n");
const taskRegister = readFileSync(
  new URL("../app/control/tasks/page.tsx", import.meta.url),
  "utf8",
);
const businessDashboard = readFileSync(
  new URL("../app/business/page.tsx", import.meta.url),
  "utf8",
);
const businessTasksPage = readFileSync(
  new URL("../app/business/tasks/page.tsx", import.meta.url),
  "utf8",
);
const schoolTasksPage = readFileSync(
  new URL("../app/school/tasks/page.tsx", import.meta.url),
  "utf8",
);
const taskActions = readFileSync(
  new URL("../app/control/tasks/actions.ts", import.meta.url),
  "utf8",
);
const schoolCommandCenter = readFileSync(
  new URL("../app/school/command-center.tsx", import.meta.url),
  "utf8",
);
const admissionVerification = readFileSync(
  new URL(
    "../app/control/verification/admission-student/page.tsx",
    import.meta.url,
  ),
  "utf8",
);
const catalogue = readFileSync(
  new URL("../app/control/catalog/page.tsx", import.meta.url),
  "utf8",
);

describe("task product-origin boundary", () => {
  it("backfills only legacy tasks linked to real School OS admissions workflows", () => {
    expect(migration).toContain("add column origin_product_code text");
    expect(migration).toContain(
      "references public.product_definitions(code)",
    );
    expect(migration).toContain("where t.origin_product_code is null");
    expect(migration).toContain("from public.workflow_task_links wtl");
    expect(migration).toContain(
      "join public.workflow_instances wi",
    );
    expect(migration).toContain(
      "join public.workflow_definitions wd",
    );
    expect(migration).toContain(
      "join public.student_admission_requests sar",
    );
    expect(migration).toContain(
      "wi.subject_type = 'student_admission_request'",
    );
    expect(migration).toContain("wd.code = 'student_admission'");
    expect(migration).toContain("sar.id = wi.subject_id");
    expect(migration).toContain(
      "sar.organization_id = wi.organization_id",
    );
    expect(migration).toContain(
      "wd.organization_id = wi.organization_id",
    );
    expect(migration).not.toContain(
      "where wtl.organization_id = t.organization_id\n        and wtl.task_id = t.id",
    );
    expect(migration).toContain(
      "School OS is not active for this organization",
    );
    expect(migration).toContain("pm.product_definition_id = pd.id");
    expect(migration).toContain(
      "Task product origin cannot be changed.",
    );
    expect(migration).toContain(
      "'origin_product_code', new.origin_product_code",
    );
    expect(migration).toContain(
      "'origin_product_code', old.origin_product_code",
    );
    expect(migration).toMatch(
      /grant insert\s*\([\s\S]*?assigned_to_user_id, due_at\s*\)[\s\S]*?to authenticated/i,
    );
    expect(migration).not.toMatch(
      /grant insert\s*\([\s\S]*?origin_product_code[\s\S]*?to authenticated/i,
    );
    expect(migration).not.toMatch(
      /grant update\s*\([\s\S]*?origin_product_code[\s\S]*?to authenticated/i,
    );
    expect(migration).not.toMatch(/drop policy.*public\.tasks/i);
  });

  it("enforces product deployment and organization permission checks in the RLS access helper", () => {
    expect(accessMigration).toContain(
      "public.current_user_can_access_task_product(",
    );
    expect(accessMigration).toContain(
      "public.is_current_user_org_member(p_organization_id)",
    );
    expect(accessMigration).toContain(
      "public.current_user_has_permission(",
    );
    expect(accessMigration).toContain(
      "('core.tasks.read', 'core.tasks.manage')",
    );
    expect(accessMigration).toContain("p_origin_product_code = 'school_os'");
    expect(accessMigration).toContain("pd.code = 'school_os'");
    expect(accessMigration).toContain("pd.code = 'business_os'");
    expect(accessMigration).toContain("pm.product_definition_id = pd.id");
    expect(accessMigration).toContain(
      "md.code = 'business_os_tasks_projects'",
    );
    expect(accessMigration).toContain("op.status = 'active'");
    expect(accessMigration).toContain("opm.status = 'active'");
  });

  it("denies authenticated reads and updates for other-product and unclassified tasks", () => {
    expect(accessMigration).toContain(
      'create policy "task table reads require a product-scoped RPC"',
    );
    expect(accessMigration).toContain(
      'create policy "task table updates require a product-scoped RPC"',
    );
    expect(accessMigration).toContain("for select\nto authenticated\nusing (false)");
    expect(accessMigration).toContain(
      "for update\nto authenticated\nusing (false)\nwith check (false)",
    );
    expect(accessMigration).toContain(
      "create policy \"task creation requires a governed product RPC\"",
    );
    expect(accessMigration).toContain("with check (false)");
    expect(accessMigration).not.toMatch(/force row level security/i);
    expect(accessMigration).toMatch(
      /revoke select, insert, update on public\.tasks from authenticated/i,
    );
    expect(accessMigration).toContain(
      "revoke update (\n    title, description, status, priority, assigned_to_user_id, due_at\n) on public.tasks from authenticated",
    );
  });

  it("keeps School admission task closure trigger-only, not a callable task-update RPC", () => {
    expect(admissionTaskClosure).toContain(
      "grant execute on function\n    public.cancel_converted_student_admission_workflow_tasks(uuid, uuid)\nto authenticated",
    );
    expect(accessMigration).toContain(
      "revoke all on function public.cancel_converted_student_admission_workflow_tasks(\n    uuid, uuid\n) from public, anon, authenticated",
    );
    expect(accessMigration).toContain(
      "revoke all on function public.trigger_cancel_converted_student_admission_workflow_tasks()\nfrom public, anon, authenticated",
    );
  });

  it("assigns School OS origin to trusted School OS workflow and bursar task creators", () => {
    const normalizedMigration = migration.replace(/\r\n/g, "\n");
    expect(normalizedMigration).toContain(
      "p_due_at,\n        'school_os'\n    );",
    );
    expect(workflowAutomation).toContain(
      "public.create_task_internal(",
    );
    expect(normalizedMigration).toContain(
      "p_due_at,\n        'business_os'\n    );",
    );
  });

  it("requires membership, task permission, and active Business OS task deployment for Business OS creation", () => {
    expect(migration).toContain(
      "public.is_current_user_org_member(p_organization_id)",
    );
    expect(migration).toContain("'core.tasks.manage'");
    expect(migration).toContain("pd.code = 'business_os'");
    expect(migration).toContain("md.code = 'business_os_tasks_projects'");
    expect(migration).toContain("op.status = 'active'");
    expect(migration).toContain("opm.status = 'active'");
    expect(migration).toContain("md.status = 'active'");
  });

  it("routes product surfaces through fixed-origin, tenant-checked task RPCs", () => {
    expect(businessTasksPage).toContain('productOriginCode="business_os"');
    expect(schoolTasksPage).toContain('productOriginCode="school_os"');
    expect(taskRegister).toContain("get_business_tasks_for_current_user");
    expect(taskRegister).toContain("get_school_tasks_for_current_user");
    expect(taskRegister).toContain("get_current_user_task_products");
    expect(taskRegister).toContain("summarizeTasks");
    expect(taskRegister).toContain("countRows");
    expect(taskRegister).not.toContain('.from("tasks")');
    expect(businessDashboard).toContain(
      "get_business_tasks_for_current_user",
    );
    expect(businessDashboard).toContain("summarizeTasks");
    expect(businessDashboard).toContain("value: taskMetrics.total");
    expect(businessDashboard).toContain("value: taskMetrics.open");
    expect(businessDashboard).toContain("value: taskMetrics.inProgress");
    expect(businessDashboard).toContain("value: taskMetrics.overdue");
    expect(businessDashboard).toContain("value: taskMetrics.urgent");
    expect(businessDashboard).toContain("value: taskMetrics.completed");
    expect(businessDashboard).toContain("value: taskMetrics.cancelled");
    expect(businessDashboard).toContain("getTaskExceptions(");
    expect(businessDashboard).toContain("audit_events");
    expect(businessDashboard).toContain("Task audit history");
    expect(businessDashboard).toContain('"/business/tasks#new-task"');
    expect(businessDashboard).toContain(
      'hasPermission("core.tasks.manage")',
    );
    expect(businessDashboard).not.toContain(
      "get_business_task_summary_for_current_user",
    );
    expect(businessDashboard).not.toContain('.from("tasks")');
    expect(taskRegister).toContain('id="new-task"');
    expect(taskRegister).toContain("id={`task-${task.id}`}");
    expect(taskActions).not.toContain('.from("tasks")');
    expect(schoolCommandCenter).not.toContain('.from("tasks")');
    expect(admissionVerification).not.toContain('.from("tasks")');
    expect(taskActions).toContain(
      'updateTaskForProduct(formData, "business_os")',
    );
    expect(taskActions).toContain(
      "update_business_task_for_current_user",
    );
    expect(taskActions).toContain(
      "update_school_task_for_current_user",
    );
  });

  it("fixes product origin in each database read and update RPC and omits null origins", () => {
    expect(accessMigration).toContain(
      "p_organization_id,\n        'business_os',\n        p_search",
    );
    expect(accessMigration).toContain(
      "p_organization_id,\n        'school_os',\n        p_search",
    );
    expect(accessMigration).toContain(
      "and t.origin_product_code = p_origin_product_code",
    );
    expect(accessMigration).toContain(
      "p_organization_id, p_task_id, 'business_os'",
    );
    expect(accessMigration).toContain(
      "p_organization_id, p_task_id, 'school_os'",
    );
    expect(accessMigration).toContain(
      "and t.origin_product_code = 'business_os'",
    );
    expect(accessMigration).toContain(
      "p_origin_product_code,\n        'core.tasks.read'",
    );
    expect(accessMigration).toContain(
      "p_origin_product_code,\n        'core.tasks.manage'",
    );
  });

  it("shows product capabilities as planned or implemented, never as blanket checkmarks", () => {
    expect(catalogue).toContain("Defined capability scope");
    expect(catalogue).toContain("MVP implemented · runtime check pending");
    expect(catalogue).toContain('"Planned"');
    expect(catalogue).not.toContain('">✓</span>');
  });
});
