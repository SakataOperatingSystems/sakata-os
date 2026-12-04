import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migrationsDirectory = new URL(
  "../supabase/migrations/",
  import.meta.url,
);
const migration = readFileSync(
  new URL("20261116120000_harden_task_access_and_lifecycle.sql", migrationsDirectory),
  "utf8",
);
const roleMigration = readFileSync(
  new URL(
    "20261116130000_seed_task_role_permissions_and_completion_integrity.sql",
    migrationsDirectory,
  ),
  "utf8",
);
const productAccessMigration = readFileSync(
  new URL(
    "20261116150000_enforce_task_product_access.sql",
    new URL("../supabase/migrations/", import.meta.url),
  ),
  "utf8",
).replace(/\r\n/g, "\n");
const taskReleaseMigration = readFileSync(
  new URL(
    "20261116160000_prepare_task_security_validation.sql",
    new URL("../supabase/migrations/", import.meta.url),
  ),
  "utf8",
).replace(/\r\n/g, "\n");
const employeeScopeMigration = readFileSync(
  new URL(
    "20261116190000_scope_employee_task_access.sql",
    new URL("../supabase/migrations/", import.meta.url),
  ),
  "utf8",
).replace(/\r\n/g, "\n");
const taskReleaseIntegrationTests = readFileSync(
  new URL(
    "../supabase/tests/20261116160000_task_release_validation.test.sql",
    import.meta.url,
  ),
  "utf8",
).replace(/\r\n/g, "\n");
const allMigrations = readdirSync(migrationsDirectory)
  .filter((name) => name.endsWith(".sql"))
  .map((name) =>
    readFileSync(new URL(name, migrationsDirectory), "utf8"),
  )
  .join("\n");
const taskCreation = readFileSync(
  new URL("20260924012000_create_internal_task_creation.sql", migrationsDirectory),
  "utf8",
);
const authenticatedTaskCreation = readFileSync(
  new URL(
    "20260926010000_create_authenticated_task_creation_wrapper.sql",
    migrationsDirectory,
  ),
  "utf8",
);
const workflowTaskCreation = readFileSync(
  new URL(
    "20260926011000_route_workflow_tasks_through_authenticated_boundary.sql",
    migrationsDirectory,
  ),
  "utf8",
);
const bursarTaskCreation = readFileSync(
  new URL("20261006010000_create_bursar_task_automation.sql", migrationsDirectory),
  "utf8",
);
const taskSchema = readFileSync(
  new URL("20260918020000_create_tasks.sql", migrationsDirectory),
  "utf8",
);
const tenantImmutability = readFileSync(
  new URL("20260918023000_harden_task_tenant_immutability.sql", migrationsDirectory),
  "utf8",
);
const taskActions = readFileSync(
  new URL("../app/control/tasks/actions.ts", import.meta.url),
  "utf8",
);
const taskRegister = readFileSync(
  new URL("../app/control/tasks/page.tsx", import.meta.url),
  "utf8",
);
const businessDashboard = readFileSync(
  new URL("../app/business/page.tsx", import.meta.url),
  "utf8",
);

