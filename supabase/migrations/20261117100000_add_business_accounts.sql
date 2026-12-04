-- Connected Business Accounts MVP.
--
-- Permission decision:
--   Business accounts use dedicated permissions:
--     business.accounts.read   - read accounts permitted by the visibility rules
--     business.accounts.manage - create and update accounts, link them to tasks
--   Existing roles inherit the equivalent permission from their task role
--   assignments once (backfill below), and future task permission assignments
--   derive the matching account permission. This keeps today's manager/employee
--   behaviour while allowing a dedicated account permission to be granted or
--   revoked independently later. Task permissions are not used as the account
--   authorization model.
--
-- Visibility decision:
--   Managers (business.accounts.manage) see every account in the organization.
--   Other readers (business.accounts.read) see only accounts linked to
--   Business OS tasks assigned to them. Contact fields and notes are masked
--   for readers who cannot manage accounts.
--
-- The table is not exposed through the Data API: RLS is enabled without
-- policies and authenticated access is revoked. All access goes through the
-- SECURITY DEFINER functions below.

begin;

insert into public.permissions (
    code,
    name,
    description,
    module
)
values
    (
        'business.accounts.read',
        'View Business Accounts',
        'Read customer and supplier accounts visible through linked operational work.',
        'business'
    ),
    (
        'business.accounts.manage',
        'Manage Business Accounts',
        'Create and maintain customer and supplier accounts and link them to operational work.',
        'business'
    )
on conflict (code) do update
set
    name = excluded.name,
    description = excluded.description,
    module = excluded.module;

create or replace function public.seed_business_account_permissions_from_task_permissions()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
    v_task_read_id uuid;
    v_task_manage_id uuid;
    v_account_read_id uuid;
    v_account_manage_id uuid;
begin
    select p.id into v_task_read_id
    from public.permissions p
    where p.code = 'core.tasks.read';

    select p.id into v_task_manage_id
    from public.permissions p
    where p.code = 'core.tasks.manage';

    if new.permission_id = v_task_manage_id then
        select p.id into v_account_read_id
        from public.permissions p
        where p.code = 'business.accounts.read';

        select p.id into v_account_manage_id
        from public.permissions p
        where p.code = 'business.accounts.manage';

        insert into public.role_permissions (role_id, permission_id)
        values
            (new.role_id, v_account_read_id),
            (new.role_id, v_account_manage_id)
        on conflict (role_id, permission_id) do nothing;
    elsif new.permission_id = v_task_read_id then
        select p.id into v_account_read_id
        from public.permissions p
        where p.code = 'business.accounts.read';

        insert into public.role_permissions (role_id, permission_id)
        values (new.role_id, v_account_read_id)
        on conflict (role_id, permission_id) do nothing;
    end if;

    return new;
end;
$function$;

revoke all on function public.seed_business_account_permissions_from_task_permissions()
from public, anon, authenticated;

create trigger seed_business_account_permissions_from_task_permissions
after insert on public.role_permissions
for each row
execute function public.seed_business_account_permissions_from_task_permissions();

-- Give existing task readers/managers the matching account permission.
insert into public.role_permissions (role_id, permission_id)
select distinct
    rp.role_id,
    account_permission.id
from public.role_permissions rp
join public.roles r
  on r.id = rp.role_id
join public.permissions task_permission
  on task_permission.id = rp.permission_id
join public.permissions account_permission
  on account_permission.code = case
      when task_permission.code = 'core.tasks.manage'
          then 'business.accounts.manage'
      else 'business.accounts.read'
  end
where task_permission.code in ('core.tasks.read', 'core.tasks.manage')
  and r.scope = 'organization'
  and r.organization_id is not null
  and r.status = 'active'
on conflict (role_id, permission_id) do nothing;

-- Managers must also be able to read the register.
insert into public.role_permissions (role_id, permission_id)
select distinct
    rp.role_id,
    account_read.id
from public.role_permissions rp
join public.roles r
  on r.id = rp.role_id
join public.permissions task_permission
  on task_permission.id = rp.permission_id
join public.permissions account_read
  on account_read.code = 'business.accounts.read'
where task_permission.code = 'core.tasks.manage'
  and r.scope = 'organization'
  and r.organization_id is not null
  and r.status = 'active'
on conflict (role_id, permission_id) do nothing;

