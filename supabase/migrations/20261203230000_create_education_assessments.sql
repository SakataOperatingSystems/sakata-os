begin;

insert into public.permissions (module, code, name, description)
values
    ('school', 'school.assessments.read', 'View Assessments', 'View Education OS subjects, assessments, marks, and published results within the active organization.'),
    ('school', 'school.assessments.manage', 'Manage Assessments', 'Create subjects and assessments, enter marks, and submit complete assessments for moderation.'),
    ('school', 'school.assessments.moderate', 'Moderate Assessments', 'Approve an assessment for publication or return it for corrections.'),
    ('school', 'school.assessments.publish', 'Publish Assessment Results', 'Publish moderated assessment results within the active organization.')
on conflict (code) do nothing;

create table public.school_subjects (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null
        references public.organizations(id) on delete cascade,
    code text not null,
    name text not null,
    status text not null default 'active'
        check (status in ('active', 'archived')),
    created_by uuid references public.user_profiles(id) on delete restrict,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint school_subjects_code_not_empty check (length(trim(code)) > 0),
    constraint school_subjects_code_format check (code ~ '^[A-Z0-9]+(?:-[A-Z0-9]+)*$'),
    constraint school_subjects_name_not_empty check (length(trim(name)) > 0),
    constraint school_subjects_code_unique unique (organization_id, code),
    constraint school_subjects_organization_id_id_unique unique (organization_id, id)
);

create unique index school_subjects_name_unique
    on public.school_subjects (organization_id, lower(name));

create index school_subjects_status_idx
    on public.school_subjects (organization_id, status, name);

