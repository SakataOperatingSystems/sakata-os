begin;

-- 1. One role identity per organization and code.
--    Provisioning functions use ON CONFLICT DO NOTHING; without this index
--    repeated provisioning would silently create duplicate roles.
create unique index if not exists roles_organization_code_key
    on public.roles (organization_id, code)
    where scope = 'organization' and organization_id is not null;

-- 2. Product entitlement helper. A product is active for an organization only
--    when both the deployment and the product definition are active.
create or replace function public.is_organization_product_active(
    p_organization_id uuid,
    p_product_code text
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
    select exists (
        select 1
        from public.organization_products op
        join public.product_definitions pd
            on pd.id = op.product_definition_id
        where op.organization_id = p_organization_id
          and op.status = 'active'
          and pd.code = p_product_code
          and pd.status = 'active'
    );
$$;

revoke all on function public.is_organization_product_active(uuid, text) from public;
grant execute on function public.is_organization_product_active(uuid, text)
    to authenticated, service_role;

-- 3. Per-organization school role permission grants.
--    The original matrix migration was hardcoded to a single organization id,
--    so no tenant ever received school permissions.
create or replace function public.grant_school_os_role_permissions(
    p_organization_id uuid
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_granted integer := 0;
    v_count integer := 0;
begin
    with grants (role_code, permission_code) as (
        values
            ('school_administrator', 'audit.read'),
            ('school_administrator', 'memberships.read'),
            ('school_administrator', 'memberships.manage'),
            ('school_administrator', 'organization.configuration.manage'),
            ('school_administrator', 'roles.read'),
            ('school_administrator', 'roles.manage'),
            ('school_administrator', 'school.academic_periods.read'),
            ('school_administrator', 'school.academic_periods.manage'),
            ('school_administrator', 'school.admission_requests.read'),
            ('school_administrator', 'school.admission_requests.manage'),
            ('school_administrator', 'school.attendance.read'),
            ('school_administrator', 'school.attendance.manage'),
            ('school_administrator', 'school.class_levels.read'),
            ('school_administrator', 'school.class_levels.manage'),
            ('school_administrator', 'school.classes.read'),
            ('school_administrator', 'school.classes.manage'),
            ('school_administrator', 'school.education_levels.read'),
            ('school_administrator', 'school.education_levels.manage'),
            ('school_administrator', 'school.enrollments.read'),
            ('school_administrator', 'school.enrollments.manage'),
            ('school_administrator', 'school.fees.read'),
            ('school_administrator', 'school.fees.manage'),
            ('school_administrator', 'school.students.read'),
            ('school_administrator', 'school.students.manage'),
            ('head_teacher', 'school.academic_periods.read'),
            ('head_teacher', 'school.academic_periods.manage'),
            ('head_teacher', 'school.admission_requests.read'),
            ('head_teacher', 'school.admission_requests.manage'),
            ('head_teacher', 'school.attendance.read'),
            ('head_teacher', 'school.attendance.manage'),
            ('head_teacher', 'school.class_levels.read'),
            ('head_teacher', 'school.class_levels.manage'),
            ('head_teacher', 'school.classes.read'),
            ('head_teacher', 'school.classes.manage'),
            ('head_teacher', 'school.education_levels.read'),
            ('head_teacher', 'school.education_levels.manage'),
            ('head_teacher', 'school.enrollments.read'),
            ('head_teacher', 'school.enrollments.manage'),
            ('head_teacher', 'school.students.read'),
            ('head_teacher', 'school.students.manage'),
            ('academic_officer', 'school.academic_periods.read'),
            ('academic_officer', 'school.academic_periods.manage'),
            ('academic_officer', 'school.admission_requests.read'),
            ('academic_officer', 'school.admission_requests.manage'),
            ('academic_officer', 'school.attendance.read'),
            ('academic_officer', 'school.attendance.manage'),
            ('academic_officer', 'school.class_levels.read'),
            ('academic_officer', 'school.class_levels.manage'),
            ('academic_officer', 'school.classes.read'),
            ('academic_officer', 'school.classes.manage'),
            ('academic_officer', 'school.education_levels.read'),
            ('academic_officer', 'school.education_levels.manage'),
            ('academic_officer', 'school.enrollments.read'),
            ('academic_officer', 'school.enrollments.manage'),
            ('academic_officer', 'school.students.read'),
            ('academic_officer', 'school.students.manage'),
            ('bursar', 'school.students.read'),
            ('bursar', 'school.enrollments.read'),
            ('bursar', 'school.fees.read'),
            ('bursar', 'school.fees.manage'),
            ('teacher', 'school.academic_periods.read'),
            ('teacher', 'school.attendance.read'),
            ('teacher', 'school.attendance.manage'),
            ('teacher', 'school.class_levels.read'),
            ('teacher', 'school.classes.read'),
            ('teacher', 'school.education_levels.read'),
            ('teacher', 'school.enrollments.read'),
            ('teacher', 'school.students.read'),
            ('class_teacher', 'school.academic_periods.read'),
            ('class_teacher', 'school.attendance.read'),
            ('class_teacher', 'school.attendance.manage'),
            ('class_teacher', 'school.class_levels.read'),
            ('class_teacher', 'school.classes.read'),
            ('class_teacher', 'school.education_levels.read'),
            ('class_teacher', 'school.enrollments.read'),
            ('class_teacher', 'school.students.read')
    ),
    inserted as (
        insert into public.role_permissions (role_id, permission_id)
        select r.id, p.id
        from grants g
        join public.roles r
            on r.code = g.role_code
           and r.organization_id = p_organization_id
           and r.scope = 'organization'
           and r.status = 'active'
        join public.permissions p
            on p.code = g.permission_code
        on conflict do nothing
        returning 1
    )
    select count(*) into v_count from inserted;

    v_granted := v_count;
    return v_granted;
end;
$$;

revoke all on function public.grant_school_os_role_permissions(uuid) from public;
grant execute on function public.grant_school_os_role_permissions(uuid)
    to service_role;

-- 4. Deploying Education OS must also create its roles and permissions.
create or replace function public.provision_school_os_roles_on_deployment()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_product_code text;
begin
    select pd.code
      into v_product_code
    from public.product_definitions pd
    where pd.id = new.product_definition_id;

    if v_product_code = 'school_os' and new.status = 'active' then
        perform public.ensure_school_os_roles(new.organization_id);
        perform public.grant_school_os_role_permissions(new.organization_id);
    end if;

    return new;
end;
$$;

revoke all on function public.provision_school_os_roles_on_deployment() from public;

drop trigger if exists ensure_school_os_roles_on_deployment
    on public.organization_products;

create trigger ensure_school_os_roles_on_deployment
    after insert or update of status
    on public.organization_products
    for each row
    execute function public.provision_school_os_roles_on_deployment();

-- Backfill any existing Education OS deployment.
do $$
declare
    v_organization_id uuid;
begin
    for v_organization_id in
        select op.organization_id
        from public.organization_products op
        join public.product_definitions pd
            on pd.id = op.product_definition_id
        where pd.code = 'school_os'
          and op.status = 'active'
    loop
        perform public.ensure_school_os_roles(v_organization_id);
        perform public.grant_school_os_role_permissions(v_organization_id);
    end loop;
end;
$$;

-- 5. School records are only readable while Education OS is entitled to the
--    tenant, and only by members holding the module read permission.
do $$
declare
    v_policy record;
begin
    for v_policy in
        select policyname, tablename
        from pg_policies
        where schemaname = 'public'
          and tablename in (
              'student_admission_requests',
              'students',
              'classes',
              'student_enrollments',
              'student_attendance',
              'school_fee_structures',
              'school_student_fee_accounts',
              'school_fee_payments',
              'school_fee_account_support_adjustments',
              'school_fee_account_due_date_adjustments',
              'academic_periods',
              'class_levels',
              'education_levels'
          )
    loop
        execute format(
            'drop policy %I on public.%I',
            v_policy.policyname,
            v_policy.tablename
        );
    end loop;
end;
$$;

do $$
declare
    v_table record;
    v_read_permission text;
    v_manage_permission text;
begin
    for v_table in
        select *
        from (values
            ('student_admission_requests', 'school.admission_requests.read', 'school.admission_requests.manage'),
            ('students', 'school.students.read', 'school.students.manage'),
            ('classes', 'school.classes.read', 'school.classes.manage'),
            ('student_enrollments', 'school.enrollments.read', 'school.enrollments.manage'),
            ('student_attendance', 'school.attendance.read', 'school.attendance.manage'),
            ('school_fee_structures', 'school.fees.read', 'school.fees.manage'),
            ('school_student_fee_accounts', 'school.fees.read', 'school.fees.manage'),
            ('school_fee_payments', 'school.fees.read', 'school.fees.manage'),
            ('school_fee_account_support_adjustments', 'school.fees.read', null),
            ('school_fee_account_due_date_adjustments', 'school.fees.read', null),
            ('academic_periods', 'school.academic_periods.read', 'school.academic_periods.manage'),
            ('class_levels', 'school.class_levels.read', 'school.class_levels.manage'),
            ('education_levels', 'school.education_levels.read', 'school.education_levels.manage')
        ) as policies(table_name, read_permission, manage_permission)
    loop
        execute format(
            'create policy %I on public.%I for select to authenticated using (
                public.is_organization_product_active(organization_id, ''school_os'')
                and public.current_user_has_permission(organization_id, %L)
            )',
            v_table.table_name || ' education os read',
            v_table.table_name,
            v_table.read_permission
        );

        if v_table.manage_permission is not null then
            execute format(
                'create policy %I on public.%I for insert to authenticated with check (
                    public.is_organization_product_active(organization_id, ''school_os'')
                    and public.current_user_has_permission(organization_id, %L)
                )',
                v_table.table_name || ' education os insert',
                v_table.table_name,
                v_table.manage_permission
            );

            execute format(
                'create policy %I on public.%I for update to authenticated using (
                    public.is_organization_product_active(organization_id, ''school_os'')
                    and public.current_user_has_permission(organization_id, %L)
                ) with check (
                    public.is_organization_product_active(organization_id, ''school_os'')
                    and public.current_user_has_permission(organization_id, %L)
                )',
                v_table.table_name || ' education os update',
                v_table.table_name,
                v_table.manage_permission,
                v_table.manage_permission
            );
        end if;
    end loop;
