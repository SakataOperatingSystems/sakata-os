begin;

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
declare
    v_can_manage boolean;
begin
    if not public.current_user_can_access_task_product(
        p_organization_id,
        p_origin_product_code,
        'core.tasks.read'
    ) then
        raise exception 'Task read access for this product is required'
            using errcode = '42501';
    end if;

    v_can_manage := public.current_user_can_access_task_product(
        p_organization_id,
        p_origin_product_code,
        'core.tasks.manage'
    );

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
          v_can_manage
          or t.assigned_to_user_id = (
              select up.id
              from public.user_profiles up
              where up.auth_user_id = auth.uid()
          )
      )
      and (
          p_search is null
          or position(lower(p_search) in lower(t.title)) > 0
      )
      and (p_status is null or t.status = p_status)
      and (p_priority is null or t.priority = p_priority)
    order by t.created_at desc;
end;
$function$;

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
declare
    v_can_manage boolean;
begin
    if not public.current_user_can_access_task_product(
        p_organization_id,
        'business_os',
        'core.tasks.read'
    ) then
        raise exception 'Business OS task read access is required'
            using errcode = '42501';
    end if;

    v_can_manage := public.current_user_can_access_task_product(
        p_organization_id,
        'business_os',
        'core.tasks.manage'
    );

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
      and t.origin_product_code = 'business_os'
      and (
          v_can_manage
          or t.assigned_to_user_id = (
              select up.id
              from public.user_profiles up
              where up.auth_user_id = auth.uid()
          )
      );
end;
$function$;

create or replace function public.update_assigned_product_task_status_for_current_user(
    p_organization_id uuid,
    p_task_id uuid,
    p_origin_product_code text,
    p_status text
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
        'core.tasks.read'
    ) then
        raise exception 'Task read access for this product is required'
            using errcode = '42501';
    end if;

    if p_status is null
       or p_status not in ('open', 'in_progress', 'completed', 'cancelled')
    then
        raise exception 'Invalid task status'
            using errcode = '22023';
    end if;

    update public.tasks t
    set status = p_status
    where t.organization_id = p_organization_id
      and t.id = p_task_id
      and t.origin_product_code = p_origin_product_code
      and t.assigned_to_user_id = (
          select up.id
          from public.user_profiles up
          where up.auth_user_id = auth.uid()
      )
    returning t.id into v_task_id;

    if v_task_id is null then
        raise exception 'Task not found or not assigned to the current user'
            using errcode = '42501';
    end if;

    return v_task_id;
end;
$function$;

revoke all on function public.update_assigned_product_task_status_for_current_user(
    uuid, uuid, text, text
) from public, anon, authenticated;

create or replace function public.update_assigned_business_task_status_for_current_user(
    p_organization_id uuid,
    p_task_id uuid,
    p_status text
)
returns uuid
language sql
security definer
set search_path = public, pg_temp
as $function$
    select public.update_assigned_product_task_status_for_current_user(
        p_organization_id, p_task_id, 'business_os', p_status
    );
$function$;

create or replace function public.update_assigned_school_task_status_for_current_user(
    p_organization_id uuid,
    p_task_id uuid,
    p_status text
)
returns uuid
language sql
security definer
set search_path = public, pg_temp
as $function$
    select public.update_assigned_product_task_status_for_current_user(
        p_organization_id, p_task_id, 'school_os', p_status
    );
$function$;

revoke all on function public.update_assigned_business_task_status_for_current_user(
    uuid, uuid, text
) from public, anon;
revoke all on function public.update_assigned_school_task_status_for_current_user(
    uuid, uuid, text
) from public, anon;
grant execute on function public.update_assigned_business_task_status_for_current_user(
    uuid, uuid, text
) to authenticated;
grant execute on function public.update_assigned_school_task_status_for_current_user(
    uuid, uuid, text
) to authenticated;

comment on function public.get_product_tasks_for_current_user(
    uuid, text, text, text, text
) is
'Returns organization-wide product tasks only to users with core.tasks.manage; other task readers see tasks assigned to their active user profile.';

comment on function public.update_assigned_business_task_status_for_current_user(
    uuid, uuid, text
) is
'Allows an authenticated task reader to update status only on their own assigned Business OS task.';

comment on function public.update_assigned_school_task_status_for_current_user(
    uuid, uuid, text
) is
'Allows an authenticated task reader to update status only on their own assigned School OS task.';

commit;