create table public.school_assessments (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null
        references public.organizations(id) on delete cascade,
    academic_period_id uuid not null,
    class_id uuid not null,
    subject_id uuid not null,
    name text not null,
    assessment_date date not null,
    maximum_score numeric(10, 2) not null
        check (maximum_score > 0),
    status text not null default 'draft'
        check (status in ('draft', 'marking', 'moderation', 'moderated', 'published', 'cancelled')),
    created_by uuid references public.user_profiles(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint school_assessments_name_not_empty check (length(trim(name)) > 0),
    constraint school_assessments_period_same_organization_fkey
        foreign key (organization_id, academic_period_id)
        references public.academic_periods (organization_id, id)
        on delete restrict,
    constraint school_assessments_class_same_organization_fkey
        foreign key (organization_id, class_id)
        references public.classes (organization_id, id)
        on delete restrict,
    constraint school_assessments_subject_same_organization_fkey
        foreign key (organization_id, subject_id)
        references public.school_subjects (organization_id, id)
        on delete restrict,
    constraint school_assessments_organization_id_id_unique unique (organization_id, id)
);

create unique index school_assessments_name_unique
    on public.school_assessments (
        organization_id,
        class_id,
        academic_period_id,
        subject_id,
        lower(name)
    )
    where status <> 'cancelled';

create index school_assessments_register_idx
    on public.school_assessments (organization_id, academic_period_id, assessment_date desc);

create table public.school_assessment_results (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null,
    assessment_id uuid not null,
    enrollment_id uuid not null,
    score numeric(10, 2),
    outcome text not null default 'scored'
        check (outcome in ('scored', 'absent', 'exempt')),
    feedback text,
    recorded_by uuid references public.user_profiles(id) on delete restrict,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint school_assessment_results_score_valid
        check (
            (outcome = 'scored' and score is not null and score >= 0)
            or (outcome in ('absent', 'exempt') and score is null)
        ),
    constraint school_assessment_results_feedback_not_empty
        check (feedback is null or length(trim(feedback)) > 0),
    constraint school_assessment_results_assessment_same_organization_fkey
        foreign key (organization_id, assessment_id)
        references public.school_assessments (organization_id, id)
        on delete restrict,
    constraint school_assessment_results_enrollment_same_organization_fkey
        foreign key (organization_id, enrollment_id)
        references public.student_enrollments (organization_id, id)
        on delete restrict,
    constraint school_assessment_results_unique_enrollment
        unique (organization_id, assessment_id, enrollment_id)
);

create index school_assessment_results_assessment_idx
    on public.school_assessment_results (organization_id, assessment_id);

alter table public.school_subjects enable row level security;
alter table public.school_assessments enable row level security;
alter table public.school_assessment_results enable row level security;

revoke all on public.school_subjects, public.school_assessments, public.school_assessment_results
    from public, anon, authenticated;
grant select, insert, update on public.school_subjects to authenticated;
grant select, insert on public.school_assessments to authenticated;
grant select, insert, update on public.school_assessment_results to authenticated;

create policy school_subjects_read
on public.school_subjects for select to authenticated
using (
    public.is_organization_product_active(organization_id, 'school_os')
    and public.current_user_has_permission(organization_id, 'school.assessments.read')
);

create policy school_subjects_insert
on public.school_subjects for insert to authenticated
with check (
    public.is_organization_product_active(organization_id, 'school_os')
    and public.current_user_has_permission(organization_id, 'school.assessments.manage')
);

create policy school_subjects_update
on public.school_subjects for update to authenticated
using (
    public.is_organization_product_active(organization_id, 'school_os')
    and public.current_user_has_permission(organization_id, 'school.assessments.manage')
)
with check (
    public.is_organization_product_active(organization_id, 'school_os')
    and public.current_user_has_permission(organization_id, 'school.assessments.manage')
);

create policy school_assessments_read
on public.school_assessments for select to authenticated
using (
    public.is_organization_product_active(organization_id, 'school_os')
    and public.current_user_has_permission(organization_id, 'school.assessments.read')
);

create policy school_assessments_insert
on public.school_assessments for insert to authenticated
with check (
    public.is_organization_product_active(organization_id, 'school_os')
    and public.current_user_has_permission(organization_id, 'school.assessments.manage')
    and status = 'draft'
);

create policy school_assessment_results_read
on public.school_assessment_results for select to authenticated
using (
    public.is_organization_product_active(organization_id, 'school_os')
    and public.current_user_has_permission(organization_id, 'school.assessments.read')
);

create policy school_assessment_results_insert
on public.school_assessment_results for insert to authenticated
with check (
    public.is_organization_product_active(organization_id, 'school_os')
    and public.current_user_has_permission(organization_id, 'school.assessments.manage')
);

create policy school_assessment_results_update
on public.school_assessment_results for update to authenticated
using (
    public.is_organization_product_active(organization_id, 'school_os')
    and public.current_user_has_permission(organization_id, 'school.assessments.manage')
)
with check (
    public.is_organization_product_active(organization_id, 'school_os')
    and public.current_user_has_permission(organization_id, 'school.assessments.manage')
);

create or replace function public.guard_school_subject()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
    if tg_op = 'UPDATE' then
        if new.organization_id is distinct from old.organization_id
           or new.created_by is distinct from old.created_by
           or new.id is distinct from old.id
           or new.created_at is distinct from old.created_at then
            raise exception 'Subject identity, organization, and creator are immutable.';
        end if;
    else
        new.created_by := (
            select up.id
            from public.user_profiles up
            where up.auth_user_id = auth.uid()
              and up.status = 'active'
        );
    end if;

    new.updated_at := now();
    return new;
end;
$$;

revoke all on function public.guard_school_subject() from public, anon, authenticated;

create trigger guard_school_subject
before insert or update on public.school_subjects
for each row execute function public.guard_school_subject();

create or replace function public.guard_school_assessment_scope()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_class_period_id uuid;
    v_period_start date;
    v_period_end date;
    v_subject_status text;
begin
    select c.academic_period_id, ap.start_date, ap.end_date, s.status
      into v_class_period_id, v_period_start, v_period_end, v_subject_status
    from public.classes c
    join public.academic_periods ap
      on ap.organization_id = c.organization_id
     and ap.id = c.academic_period_id
    join public.school_subjects s
      on s.organization_id = c.organization_id
     and s.id = new.subject_id
    where c.organization_id = new.organization_id
      and c.id = new.class_id;

    if not found then
        raise exception 'Class, academic period, or subject is not available in this organization.';
    end if;

    if v_class_period_id <> new.academic_period_id then
        raise exception 'The selected class does not belong to the selected academic period.';
    end if;

    if new.assessment_date < v_period_start or new.assessment_date > v_period_end then
        raise exception 'The assessment date must fall within the academic period.';
    end if;

    if v_subject_status <> 'active' then
        raise exception 'An archived subject cannot be used for a new assessment.';
    end if;

    new.created_by := (
        select up.id
        from public.user_profiles up
        where up.auth_user_id = auth.uid()
          and up.status = 'active'
    );
    new.updated_at := now();
    return new;
end;
$$;

revoke all on function public.guard_school_assessment_scope() from public, anon, authenticated;

create trigger guard_school_assessment_scope
before insert on public.school_assessments
for each row execute function public.guard_school_assessment_scope();

create or replace function public.guard_school_assessment_result()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_class_id uuid;
    v_period_id uuid;
    v_maximum_score numeric(10, 2);
    v_assessment_status text;
    v_enrollment_active boolean;
begin
    if tg_op = 'UPDATE' and (
        new.id is distinct from old.id
        or new.organization_id is distinct from old.organization_id
        or new.assessment_id is distinct from old.assessment_id
        or new.enrollment_id is distinct from old.enrollment_id
        or new.created_at is distinct from old.created_at
    ) then
        raise exception 'Assessment result identity is immutable.';
    end if;

    if not public.is_organization_product_active(new.organization_id, 'school_os')
       or not public.current_user_has_permission(new.organization_id, 'school.assessments.manage') then
        raise exception 'Forbidden: assessment management permission is required.';
    end if;

    select a.class_id, a.academic_period_id, a.maximum_score, a.status
      into v_class_id, v_period_id, v_maximum_score, v_assessment_status
    from public.school_assessments a
    where a.organization_id = new.organization_id
      and a.id = new.assessment_id
    for update;

    if not found or v_assessment_status <> 'marking' then
        raise exception 'Marks can only be recorded while an assessment is open for marking.';
    end if;

    select exists (
        select 1
        from public.student_enrollments e
        where e.organization_id = new.organization_id
          and e.id = new.enrollment_id
          and e.class_id = v_class_id
          and e.academic_period_id = v_period_id
          and e.status = 'active'
    ) into v_enrollment_active;

    if not v_enrollment_active then
        raise exception 'Results can only be recorded for an active enrollment in the assessment class and period.';
    end if;

    if new.outcome = 'scored' and new.score > v_maximum_score then
        raise exception 'The result cannot exceed the assessment maximum score.';
    end if;

    new.recorded_by := (
        select up.id
        from public.user_profiles up
        where up.auth_user_id = auth.uid()
          and up.status = 'active'
    );
    new.updated_at := now();
    return new;
end;
$$;

revoke all on function public.guard_school_assessment_result() from public, anon, authenticated;

create trigger guard_school_assessment_result
before insert or update on public.school_assessment_results
for each row execute function public.guard_school_assessment_result();

create or replace function public.audit_school_assessment_result()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_actor_user_id uuid;
begin
    select up.id into v_actor_user_id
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
        case when tg_op = 'INSERT'
            then 'school_assessment_result.recorded'
            else 'school_assessment_result.corrected'
        end,
        'school_assessment_result',
        new.id,
        case when tg_op = 'INSERT' then null else jsonb_build_object(
            'assessment_id', old.assessment_id,
            'enrollment_id', old.enrollment_id,
            'score', old.score,
            'outcome', old.outcome,
            'feedback', old.feedback
        ) end,
        jsonb_build_object(
            'assessment_id', new.assessment_id,
            'enrollment_id', new.enrollment_id,
            'score', new.score,
            'outcome', new.outcome,
            'feedback', new.feedback
        ),
        jsonb_build_object('operation', tg_op)
    );
    return new;