create table public.business_accounts (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null
        references public.organizations(id) on delete cascade,
    account_type text not null
        constraint business_accounts_type_check
        check (account_type in ('customer', 'supplier')),
    name text not null
        constraint business_accounts_name_check
        check (
            char_length(name) between 1 and 160
            and name = btrim(name)
        ),
    contact_name text
        constraint business_accounts_contact_name_check
        check (
            contact_name is null
            or (
                char_length(contact_name) between 1 and 120
                and contact_name = btrim(contact_name)
            )
        ),
    contact_email text
        constraint business_accounts_contact_email_check
        check (
            contact_email is null
            or (
                char_length(contact_email) <= 254
                and contact_email ~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$'
            )
        ),
    notes text
        constraint business_accounts_notes_check
        check (
            notes is null
            or (
                char_length(notes) <= 2000
                and notes = btrim(notes)
            )
        ),
    status text not null default 'active'
        constraint business_accounts_status_check
        check (status in ('active', 'inactive')),
    created_by_user_id uuid
        references public.user_profiles(id) on delete set null,
    updated_by_user_id uuid
        references public.user_profiles(id) on delete set null,
    created_at timestamp with time zone not null default now(),
    updated_at timestamp with time zone not null default now()
);

create unique index business_accounts_org_type_name_key
on public.business_accounts (organization_id, account_type, lower(name));

create index business_accounts_org_type_status_idx
on public.business_accounts (organization_id, account_type, status);

create index business_accounts_org_name_idx
on public.business_accounts (organization_id, name);

alter table public.business_accounts enable row level security;

revoke all on table public.business_accounts from public, anon, authenticated;

create or replace function public.prevent_business_account_organization_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
begin
    if new.organization_id is distinct from old.organization_id then
        raise exception 'Business account organization cannot be changed'
            using errcode = '23514';
    end if;

    return new;
end;
$function$;

revoke all on function public.prevent_business_account_organization_change()
from public, anon, authenticated;

create trigger prevent_business_account_organization_change
before update on public.business_accounts
for each row
execute function public.prevent_business_account_organization_change();

alter table public.tasks
add column business_account_id uuid
    references public.business_accounts(id) on delete set null;

create index tasks_business_account_idx
on public.tasks (business_account_id);

create or replace function public.enforce_task_business_account_tenant()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
begin
    if new.business_account_id is null then
        return new;
    end if;

    if new.origin_product_code is distinct from 'business_os' then
        raise exception 'Only Business OS tasks can link business accounts'
            using errcode = '23514';
    end if;

    if not exists (
        select 1
        from public.business_accounts a
        where a.id = new.business_account_id
          and a.organization_id = new.organization_id
    ) then
        raise exception 'The linked business account must belong to the task organization'
            using errcode = '23514';
    end if;

    return new;
end;
$function$;

revoke all on function public.enforce_task_business_account_tenant()
from public, anon, authenticated;

create trigger enforce_task_business_account_tenant
before insert or update of organization_id, business_account_id, origin_product_code
on public.tasks
for each row
execute function public.enforce_task_business_account_tenant();

create or replace function public.audit_business_account_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
    v_actor_user_id uuid;
    v_changed_fields text[] := array[]::text[];
begin
    select up.id
    into v_actor_user_id
    from public.user_profiles up
    where up.auth_user_id = auth.uid()
      and up.status = 'active';

    if tg_op = 'UPDATE' then
        if old.name is distinct from new.name then
            v_changed_fields := array_append(v_changed_fields, 'name');
        end if;

        if old.contact_name is distinct from new.contact_name then
            v_changed_fields := array_append(v_changed_fields, 'contact_name');
        end if;

        if old.contact_email is distinct from new.contact_email then
            v_changed_fields := array_append(v_changed_fields, 'contact_email');
        end if;

        if old.notes is distinct from new.notes then
            v_changed_fields := array_append(v_changed_fields, 'notes');
        end if;

        if old.status is distinct from new.status then
            v_changed_fields := array_append(v_changed_fields, 'status');
        end if;
    end if;

    insert into public.audit_events (
        organization_id,
        actor_user_id,
        action,
        entity_type,
        entity_id,
        previous_data,
        new_data,
        metadata
    )
    values (
        new.organization_id,
        v_actor_user_id,
        case
            when tg_op = 'INSERT' then 'business_account.created'
            else 'business_account.updated'
        end,
        'business_account',
        new.id,
        case
            when tg_op = 'INSERT' then null
            else jsonb_build_object(
                'name', old.name,
                'account_type', old.account_type,
                'status', old.status
            )
        end,
        jsonb_build_object(
            'name', new.name,
            'account_type', new.account_type,
            'status', new.status
        ),
        case
            when tg_op = 'INSERT' then
                jsonb_build_object('operation', 'INSERT')
            else
                jsonb_build_object(
                    'operation', 'UPDATE',
                    'changed_fields', to_jsonb(v_changed_fields)
                )
        end
    );

    return new;
