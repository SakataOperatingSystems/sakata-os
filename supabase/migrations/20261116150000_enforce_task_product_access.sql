begin;

revoke all on function public.cancel_converted_student_admission_workflow_tasks(
    uuid, uuid
) from public, anon, authenticated;
revoke all on function public.trigger_cancel_converted_student_admission_workflow_tasks()
from public, anon, authenticated;

create or replace function public.current_user_can_access_task_product(
    p_organization_id uuid,
    p_origin_product_code text,
    p_permission_code text
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
stable
as $function$
begin
    if auth.uid() is null
       or p_organization_id is null
       or p_origin_product_code is null
       or p_permission_code is null
       or p_origin_product_code not in ('school_os', 'business_os')
       or p_permission_code not in ('core.tasks.read', 'core.tasks.manage')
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

    if p_origin_product_code = 'school_os' then
        return exists (
            select 1
            from public.organization_products op
            join public.product_definitions pd
              on pd.id = op.product_definition_id
            where op.organization_id = p_organization_id
              and op.status = 'active'
              and pd.code = 'school_os'
              and pd.status = 'active'
        );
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

revoke all on function public.current_user_can_access_task_product(
    uuid, text, text
) from public, anon;
grant execute on function public.current_user_can_access_task_product(
    uuid, text, text
) to authenticated;

create or replace function public.get_product_tasks_for_current_user(
    p_organization_id uuid,
    p_origin_product_code text,
    p_search text default null,
    p_status text default null,
    p_priority text default null
)
returns setof public.tasks
language plpgsql
security definer
set search_path = public, pg_temp
stable
as $function$
begin
    if not public.current_user_can_access_task_product(
        p_organization_id,
        p_origin_product_code,
        'core.tasks.read'
    ) then
        raise exception 'Task read access for this product is required'
            using errcode = '42501';
    end if;

    if p_search is not null and length(p_search) > 100 then
        raise exception 'Task search must not exceed 100 characters'
            using errcode = '22023';
    end if;

    if p_status is not null
       and p_status not in ('open', 'in_progress', 'completed', 'cancelled')
    then
        raise exception 'Invalid task status filter'
            using errcode = '22023';
    end if;

    if p_priority is not null
       and p_priority not in ('low', 'normal', 'high', 'urgent')
    then
        raise exception 'Invalid task priority filter'
            using errcode = '22023';
    end if;

    return query
    select t.*
    from public.tasks t
    where t.organization_id = p_organization_id
      and t.origin_product_code = p_origin_product_code
      and (
          p_search is null
          or position(lower(p_search) in lower(t.title)) > 0
      )
      and (p_status is null or t.status = p_status)
      and (p_priority is null or t.priority = p_priority)
    order by t.created_at desc;
end;
$function$;

revoke all on function public.get_product_tasks_for_current_user(
    uuid, text, text, text, text
) from public, anon, authenticated;

create or replace function public.get_business_tasks_for_current_user(
    p_organization_id uuid,
    p_search text default null,
    p_status text default null,
    p_priority text default null
)
returns setof public.tasks
language sql
security definer
set search_path = public, pg_temp
stable
as $function$
    select *
    from public.get_product_tasks_for_current_user(
        p_organization_id,
        'business_os',
        p_search,
        p_status,
        p_priority
    );
$function$;

create or replace function public.get_school_tasks_for_current_user(
    p_organization_id uuid,
    p_search text default null,
    p_status text default null,
    p_priority text default null
)
returns setof public.tasks
language sql
security definer
set search_path = public, pg_temp
stable
as $function$
    select *
    from public.get_product_tasks_for_current_user(
        p_organization_id,
        'school_os',
        p_search,
        p_status,
        p_priority
    );
$function$;

revoke all on function public.get_business_tasks_for_current_user(
    uuid, text, text, text
) from public, anon;
revoke all on function public.get_school_tasks_for_current_user(
    uuid, text, text, text
) from public, anon;
grant execute on function public.get_business_tasks_for_current_user(
    uuid, text, text, text
) to authenticated;
grant execute on function public.get_school_tasks_for_current_user(
    uuid, text, text, text
) to authenticated;

create or replace function public.get_business_task_summary_for_current_user(
    p_organization_id uuid
)
returns table (
    active_tasks bigint,
    overdue_tasks bigint,
    urgent_tasks bigint,
    completed_tasks bigint
)
language plpgsql
security definer
set search_path = public, pg_temp
stable
as $function$
begin
    if not public.current_user_can_access_task_product(
        p_organization_id,
        'business_os',
        'core.tasks.read'
    ) then
        raise exception 'Business OS task read access is required'
            using errcode = '42501';
    end if;

    return query
    select
        count(*) filter (where t.status in ('open', 'in_progress')),
        count(*) filter (
            where t.status in ('open', 'in_progress')
              and t.due_at < now()
        ),
        count(*) filter (
            where t.status in ('open', 'in_progress')
              and t.priority = 'urgent'
        ),
        count(*) filter (where t.status = 'completed')
    from public.tasks t
    where t.organization_id = p_organization_id
      and t.origin_product_code = 'business_os';
end;
$function$;

revoke all on function public.get_business_task_summary_for_current_user(
    uuid
) from public, anon;
grant execute on function public.get_business_task_summary_for_current_user(
    uuid
) to authenticated;

create or replace function public.get_current_user_task_products(
    p_organization_id uuid
)
returns table (origin_product_code text)
language sql
security definer
set search_path = public, pg_temp
stable
as $function$
    select p.origin_product_code
    from (values ('school_os'::text), ('business_os'::text))
        as p(origin_product_code)
    where public.current_user_can_access_task_product(
        p_organization_id,
        p.origin_product_code,
        'core.tasks.read'
    );
$function$;

revoke all on function public.get_current_user_task_products(
    uuid
) from public, anon;
grant execute on function public.get_current_user_task_products(
    uuid
) to authenticated;

create or replace function public.update_product_task_for_current_user(
    p_organization_id uuid,
    p_task_id uuid,
    p_origin_product_code text,
    p_title text,
    p_description text,
    p_status text,
    p_priority text,
    p_assigned_to_user_id uuid,
    p_due_at timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
    v_task_id uuid;
begin
    if not public.current_user_can_access_task_product(
        p_organization_id,
        p_origin_product_code,
        'core.tasks.manage'
    ) then
        raise exception 'Task manage access for this product is required'
            using errcode = '42501';
    end if;

    if p_title is null
       or length(btrim(p_title)) = 0
       or length(btrim(p_title)) > 200
    then
        raise exception 'Task title must contain 1 to 200 characters'
            using errcode = '22023';
    end if;

    if p_description is not null
       and (
           length(btrim(p_description)) = 0
           or length(btrim(p_description)) > 5000
       )
    then
        raise exception 'Task description must contain 1 to 5000 characters'
            using errcode = '22023';
    end if;

    if p_status not in ('open', 'in_progress', 'completed', 'cancelled') then
        raise exception 'Invalid task status'
            using errcode = '22023';
    end if;

    if p_priority not in ('low', 'normal', 'high', 'urgent') then
        raise exception 'Invalid task priority'
            using errcode = '22023';
    end if;

    update public.tasks t
    set
        title = p_title,
        description = p_description,
        status = p_status,
        priority = p_priority,
        assigned_to_user_id = p_assigned_to_user_id,
        due_at = p_due_at
    where t.organization_id = p_organization_id
      and t.id = p_task_id
      and t.origin_product_code = p_origin_product_code
    returning t.id into v_task_id;

    if v_task_id is null then
        raise exception 'Task not found or not accessible in this product'
            using errcode = '42501';
    end if;

    return v_task_id;
end;
$function$;

revoke all on function public.update_product_task_for_current_user(
    uuid, uuid, text, text, text, text, text, uuid, timestamptz
) from public, anon, authenticated;

create or replace function public.update_business_task_for_current_user(
    p_organization_id uuid,
    p_task_id uuid,
    p_title text,
    p_description text,
    p_status text,
    p_priority text,
    p_assigned_to_user_id uuid,
    p_due_at timestamptz
)
returns uuid
language sql
security definer
set search_path = public, pg_temp
as $function$
    select public.update_product_task_for_current_user(
        p_organization_id, p_task_id, 'business_os', p_title,
        p_description, p_status, p_priority, p_assigned_to_user_id, p_due_at
    );
$function$;

create or replace function public.update_school_task_for_current_user(
    p_organization_id uuid,
    p_task_id uuid,
    p_title text,
    p_description text,
    p_status text,
    p_priority text,
    p_assigned_to_user_id uuid,
    p_due_at timestamptz
)
returns uuid
language sql
security definer
set search_path = public, pg_temp
as $function$
    select public.update_product_task_for_current_user(
        p_organization_id, p_task_id, 'school_os', p_title,
        p_description, p_status, p_priority, p_assigned_to_user_id, p_due_at
    );
$function$;

revoke all on function public.update_business_task_for_current_user(
    uuid, uuid, text, text, text, text, uuid, timestamptz
) from public, anon;
revoke all on function public.update_school_task_for_current_user(
    uuid, uuid, text, text, text, text, uuid, timestamptz
) from public, anon;
grant execute on function public.update_business_task_for_current_user(
    uuid, uuid, text, text, text, text, uuid, timestamptz
) to authenticated;
grant execute on function public.update_school_task_for_current_user(
    uuid, uuid, text, text, text, text, uuid, timestamptz
) to authenticated;

drop policy if exists "organization members with task read permission can read tasks"
on public.tasks;

drop policy if exists "product task readers with task read permission can read tasks"
on public.tasks;

create policy "task table reads require a product-scoped RPC"
on public.tasks
for select
to authenticated
using (false);

drop policy if exists "organization members with task manage permission can insert tasks"
on public.tasks;

create policy "task creation requires a governed product RPC"
on public.tasks
for insert
to authenticated
with check (false);

drop policy if exists "organization members with task manage permission can update tasks"
on public.tasks;

drop policy if exists "product task managers can update matching product tasks"
on public.tasks;

create policy "task table updates require a product-scoped RPC"
on public.tasks
for update
to authenticated
using (false)
with check (false);

comment on function public.current_user_can_access_task_product(
    uuid, text, text
) is
'Checks organization membership, the existing organization-scoped task permission, and active deployment of the task origin product. Business OS access additionally requires its active task-module assignment.';

comment on policy "task table reads require a product-scoped RPC"
on public.tasks is
'Authenticated direct table reads are denied. Fixed-origin RPCs enforce organization membership, task permission, and active product deployment; unclassified origins are excluded.';

comment on policy "task creation requires a governed product RPC"
on public.tasks is
'Authenticated clients cannot insert tasks directly. Product-specific SECURITY DEFINER RPCs validate permissions and deployment and assign origin server-side.';

comment on policy "task table updates require a product-scoped RPC"
on public.tasks is
'Authenticated direct table updates are denied. Fixed-origin RPCs enforce organization membership, task permission, active product deployment, and immutable task origin.';

revoke select, insert, update on public.tasks from authenticated;
revoke insert (
    organization_id, title, description, status, priority,
    assigned_to_user_id, due_at
) on public.tasks from authenticated;
revoke update (
    title, description, status, priority, assigned_to_user_id, due_at
) on public.tasks from authenticated;

comment on table public.tasks is
'Product-scoped task access for authenticated users is provided by fixed-origin RPCs. Direct authenticated table reads and writes are revoked; trusted database and service-role workflows remain supported.';

commit;