end;
$$;

revoke all on function public.audit_school_assessment_result() from public, anon, authenticated;

create trigger audit_school_assessment_result
after insert or update on public.school_assessment_results
for each row execute function public.audit_school_assessment_result();

create or replace function public.transition_school_assessment(
    p_organization_id uuid,
    p_assessment_id uuid,
    p_action text,
    p_reason text default null
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_organization_id uuid;
    v_class_id uuid;
    v_period_id uuid;
    v_status text;
    v_next_status text;
    v_required_permission text;
    v_active_enrollments bigint;
    v_recorded_results bigint;
    v_actor_user_id uuid;
    v_reason text := nullif(trim(p_reason), '');
begin
    select a.organization_id, a.class_id, a.academic_period_id, a.status
      into v_organization_id, v_class_id, v_period_id, v_status
    from public.school_assessments a
    where a.organization_id = p_organization_id
      and a.id = p_assessment_id
    for update;

    if not found then
        raise exception 'Assessment not found.';
    end if;

    if not public.is_organization_product_active(v_organization_id, 'school_os') then
        raise exception 'Education OS is not active for this organization.';
    end if;

    case p_action
        when 'start_marking' then
            v_next_status := 'marking';
            v_required_permission := 'school.assessments.manage';
            if v_status <> 'draft' then
                raise exception 'Only a draft assessment can be opened for marking.';
            end if;
        when 'submit_for_moderation' then
            v_next_status := 'moderation';
            v_required_permission := 'school.assessments.manage';
            if v_status <> 'marking' then
                raise exception 'Only an assessment being marked can be submitted for moderation.';
            end if;

            select count(*) into v_active_enrollments
            from public.student_enrollments e
            where e.organization_id = v_organization_id
              and e.class_id = v_class_id
              and e.academic_period_id = v_period_id
              and e.status = 'active';

            select count(*) into v_recorded_results
            from public.school_assessment_results r
            join public.student_enrollments e
              on e.organization_id = r.organization_id
             and e.id = r.enrollment_id
            where r.organization_id = v_organization_id
              and r.assessment_id = p_assessment_id
              and e.class_id = v_class_id
              and e.academic_period_id = v_period_id
              and e.status = 'active';

            if v_active_enrollments = 0 then
                raise exception 'An assessment needs an active class roster before moderation.';
            end if;
            if v_recorded_results <> v_active_enrollments then
                raise exception 'Record an outcome for every active student before moderation.';
            end if;
        when 'approve_moderation' then
            v_next_status := 'moderated';
            v_required_permission := 'school.assessments.moderate';
            if v_status <> 'moderation' then
                raise exception 'Only an assessment in moderation can be approved.';
            end if;
        when 'return_for_correction' then
            v_next_status := 'marking';
            v_required_permission := 'school.assessments.moderate';
            if v_status <> 'moderation' then
                raise exception 'Only an assessment in moderation can be returned.';
            end if;
            if v_reason is null or length(v_reason) > 2000 then
                raise exception 'Provide a moderation reason of 1 to 2000 characters.';
            end if;
        when 'publish' then
            v_next_status := 'published';
            v_required_permission := 'school.assessments.publish';
            if v_status <> 'moderated' then
                raise exception 'Only a moderated assessment can be published.';
            end if;
        when 'cancel' then
            v_next_status := 'cancelled';
            v_required_permission := 'school.assessments.manage';
            if v_status not in ('draft', 'marking') then
                raise exception 'Only a draft or marking assessment can be cancelled.';
            end if;
        else
            raise exception 'Unsupported assessment action.';
    end case;

    if not public.current_user_has_permission(v_organization_id, v_required_permission) then
        raise exception 'Forbidden: missing %', v_required_permission;
    end if;

    update public.school_assessments
       set status = v_next_status,
           updated_at = now()
     where id = p_assessment_id
       and organization_id = v_organization_id;

    select up.id into v_actor_user_id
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
        reason,
        metadata
    )
    values (
        v_organization_id,
        v_actor_user_id,
        'school_assessment.' || p_action,
        'school_assessment',
        p_assessment_id,
        jsonb_build_object('status', v_status),
        jsonb_build_object('status', v_next_status),
        v_reason,
        jsonb_build_object('class_id', v_class_id, 'academic_period_id', v_period_id)
    );

    return v_next_status;