end;
$function$;

revoke all on function public.audit_business_account_change()
from public, anon, authenticated;

create trigger audit_business_account_change
after insert or update on public.business_accounts
for each row
execute function public.audit_business_account_change();

-- Keep the account reference in task audit snapshots so an account history can
-- be reconstructed without exposing contact details.
create or replace function public.audit_task_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
    v_actor_user_id uuid;
begin
    select up.id
    into v_actor_user_id
    from public.user_profiles up
    where up.auth_user_id = auth.uid()
      and up.status = 'active';

    insert into public.audit_events (
        organization_id,
        actor_user_id,
        action,
        entity_type,
        entity_id,
        previous_data,
        new_data,
        metadata
    )
    values (
        new.organization_id,
        v_actor_user_id,
        case when tg_op = 'INSERT' then 'task.created' else 'task.updated' end,
        'task',
        new.id,
        case
            when tg_op = 'INSERT' then null
            else jsonb_build_object(
                'title', old.title,
                'description', old.description,
                'status', old.status,
                'priority', old.priority,
                'assigned_to_user_id', old.assigned_to_user_id,
                'due_at', old.due_at,
                'completed_at', old.completed_at,
                'origin_product_code', old.origin_product_code,
                'business_account_id', old.business_account_id,
                'created_at', old.created_at,
                'updated_at', old.updated_at
            )
        end,
        jsonb_build_object(
            'title', new.title,
            'description', new.description,
            'status', new.status,
            'priority', new.priority,
            'assigned_to_user_id', new.assigned_to_user_id,
            'due_at', new.due_at,
            'completed_at', new.completed_at,
            'origin_product_code', new.origin_product_code,
            'business_account_id', new.business_account_id,
            'created_at', new.created_at,
            'updated_at', new.updated_at
        ),
        jsonb_build_object(
            'operation', tg_op,
            'business_account_id', new.business_account_id
        )
    );

    return new;
end;
$function$;

revoke execute on function public.audit_task_change()
from public, anon, authenticated;

create or replace function public.audit_task_business_account_link()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
    v_actor_user_id uuid;
    v_account_id uuid;
begin
    v_account_id := coalesce(new.business_account_id, old.business_account_id);

    select up.id
    into v_actor_user_id
    from public.user_profiles up
    where up.auth_user_id = auth.uid()
      and up.status = 'active';

    insert into public.audit_events (
        organization_id,
        actor_user_id,
        action,
        entity_type,
        entity_id,
        previous_data,
        new_data,
        metadata
    )
    values (
        new.organization_id,
        v_actor_user_id,
        case
            when new.business_account_id is null
                then 'task.account_unlinked'
            else 'task.account_linked'
        end,
        'task',
        new.id,
        jsonb_build_object(
            'business_account_id', old.business_account_id
        ),
        jsonb_build_object(
            'business_account_id', new.business_account_id
        ),
        jsonb_build_object(
            'operation', 'UPDATE',
            'business_account_id', v_account_id,
            'task_title', new.title
        )
    );

    return new;
end;
$function$;

revoke all on function public.audit_task_business_account_link()
from public, anon, authenticated;

create trigger audit_task_business_account_link
after update of business_account_id on public.tasks
for each row
when (old.business_account_id is distinct from new.business_account_id)
execute function public.audit_task_business_account_link();