describe("task access and lifecycle migration", () => {
  it("allows reads only to members who hold the task-read permission in that organization", () => {
    expect(migration).toContain(
      'drop policy if exists "organization members can read tasks"',
    );
    expect(migration).toContain(
      "public.is_current_user_org_member(organization_id)",
    );
    expect(migration).toContain("'core.tasks.read'");
    expect(migration).toMatch(
      /and public\.current_user_has_permission\(\s*organization_id,\s*'core\.tasks\.read'/,
    );
    expect(migration).not.toMatch(/disable row level security/i);
  });

  it("replaces earlier permissive task SELECT policies with the single product-scoped policy", () => {
    const policyNames = [
      ...allMigrations.matchAll(
        /create\s+policy\s+(?:"([^"]+)"|([a-z0-9_]+))\s+on\s+public\.tasks\s+for\s+select/gi,
      ),
    ].map(([, quotedName, bareName]) => quotedName ?? bareName);

    expect(policyNames).toEqual([
      "organization members can read tasks",
      "organization members with task read permission can read tasks",
      "task table reads require a product-scoped RPC",
    ]);
    expect(productAccessMigration).toContain(
      'drop policy if exists "organization members with task read permission can read tasks"',
    );
    expect(productAccessMigration).toContain(
      'create policy "task table reads require a product-scoped RPC"',
    );
  });

  it("constrains reads and writes to the task organization and preserves immutable ownership", () => {
    expect(taskSchema).toContain(
      "public.is_current_user_org_member(organization_id)",
    );
    expect(taskSchema).toContain(
      "public.current_user_has_permission(\n        organization_id,\n        'core.tasks.manage'",
    );
    expect(migration).toContain(
      "public.is_current_user_org_member(organization_id)",
    );
    expect(tenantImmutability).toContain(
      "if new.organization_id <> old.organization_id then",
    );
    expect(tenantImmutability).toContain(
      "Task organization cannot be changed.",
    );
    expect(taskActions).toContain('await requirePermission("core.tasks.manage")');
    expect(taskActions).toContain("p_organization_id: organizationId");
    expect(taskActions).toContain("p_task_id: id");
    expect(taskRegister).toContain('await requirePermission("core.tasks.read")');
    expect(taskRegister).toContain("p_organization_id: organizationId");
    expect(taskRegister).toContain("context.organization.id");
    expect(taskRegister).toContain("get_school_tasks_for_current_user");
    expect(businessDashboard).toContain(
      "p_organization_id: organization.id",
    );
    expect(taskRegister).not.toContain('.from("tasks")');
    expect(businessDashboard).not.toContain('.from("tasks")');
    expect(taskActions).not.toContain('.from("tasks")');
  });

  it("validates active assignees against same-organization active memberships and profiles", () => {
    expect(migration).toMatch(
      /if tg_op = 'INSERT' then\s+v_assignee_changed := true;\s+else\s+v_assignee_changed :=/i,
    );
    expect(migration).toContain(
      "new.assigned_to_user_id is distinct from old.assigned_to_user_id",
    );
    expect(migration).toContain(
      "where om.organization_id = new.organization_id",
    );
    expect(migration).toContain(
      "and om.user_profile_id = new.assigned_to_user_id",
    );
    expect(migration).toContain("and om.status = 'active'");
    expect(migration).toContain("and up.status = 'active'");
    expect(migration).toContain(
      "before insert or update on public.tasks",
    );
  });

  it("enforces initial task status and allowed transitions in the database", () => {
    expect(migration).toContain("new.status <> 'open'");
    expect(migration).toContain("old.status = 'open'");
    expect(migration).toContain("new.status in ('in_progress', 'cancelled')");
    expect(migration).toContain("old.status = 'in_progress'");
    expect(migration).toContain(
      "new.status in ('open', 'completed', 'cancelled')",
    );
    expect(migration).toContain("using errcode = '23514'");
    expect(migration).toContain(
      "before insert or update on public.tasks",
    );
  });

  it("keeps RLS checks on membership and profile reads available to authenticated callers", () => {
    const grants = readFileSync(
      new URL("20260909200000_grant_core_select.sql", migrationsDirectory),
      "utf8",
    );
    const rls = readFileSync(
      new URL("20260909194500_enable_core_rls.sql", migrationsDirectory),
      "utf8",
    );

    expect(grants).toContain("grant select on public.user_profiles");
    expect(grants).toContain(
      "grant select on public.organization_memberships",
    );
    expect(rls).toContain("create policy organization_memberships_select_member");
    expect(rls).toContain("public.is_current_user_org_member(organization_id)");
    expect(rls).toContain("create policy user_profiles_select_accessible");
    expect(rls).toContain("public.can_current_user_access_profile(id)");
  });
});

describe("assigned employee task scope migration", () => {
  it("limits task lists and dashboard summaries unless task-management permission is granted", () => {
    expect(employeeScopeMigration).toContain(
      "v_can_manage boolean;",
    );
    expect(employeeScopeMigration).toContain(
      "or t.assigned_to_user_id = (",
    );
    expect(employeeScopeMigration).toContain(
      "where up.auth_user_id = auth.uid()",
    );
    expect(employeeScopeMigration).toContain(
      "and t.origin_product_code = 'business_os'",
    );
  });

  it("provides fixed-origin status-only RPCs for assigned employees", () => {
    expect(employeeScopeMigration).toContain(
      "update_assigned_product_task_status_for_current_user",
    );
    expect(employeeScopeMigration).toContain("set status = p_status");
    expect(employeeScopeMigration).toContain(
      "and t.assigned_to_user_id = (",
    );
    expect(employeeScopeMigration).toContain(
      "update_assigned_business_task_status_for_current_user",
    );
    expect(employeeScopeMigration).toContain(
      "update_assigned_school_task_status_for_current_user",
    );
    expect(employeeScopeMigration).toContain(
      "Task not found or not assigned to the current user",
    );
  });

  it("enforces assigned-only status changes in the server action and register UI", () => {
    expect(taskActions).toContain(
      'await requirePermission("core.tasks.read")',
    );
    expect(taskActions).toContain(
      "task.assigned_to_user_id !== context.profile.id",
    );
    expect(taskActions).toContain(
      "update_assigned_business_task_status_for_current_user",
    );
    expect(taskRegister).toContain(
      "task.assigned_to_user_id === context.profile.id",
    );
    expect(taskRegister).toContain("statusOnly");
  });
});