end;
$$;

-- 6. Admissions conversion is SECURITY DEFINER and previously checked only
--    organization membership, so any member could convert an applicant into a
--    student. Guard the operation with the entitlement and manage permission.
alter function public.convert_student_admission_request(uuid, uuid)
    rename to convert_student_admission_request_unchecked;

revoke all on function public.convert_student_admission_request_unchecked(uuid, uuid)
    from public, anon, authenticated;

create or replace function public.convert_student_admission_request(
    p_organization_id uuid,
    p_admission_id uuid
)
returns table (
    student_id uuid,
    student_reference text,
    admission_id uuid,
    admission_reference text
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
    if not public.is_organization_product_active(p_organization_id, 'school_os') then
        raise exception 'Education OS is not active for this organization.';
    end if;

    if not public.current_user_has_permission(
        p_organization_id,
        'school.admission_requests.manage'
    ) then
        raise exception 'Forbidden: missing school.admission_requests.manage';
    end if;

    return query
    select *
    from public.convert_student_admission_request_unchecked(
        p_organization_id,
        p_admission_id
    );
end;
$$;

revoke all on function public.convert_student_admission_request(uuid, uuid) from public, anon;
grant execute on function public.convert_student_admission_request(uuid, uuid)
    to authenticated;

-- 7. Platform-wide deployment summary for the master catalogue. Organization
--    product rows are tenant-scoped by RLS, so the control plane reads the
--    platform view through a guarded definer function.
create or replace function public.get_platform_product_deployment_summary()
returns table (
    product_code text,
    product_name text,
    active_organizations bigint,
    organization_names text[]
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
    if not coalesce(public.get_current_platform_control_access(), false) then
        raise exception 'Platform control access required';
    end if;

    return query
    select
        pd.code,
        pd.name,
        count(op.id) filter (where op.status = 'active'),
        coalesce(
            array_agg(o.name order by o.name) filter (where op.status = 'active'),
            array[]::text[]
        )
    from public.product_definitions pd
    left join public.organization_products op
        on op.product_definition_id = pd.id
    left join public.organizations o
        on o.id = op.organization_id
    group by pd.code, pd.name
    order by pd.code;
end;
$$;

revoke all on function public.get_platform_product_deployment_summary() from public, anon;
grant execute on function public.get_platform_product_deployment_summary()
    to authenticated;

commit;