create or replace function public.current_user_can_access_business_accounts(
    p_organization_id uuid,
    p_permission_code text
)
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $function$
begin
    if auth.uid() is null
       or p_organization_id is null
       or p_permission_code is null
       or p_permission_code not in (
           'business.accounts.read',
           'business.accounts.manage'
       )
    then
        return false;
    end if;

    if not coalesce(
        public.is_current_user_org_member(p_organization_id),
        false
    ) or not coalesce(
        public.current_user_has_permission(
            p_organization_id,
            p_permission_code
        ),
        false
    ) then
        return false;
    end if;

    return exists (
        select 1
        from public.organization_products op
        join public.product_definitions pd
          on pd.id = op.product_definition_id
        join public.organization_product_modules opm
          on opm.organization_product_id = op.id
        join public.product_modules pm
          on pm.id = opm.product_module_id
        join public.module_definitions md
          on md.id = pm.module_definition_id
        where op.organization_id = p_organization_id
          and op.status = 'active'
          and pd.code = 'business_os'
          and pd.status = 'active'
          and pm.product_definition_id = pd.id
          and opm.status = 'active'
          and pm.status = 'active'
          and md.code = 'business_os_tasks_projects'
          and md.status = 'active'
    );
end;
$function$;

revoke all on function public.current_user_can_access_business_accounts(uuid, text)
from public, anon, authenticated;

create or replace function public.get_business_accounts_for_current_user(
    p_organization_id uuid,
    p_account_type text default null,
    p_status text default null,
    p_search text default null
)
returns setof public.business_accounts
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $function$
declare
    v_can_manage boolean;
begin
    if not public.current_user_can_access_business_accounts(
        p_organization_id,
        'business.accounts.read'
    ) then
        raise exception 'Business account read access is required'
            using errcode = '42501';
    end if;

    v_can_manage := public.current_user_can_access_business_accounts(
        p_organization_id,
        'business.accounts.manage'
    );

    if p_account_type is not null
       and p_account_type not in ('customer', 'supplier') then
        raise exception 'Invalid business account type filter'
            using errcode = '22023';
    end if;

    if p_status is not null
       and p_status not in ('active', 'inactive') then
        raise exception 'Invalid business account status filter'
            using errcode = '22023';
    end if;

    if p_search is not null and length(p_search) > 100 then
        raise exception 'Business account search must not exceed 100 characters'
            using errcode = '22023';
    end if;

    return query
    select
        a.id,
        a.organization_id,
        a.account_type,
        a.name,
        case when v_can_manage then a.contact_name end,
        case when v_can_manage then a.contact_email end,
        case when v_can_manage then a.notes end,
        a.status,
        case when v_can_manage then a.created_by_user_id end,
        case when v_can_manage then a.updated_by_user_id end,
        a.created_at,
        a.updated_at
    from public.business_accounts a
    where a.organization_id = p_organization_id
      and (
          v_can_manage
          or exists (
              select 1
              from public.tasks t
              join public.user_profiles up
                on up.id = t.assigned_to_user_id
              where t.business_account_id = a.id
                and t.organization_id = a.organization_id
                and t.origin_product_code = 'business_os'
                and up.auth_user_id = auth.uid()
                and up.status = 'active'
          )
      )
      and (p_account_type is null or a.account_type = p_account_type)
      and (p_status is null or a.status = p_status)
      and (
          p_search is null
          or position(lower(p_search) in lower(a.name)) > 0
      )
    order by lower(a.name), a.created_at;
end;
$function$;

revoke all on function public.get_business_accounts_for_current_user(uuid, text, text, text)
from public, anon, authenticated;
grant execute on function public.get_business_accounts_for_current_user(uuid, text, text, text)
to authenticated;

create or replace function public.get_business_account_for_current_user(
    p_organization_id uuid,
    p_account_id uuid
)
returns setof public.business_accounts
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $function$
declare
    v_can_manage boolean;
begin
    if not public.current_user_can_access_business_accounts(
        p_organization_id,
        'business.accounts.read'
    ) then
        raise exception 'Business account read access is required'
            using errcode = '42501';
    end if;

    if p_account_id is null then
        raise exception 'Business account ID is required'
            using errcode = '22023';
    end if;

    v_can_manage := public.current_user_can_access_business_accounts(
        p_organization_id,
        'business.accounts.manage'
    );

    return query
    select
        a.id,
        a.organization_id,
        a.account_type,
        a.name,
        case when v_can_manage then a.contact_name end,
        case when v_can_manage then a.contact_email end,
        case when v_can_manage then a.notes end,
        a.status,
        case when v_can_manage then a.created_by_user_id end,
        case when v_can_manage then a.updated_by_user_id end,
        a.created_at,
        a.updated_at
    from public.business_accounts a
    where a.organization_id = p_organization_id
      and a.id = p_account_id
      and (
          v_can_manage
          or exists (
              select 1
              from public.tasks t
              join public.user_profiles up
                on up.id = t.assigned_to_user_id
              where t.business_account_id = a.id
                and t.organization_id = a.organization_id
                and t.origin_product_code = 'business_os'
                and up.auth_user_id = auth.uid()
                and up.status = 'active'
          )
      );
