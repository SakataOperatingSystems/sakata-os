begin;

create or replace function public.seed_operational_task_role_permissions()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
    if new.scope <> 'organization'
       or new.organization_id is null
       or new.status <> 'active'
       or not new.is_system_role
       or new.code not in (
           'organization_admin',
           'school_administrator',
           'bursar'
       )
    then
        return new;
    end if;

    insert into public.role_permissions (
        role_id,
        permission_id
    )
    select
        new.id,
        p.id
    from public.permissions p
    where p.code in (
        'core.tasks.read',
        'core.tasks.manage'
    )
    on conflict (role_id, permission_id) do nothing;

    return new;
end;
$$;

revoke all on function public.seed_operational_task_role_permissions()
from public, anon, authenticated;

drop trigger if exists seed_operational_task_role_permissions
on public.roles;

create trigger seed_operational_task_role_permissions
after insert or update of code, scope, organization_id, status, is_system_role
on public.roles
for each row
execute function public.seed_operational_task_role_permissions();

insert into public.role_permissions (
    role_id,
    permission_id
)
select
    r.id,
    p.id
from public.roles r
cross join public.permissions p
where r.scope = 'organization'
  and r.organization_id is not null
  and r.status = 'active'
  and r.is_system_role
  and r.code in (
      'organization_admin',
      'school_administrator',
      'bursar'
  )
  and p.code in (
      'core.tasks.read',
      'core.tasks.manage'
  )
on conflict (role_id, permission_id) do nothing;

create or replace function public.set_task_completion_timestamp()
returns trigger
language plpgsql
as $$
begin
    if new.status = 'completed' then
        if tg_op = 'INSERT' or old.status <> 'completed' then
            new.completed_at = now();
        else
            new.completed_at = old.completed_at;
        end if;
    else
        new.completed_at = null;
    end if;

    return new;
end;
$$;

revoke execute on function public.set_task_completion_timestamp()
from public;

comment on function public.set_task_completion_timestamp()
is 'Sets completion time on entry to completed, preserves the original timestamp thereafter, and clears it when a task is reopened or cancelled.';

commit;