describe("task role permission assignment", () => {
  it("assigns read and manage only to intended active organization system roles", () => {
    expect(roleMigration).toContain("'organization_admin'");
    expect(roleMigration).toContain("'school_administrator'");
    expect(roleMigration).toContain("'bursar'");
    expect(roleMigration).toContain("r.scope = 'organization'");
    expect(roleMigration).toContain("r.status = 'active'");
    expect(roleMigration).toContain("r.is_system_role");
    expect(roleMigration).toContain("'core.tasks.read'");
    expect(roleMigration).toContain("'core.tasks.manage'");
    expect(roleMigration).not.toContain("'teacher'");
    expect(roleMigration).not.toContain("'class_teacher'");
    expect(roleMigration).toContain("on conflict (role_id, permission_id) do nothing");
  });

  it("seeds permissions when intended system roles are created after migration", () => {
    expect(roleMigration).toMatch(
      /after insert or update of code, scope, organization_id, status, is_system_role\s+on public\.roles/i,
    );
    expect(roleMigration).toContain(
      "new.scope <> 'organization'",
    );
    expect(roleMigration).toContain("not new.is_system_role");
    expect(roleMigration).toContain("new.code not in");
    expect(roleMigration).toMatch(
      /revoke all on function public\.seed_operational_task_role_permissions\(\)\s+from public, anon, authenticated/i,
    );
  });
});

describe("task release-preparation migration", () => {
  it("adds only the intended organization-settings read grant and retains existing RLS", () => {
    expect(taskReleaseMigration).toContain(
      "grant select on public.organization_settings to authenticated",
    );
    expect(taskReleaseMigration).not.toMatch(
      /grant\s+(?:all|insert|update|delete)\s+on\s+public\.organization_settings/i,
    );
    expect(taskReleaseMigration).not.toMatch(
      /drop policy|disable row level security/i,
    );
  });

  it("removes direct client execution of the internal product-access helper", () => {
    expect(taskReleaseMigration).toMatch(
      /revoke all on function public\.current_user_can_access_task_product\(\s*uuid, text, text\s*\)\s+from public, anon, authenticated/i,
    );
    expect(taskReleaseMigration).not.toMatch(
      /grant execute on function public\.current_user_can_access_task_product/i,
    );
  });

  it("provides an isolated pgTAP suite for the critical task boundaries", () => {
    expect(taskReleaseIntegrationTests).toContain("create extension if not exists pgtap");
    expect(taskReleaseIntegrationTests).toContain(
      "admission workflow transition creates its configured School task",
    );
    expect(taskReleaseIntegrationTests).toContain(
      "trusted bursar automation executor creates its task",
    );
    expect(taskReleaseIntegrationTests).toContain(
      "cross-organization Business task read is rejected",
    );
    expect(taskReleaseIntegrationTests).toContain(
      "direct authenticated task inserts cannot spoof product origin",
    );
  });
});

describe("task write paths and trigger compatibility", () => {
  it("creates workflow and automation tasks through the trusted open-state boundary", () => {
    expect(taskCreation).toContain("'open'");
    expect(taskCreation).toContain("public.tasks");
    expect(authenticatedTaskCreation).toContain(
      "'core.tasks.manage'",
    );
    expect(workflowTaskCreation).toContain(
      "public.create_task_for_current_user(",
    );
    expect(bursarTaskCreation).toContain(
      "public.create_task_internal(",
    );
    expect(migration).toContain("new.status <> 'open'");
  });

  it("preserves completion timestamps, updated-at behavior, audit records, and tenant immutability", () => {
    expect(roleMigration).toContain(
      "new.completed_at = old.completed_at;",
    );
    expect(roleMigration).toContain("new.completed_at = now();");
    expect(roleMigration).toContain("new.completed_at = null;");
    expect(taskSchema).toContain("create trigger set_tasks_updated_at");
    expect(taskSchema).toContain(
      "create trigger set_task_completion_timestamp",
    );
    expect(taskSchema).toContain("create or replace function public.audit_task_change()");
    expect(taskSchema).toContain("security definer");
    expect(taskSchema).toContain("'completed_at', new.completed_at");
    expect(taskSchema).toContain("create trigger audit_task_change");
    expect(tenantImmutability).toContain(
      "create trigger prevent_task_organization_change",
    );
    expect(migration).toContain(
      "create trigger enforce_task_state_transition",
    );
    expect(productAccessMigration).toContain(
      "update public.tasks t\n    set",
    );
    expect(productAccessMigration).toContain(
      "update_school_task_for_current_user",
    );
    expect(productAccessMigration).toContain(
      "update_business_task_for_current_user",
    );
    expect(productAccessMigration).toContain(
      "revoke select, insert, update on public.tasks from authenticated",
    );
  });
});