end;
$function$;

revoke all on function public.get_business_account_for_current_user(uuid, uuid)
from public, anon, authenticated;
grant execute on function public.get_business_account_for_current_user(uuid, uuid)
to authenticated;

create or replace function public.create_business_account_for_current_user(
    p_organization_id uuid,
    p_account_type text,
    p_name text,
    p_contact_name text default null,
    p_contact_email text default null,
    p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
    v_actor_user_id uuid;
    v_name text;
    v_contact_name text;
    v_contact_email text;
    v_notes text;
    v_account_id uuid;
begin
    if not public.current_user_can_access_business_accounts(
        p_organization_id,
        'business.accounts.manage'
    ) then
        raise exception 'Business account management access is required'
            using errcode = '42501';
    end if;

    if p_account_type is null
       or p_account_type not in ('customer', 'supplier') then
        raise exception 'Choose customer or supplier as the account type'
            using errcode = '22023';
    end if;

    v_name := nullif(btrim(p_name), '');
    if v_name is null or char_length(v_name) > 160 then
        raise exception 'Account name is required and must not exceed 160 characters'
            using errcode = '22023';
    end if;

    v_contact_name := nullif(btrim(p_contact_name), '');
    if v_contact_name is not null and char_length(v_contact_name) > 120 then
        raise exception 'Contact name must not exceed 120 characters'
            using errcode = '22023';
    end if;

    v_contact_email := nullif(btrim(p_contact_email), '');
    if v_contact_email is not null
       and (
           char_length(v_contact_email) > 254
           or v_contact_email !~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$'
       )
    then
        raise exception 'Enter a valid contact email address'
            using errcode = '22023';
    end if;

    v_notes := nullif(btrim(p_notes), '');
    if v_notes is not null and char_length(v_notes) > 2000 then
        raise exception 'Notes must not exceed 2000 characters'
            using errcode = '22023';
    end if;

    select up.id
    into v_actor_user_id
    from public.user_profiles up
    where up.auth_user_id = auth.uid()
      and up.status = 'active';

    if v_actor_user_id is null then
        raise exception 'An active user profile is required'
            using errcode = '42501';
    end if;

    insert into public.business_accounts (
        organization_id,
        account_type,
        name,
        contact_name,
        contact_email,
        notes,
        status,
        created_by_user_id,
        updated_by_user_id
    )
    values (
        p_organization_id,
        p_account_type,
        v_name,
        v_contact_name,
        v_contact_email,
        v_notes,
        'active',
        v_actor_user_id,
        v_actor_user_id
    )
    returning id into v_account_id;

    return v_account_id;
exception
    when unique_violation then
        raise exception 'A % with this name already exists in the organization',
            p_account_type
            using errcode = '23505';
end;
$function$;

revoke all on function public.create_business_account_for_current_user(uuid, text, text, text, text, text)
from public, anon, authenticated;
grant execute on function public.create_business_account_for_current_user(uuid, text, text, text, text, text)
to authenticated;

create or replace function public.update_business_account_for_current_user(
    p_organization_id uuid,
    p_account_id uuid,
    p_name text,
    p_contact_name text,
    p_contact_email text,
    p_notes text,
    p_status text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
    v_actor_user_id uuid;
    v_name text;
    v_contact_name text;
    v_contact_email text;
    v_notes text;
    v_updated_account_id uuid;
begin
    if not public.current_user_can_access_business_accounts(
        p_organization_id,
        'business.accounts.manage'
    ) then
        raise exception 'Business account management access is required'
            using errcode = '42501';
    end if;

    if p_account_id is null then
        raise exception 'Business account ID is required'
            using errcode = '22023';
    end if;

    if p_status is null or p_status not in ('active', 'inactive') then
        raise exception 'Choose active or inactive as the account status'
            using errcode = '22023';
    end if;

    v_name := nullif(btrim(p_name), '');
    if v_name is null or char_length(v_name) > 160 then
        raise exception 'Account name is required and must not exceed 160 characters'
            using errcode = '22023';
    end if;

    v_contact_name := nullif(btrim(p_contact_name), '');
    if v_contact_name is not null and char_length(v_contact_name) > 120 then
        raise exception 'Contact name must not exceed 120 characters'
            using errcode = '22023';
    end if;

    v_contact_email := nullif(btrim(p_contact_email), '');
    if v_contact_email is not null
       and (
           char_length(v_contact_email) > 254
           or v_contact_email !~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$'
       )
    then
        raise exception 'Enter a valid contact email address'
            using errcode = '22023';
    end if;

    v_notes := nullif(btrim(p_notes), '');
    if v_notes is not null and char_length(v_notes) > 2000 then
        raise exception 'Notes must not exceed 2000 characters'
            using errcode = '22023';
    end if;

    select up.id
    into v_actor_user_id
    from public.user_profiles up
    where up.auth_user_id = auth.uid()
      and up.status = 'active';

    if v_actor_user_id is null then
        raise exception 'An active user profile is required'
            using errcode = '42501';
    end if;

    update public.business_accounts a
    set
        name = v_name,
        contact_name = v_contact_name,
        contact_email = v_contact_email,
        notes = v_notes,
        status = p_status,
        updated_by_user_id = v_actor_user_id,
        updated_at = now()
    where a.id = p_account_id
      and a.organization_id = p_organization_id
    returning a.id into v_updated_account_id;

    if v_updated_account_id is null then
        raise exception 'Business account was not found in this organization'
            using errcode = '42501';
    end if;

    return v_updated_account_id;
exception
    when unique_violation then
        raise exception 'Another account of this type already uses this name'
            using errcode = '23505';
end;
$function$;

revoke all on function public.update_business_account_for_current_user(uuid, uuid, text, text, text, text, text)
from public, anon, authenticated;
grant execute on function public.update_business_account_for_current_user(uuid, uuid, text, text, text, text, text)
to authenticated;

create or replace function public.set_business_task_account_for_current_user(
    p_organization_id uuid,
    p_task_id uuid,
    p_account_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
    v_updated_task_id uuid;
begin
    if not public.current_user_can_access_business_accounts(
        p_organization_id,
        'business.accounts.manage'
    ) then
        raise exception 'Business account management access is required'
            using errcode = '42501';
    end if;

    if not public.current_user_can_access_task_product(
        p_organization_id,
        'business_os',
        'core.tasks.manage'
    ) then
        raise exception 'Business task management access is required to link accounts'
            using errcode = '42501';
    end if;

    if p_task_id is null then
        raise exception 'Task ID is required'
            using errcode = '22023';
    end if;

    if not exists (
        select 1
        from public.tasks t
        where t.id = p_task_id
          and t.organization_id = p_organization_id
          and t.origin_product_code = 'business_os'
    ) then
        raise exception 'Business task was not found in this organization'
            using errcode = '42501';
    end if;

    if p_account_id is not null
       and not exists (
           select 1
           from public.business_accounts a
           where a.id = p_account_id
             and a.organization_id = p_organization_id
       )
    then
        raise exception 'The account must belong to the task organization'
            using errcode = '23514';
    end if;

    update public.tasks t
    set business_account_id = p_account_id
    where t.id = p_task_id
      and t.organization_id = p_organization_id
      and t.origin_product_code = 'business_os'
    returning t.id into v_updated_task_id;

    if v_updated_task_id is null then
        raise exception 'Business task was not found in this organization'
            using errcode = '42501';
    end if;

    return v_updated_task_id;
end;
$function$;

revoke all on function public.set_business_task_account_for_current_user(uuid, uuid, uuid)
from public, anon, authenticated;
grant execute on function public.set_business_task_account_for_current_user(uuid, uuid, uuid)
to authenticated;

comment on table public.business_accounts is
    'Organization-scoped customer and supplier accounts. Direct access is denied; use the governed business-account functions.';

comment on column public.tasks.business_account_id is
    'Optional Business OS customer/supplier link. Tenant integrity is enforced by enforce_task_business_account_tenant.';

comment on function public.get_business_accounts_for_current_user(uuid, text, text, text) is
    'Lists accounts for account managers, or only accounts linked to the current employee''s assigned Business OS tasks. Contact fields are masked without management permission.';

commit;