end;
$$;

revoke all on function public.transition_school_assessment(uuid, uuid, text, text)
    from public, anon, authenticated;
grant execute on function public.transition_school_assessment(uuid, uuid, text, text)
    to authenticated;

create or replace function public.grant_school_assessment_role_permissions(
    p_organization_id uuid
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
    if not public.is_organization_product_active(p_organization_id, 'school_os') then
        return;
    end if;

    with grants (role_code, permission_code) as (
        values
            ('organization_admin', 'school.assessments.read'),
            ('organization_admin', 'school.assessments.manage'),
            ('organization_admin', 'school.assessments.moderate'),
            ('organization_admin', 'school.assessments.publish'),
            ('school_administrator', 'school.assessments.read'),
            ('school_administrator', 'school.assessments.manage'),
            ('school_administrator', 'school.assessments.moderate'),
            ('school_administrator', 'school.assessments.publish'),
            ('head_teacher', 'school.assessments.read'),
            ('head_teacher', 'school.assessments.manage'),
            ('head_teacher', 'school.assessments.moderate'),
            ('head_teacher', 'school.assessments.publish'),
            ('academic_officer', 'school.assessments.read'),
            ('academic_officer', 'school.assessments.manage'),
            ('academic_officer', 'school.assessments.moderate'),
            ('academic_officer', 'school.assessments.publish')
    )
    insert into public.role_permissions (role_id, permission_id)
    select r.id, p.id
    from public.roles r
    join grants g on g.role_code = r.code
    join public.permissions p on p.code = g.permission_code
    where r.organization_id = p_organization_id
      and r.scope = 'organization'
      and r.status = 'active'
    on conflict do nothing;
end;
$$;

revoke all on function public.grant_school_assessment_role_permissions(uuid)
    from public, anon, authenticated;

create or replace function public.grant_school_assessment_permissions_on_role_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
    if new.scope = 'organization'
       and new.organization_id is not null
       and new.status = 'active' then
        perform public.grant_school_assessment_role_permissions(new.organization_id);
    end if;
    return new;
end;
$$;

revoke all on function public.grant_school_assessment_permissions_on_role_change()
    from public, anon, authenticated;

create trigger grant_school_assessment_permissions_on_role_change
after insert or update on public.roles
for each row execute function public.grant_school_assessment_permissions_on_role_change();

create or replace function public.grant_school_assessment_permissions_after_deployment()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_product_code text;
begin
    select pd.code into v_product_code
    from public.product_definitions pd
    where pd.id = new.product_definition_id;

    if v_product_code = 'school_os' and new.status = 'active' then
        perform public.grant_school_assessment_role_permissions(new.organization_id);
    end if;

    return new;
end;
$$;

revoke all on function public.grant_school_assessment_permissions_after_deployment()
    from public, anon, authenticated;

create trigger zz_grant_school_assessment_permissions_after_deployment
after insert or update on public.organization_products
for each row execute function public.grant_school_assessment_permissions_after_deployment();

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
        perform public.grant_school_assessment_role_permissions(v_organization_id);
    end loop;
end;
$$;

comment on table public.school_subjects is
'Tenant-owned Education OS subject catalogue shared by classes and assessment records.';
comment on table public.school_assessments is
'Education OS assessments anchored to one organization, class, academic period, and subject.';
comment on table public.school_assessment_results is
'Student assessment outcomes; marks can only change while the assessment is open for marking and every change is audited.';
comment on column public.school_assessments.status is
'Lifecycle: draft, marking, moderation, moderated, published, or cancelled. Transitions are authorized by transition_school_assessment.';
comment on column public.school_assessment_results.outcome is
'A scored mark, recorded absence, or approved exemption; absent/exempt outcomes do not carry a numeric score.';

commit;
