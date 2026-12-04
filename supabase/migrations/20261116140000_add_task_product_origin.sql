begin;

alter table public.tasks
    add column origin_product_code text
    references public.product_definitions(code)
    on delete restrict;

create index tasks_organization_origin_created_idx
    on public.tasks (organization_id, origin_product_code, created_at desc);

comment on column public.tasks.origin_product_code is
'Product that originated this task. NULL is an explicitly unclassified legacy or platform task; product surfaces must not infer its origin.';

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
            'created_at', new.created_at,
            'updated_at', new.updated_at
        ),
        jsonb_build_object('operation', tg_op)
    );

    return new;
end;
$function$;

revoke execute on function public.audit_task_change()
from public;

update public.tasks t
set origin_product_code = 'school_os'
where t.origin_product_code is null
  and exists (
      select 1
      from public.workflow_task_links wtl
      join public.workflow_instances wi
        on wi.organization_id = wtl.organization_id
       and wi.id = wtl.workflow_instance_id
      join public.workflow_definitions wd
        on wd.organization_id = wi.organization_id
       and wd.id = wi.workflow_definition_id
      join public.student_admission_requests sar
        on sar.organization_id = wi.organization_id
       and sar.id = wi.subject_id
      where wi.subject_type = 'student_admission_request'
        and wd.code = 'student_admission'
        and wtl.organization_id = t.organization_id
        and wtl.task_id = t.id
  );

create or replace function public.create_task_internal(
    p_organization_id uuid,
    p_title text,
    p_description text,
    p_priority text,
    p_assigned_to_user_id uuid,
    p_due_at timestamptz,
    p_origin_product_code text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
    v_task_id uuid;
begin
    if p_organization_id is null then
        raise exception 'Organization ID is required';
    end if;

    if nullif(trim(p_title), '') is null then
        raise exception 'Task title is required';
    end if;

    if p_description is not null
       and nullif(trim(p_description), '') is null then
        raise exception 'Task description cannot be empty';
    end if;

    if p_priority not in ('low', 'normal', 'high', 'urgent') then
        raise exception 'Invalid task priority';
    end if;

    if not exists (
        select 1 from public.organizations o where o.id = p_organization_id
    ) then
        raise exception 'Organization was not found';
    end if;

    if p_assigned_to_user_id is not null
       and not exists (
            select 1
            from public.organization_memberships om
            join public.user_profiles up on up.id = om.user_profile_id
            where om.organization_id = p_organization_id
              and om.user_profile_id = p_assigned_to_user_id
              and om.status = 'active'
              and up.status = 'active'
       ) then
        raise exception 'The task assignee must be an active organization member';
    end if;

    if p_origin_product_code is null
       or not exists (
           select 1
           from public.product_definitions pd
           where pd.code = p_origin_product_code
             and pd.status = 'active'
       ) then
        raise exception 'An active task origin product is required';
    end if;

    insert into public.tasks (
        organization_id,
        title,
        description,
        status,
        priority,
        assigned_to_user_id,
        due_at,
        origin_product_code
    )
    values (
        p_organization_id,
        trim(p_title),
        nullif(trim(p_description), ''),
        'open',
        p_priority,
        p_assigned_to_user_id,
        p_due_at,
        p_origin_product_code
    )
    returning id into v_task_id;

    return v_task_id;
end;
$function$;

revoke all on function public.create_task_internal(
    uuid, text, text, text, uuid, timestamptz, text
) from public, anon, authenticated;

create or replace function public.create_task_internal(
    p_organization_id uuid,
    p_title text,
    p_description text default null,
    p_priority text default 'normal',
    p_assigned_to_user_id uuid default null,
    p_due_at timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
begin
    return public.create_task_internal(
        p_organization_id,
        p_title,
        p_description,
        p_priority,
        p_assigned_to_user_id,
        p_due_at,
        'school_os'
    );
end;
$function$;

revoke all on function public.create_task_internal(
    uuid, text, text, text, uuid, timestamptz
) from public, anon, authenticated;

create or replace function public.create_task_for_current_user(
    p_organization_id uuid,
    p_title text,
    p_description text default null,
    p_priority text default 'normal',
    p_assigned_to_user_id uuid default null,
    p_due_at timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
begin
    if auth.uid() is null then
        raise exception 'Authenticated user is required';
    end if;

    if not coalesce(
        public.is_current_user_org_member(p_organization_id),
        false
    ) then
        raise exception 'Current user is not a member of this organization';
    end if;

    if not coalesce(
        public.current_user_has_permission(
            p_organization_id, 'core.tasks.manage'
        ),
        false
    ) then
        raise exception 'Task manage permission is required';
    end if;

    if not exists (
        select 1
        from public.organization_products op
        join public.product_definitions pd
          on pd.id = op.product_definition_id
        where op.organization_id = p_organization_id
          and op.status = 'active'
          and pd.code = 'school_os'
          and pd.status = 'active'
    ) then
        raise exception 'School OS is not active for this organization';
    end if;

    return public.create_task_internal(
        p_organization_id,
        p_title,
        p_description,
        p_priority,
        p_assigned_to_user_id,
        p_due_at,
        'school_os'
    );
end;
$function$;

revoke all on function public.create_task_for_current_user(
    uuid, text, text, text, uuid, timestamptz
) from public, anon;
grant execute on function public.create_task_for_current_user(
    uuid, text, text, text, uuid, timestamptz
) to authenticated;

create or replace function public.create_business_task_for_current_user(
    p_organization_id uuid,
    p_title text,
    p_description text,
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
    v_task_module_active boolean;
begin
    if auth.uid() is null then
        raise exception 'Authenticated user is required';
    end if;

    if not coalesce(
        public.is_current_user_org_member(p_organization_id),
        false
    ) then
        raise exception 'Current user is not a member of this organization';
    end if;

    if not coalesce(
        public.current_user_has_permission(
            p_organization_id, 'core.tasks.manage'
        ),
        false
    ) then
        raise exception 'Task manage permission is required';
    end if;

    select exists (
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
          and md.code = 'business_os_tasks_projects'
          and pm.status = 'active'
          and md.status = 'active'
    ) into v_task_module_active;

    if not v_task_module_active then
        raise exception 'Business OS task module is not active for this organization';
    end if;

    return public.create_task_internal(
        p_organization_id,
        p_title,
        p_description,
        p_priority,
        p_assigned_to_user_id,
        p_due_at,
        'business_os'
    );
end;
$function$;

revoke all on function public.create_business_task_for_current_user(
    uuid, text, text, text, uuid, timestamptz
) from public, anon;
grant execute on function public.create_business_task_for_current_user(
    uuid, text, text, text, uuid, timestamptz
) to authenticated;

create or replace function public.prevent_task_product_origin_change()
returns trigger
language plpgsql
as $function$
begin
    if tg_op = 'UPDATE'
       and new.origin_product_code is distinct from old.origin_product_code then
        raise exception 'Task product origin cannot be changed.'
            using errcode = '23514';
    end if;
    return new;
end;
$function$;

revoke execute on function public.prevent_task_product_origin_change()
from public, anon, authenticated;

create trigger prevent_task_product_origin_change
before update of origin_product_code on public.tasks
for each row
execute function public.prevent_task_product_origin_change();

revoke insert, update on public.tasks from authenticated;
grant insert (
    organization_id, title, description, status, priority,
    assigned_to_user_id, due_at
) on public.tasks to authenticated;
grant update (
    title, description, status, priority, assigned_to_user_id, due_at
) on public.tasks to authenticated;

commit;
