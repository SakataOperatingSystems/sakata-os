import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  new URL(
    "../supabase/migrations/20261117100000_add_business_accounts.sql",
    import.meta.url,
  ),
  "utf8",
).replace(/\r\n/g, "\n");

describe("business accounts database boundary", () => {
  it("creates an organization-owned customer and supplier register", () => {
    expect(migration).toContain("create table public.business_accounts");
    expect(migration).toContain("organization_id uuid not null");
    expect(migration).toContain("account_type in ('customer', 'supplier')");
    expect(migration).toContain("status in ('active', 'inactive')");
    expect(migration).toContain("contact_name text");
    expect(migration).toContain("contact_email text");
    expect(migration).toContain("notes text");
    expect(migration).toContain("created_by_user_id uuid");
    expect(migration).toContain("updated_by_user_id uuid");
    expect(migration).toContain(
      "business_accounts (organization_id, account_type, lower(name))",
    );
  });

  it("denies direct account-table access and routes reads through definer functions", () => {
    expect(migration).toContain(
      "alter table public.business_accounts enable row level security",
    );
    expect(migration).toContain(
      "revoke all on table public.business_accounts from public, anon, authenticated",
    );
    expect(migration).toContain("security definer");
    expect(migration).toContain("set search_path = public, pg_temp");
    expect(migration).toContain(
      "case when v_can_manage then a.contact_name end",
    );
    expect(migration).toContain(
      "case when v_can_manage then a.contact_email end",
    );
    expect(migration).toContain("case when v_can_manage then a.notes end");
    expect(migration).toContain(
      "t.business_account_id = a.id",
    );
    expect(migration).toContain(
      "up.auth_user_id = auth.uid()",
    );
    expect(migration).toContain(
      "Business account read access is required",
    );
  });

  it("defines dedicated account permissions instead of inheriting task permissions at runtime", () => {
    expect(migration).toContain("'business.accounts.read'");
    expect(migration).toContain("'business.accounts.manage'");
    expect(migration).toContain(
      "seed_business_account_permissions_from_task_permissions",
    );
    expect(migration).toContain(
      "Permission decision:",
    );
    expect(migration).toContain(
      "Task permissions are not used as the account",
    );
    expect(migration).toContain(
      "future task permission assignments",
    );
  });

  it("enforces task/account referential integrity inside the database", () => {
    expect(migration).toContain(
      "add column business_account_id uuid",
    );
    expect(migration).toContain(
      "references public.business_accounts(id) on delete set null",
    );
    expect(migration).toContain(
      "create trigger enforce_task_business_account_tenant",
    );
    expect(migration).toContain(
      "Only Business OS tasks can link business accounts",
    );
    expect(migration).toContain(
      "The linked business account must belong to the task organization",
    );
    expect(migration).toContain(
      "prevent_business_account_organization_change",
    );
  });

  it("defines the governed account RPCs and task link function", () => {
    expect(migration).toContain(
      "get_business_accounts_for_current_user",
    );
    expect(migration).toContain(
      "get_business_account_for_current_user",
    );
    expect(migration).toContain(
      "create_business_account_for_current_user",
    );
    expect(migration).toContain(
      "update_business_account_for_current_user",
    );
    expect(migration).toContain(
      "set_business_task_account_for_current_user",
    );
    expect(migration).toMatch(
      /grant execute on function public\.create_business_account_for_current_user[\s\S]*?to authenticated/,
    );
    expect(migration).toMatch(
      /grant execute on function public\.update_business_account_for_current_user[\s\S]*?to authenticated/,
    );
    expect(migration).toMatch(
      /grant execute on function public\.set_business_task_account_for_current_user[\s\S]*?to authenticated/,
    );
  });

  it("records attributable account and link audit events without contact payloads", () => {
    expect(migration).toContain("'business_account.created'");
    expect(migration).toContain("'business_account.updated'");
    expect(migration).toContain("'task.account_linked'");
    expect(migration).toContain("'task.account_unlinked'");
    expect(migration).toContain("'changed_fields', to_jsonb(v_changed_fields)");
    expect(migration).toContain("v_actor_user_id");
    expect(migration).toContain(
      "'business_account_id', new.business_account_id",
    );
    expect(migration).not.toContain("'contact_email', new.contact_email");
  });
});
