begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions, auth, pg_temp;
select no_plan();

insert into public.organizations (id, name, slug, organization_type)
values
    ('a0000000-0000-4000-8000-000000000001', 'Task Release Test A', 'task-release-test-a', 'business'),
    ('a0000000-0000-4000-8000-000000000002', 'Task Release Test B', 'task-release-test-b', 'school');

insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data
)
values
    ('b0000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'task-admin-a@example.test', '', now(), '{"provider":"email","providers":["email"]}', '{"display_name":"Task Admin A"}'),
    ('b0000000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'task-admin-b@example.test', '', now(), '{"provider":"email","providers":["email"]}', '{"display_name":"Task Admin B"}'),
    ('b0000000-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'task-reader-no-perms@example.test', '', now(), '{"provider":"email","providers":["email"]}', '{"display_name":"Task Reader"}'),
    ('b0000000-0000-4000-8000-000000000004', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'task-assignee-active@example.test', '', now(), '{"provider":"email","providers":["email"]}', '{"display_name":"Active Assignee"}'),
    ('b0000000-0000-4000-8000-000000000005', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'task-assignee-inactive@example.test', '', now(), '{"provider":"email","providers":["email"]}', '{"display_name":"Inactive Assignee"}'),
    ('b0000000-0000-4000-8000-000000000006', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'task-platform-owner@example.test', '', now(), '{"provider":"email","providers":["email"]}', '{"display_name":"Platform Owner"}');

insert into public.roles (
    id, organization_id, scope, code, name, is_system_role, status
)
values
    ('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'organization', 'organization_admin', 'Test Admin A', true, 'active'),
    ('c0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000002', 'organization', 'organization_admin', 'Test Admin B', true, 'active'),
    ('c0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000001', 'organization', 'business_operator', 'Business Operator', false, 'active');

insert into public.organization_memberships (id, organization_id, user_profile_id, status)
select
    case up.auth_user_id
        when 'b0000000-0000-4000-8000-000000000001'::uuid then 'd0000000-0000-4000-8000-000000000001'::uuid
        when 'b0000000-0000-4000-8000-000000000002'::uuid then 'd0000000-0000-4000-8000-000000000002'::uuid
        when 'b0000000-0000-4000-8000-000000000003'::uuid then 'd0000000-0000-4000-8000-000000000003'::uuid
        when 'b0000000-0000-4000-8000-000000000004'::uuid then 'd0000000-0000-4000-8000-000000000004'::uuid
        else 'd0000000-0000-4000-8000-000000000005'::uuid
    end,
    case when up.auth_user_id = 'b0000000-0000-4000-8000-000000000002'::uuid
        then 'a0000000-0000-4000-8000-000000000002'::uuid
        else 'a0000000-0000-4000-8000-000000000001'::uuid
    end,
    up.id,
    case when up.auth_user_id = 'b0000000-0000-4000-8000-000000000005'::uuid
        then 'suspended'
        else 'active'
    end
from public.user_profiles up
where up.auth_user_id in (
    'b0000000-0000-4000-8000-000000000001',
    'b0000000-0000-4000-8000-000000000002',
    'b0000000-0000-4000-8000-000000000003',
    'b0000000-0000-4000-8000-000000000004',
    'b0000000-0000-4000-8000-000000000005'
);

insert into public.platform_role_assignments (user_profile_id, role_id)
select up.id, r.id
from public.user_profiles up
join public.roles r
  on r.code = 'platform_administrator'
 and r.scope = 'platform'
 and r.organization_id is null
 and r.status = 'active'
where up.auth_user_id = 'b0000000-0000-4000-8000-000000000006';

insert into public.membership_roles (membership_id, role_id, is_primary)
values
    ('d0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', true),
    ('d0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000002', true),
    ('d0000000-0000-4000-8000-000000000004', 'c0000000-0000-4000-8000-000000000003', true);

insert into public.role_permissions (role_id, permission_id)
select 'c0000000-0000-4000-8000-000000000001'::uuid, p.id
from public.permissions p
where p.code in ('core.workflows.manage', 'school.admission_requests.manage')
on conflict do nothing;

insert into public.role_permissions (role_id, permission_id)
select 'c0000000-0000-4000-8000-000000000002'::uuid, p.id
from public.permissions p
where p.code in ('core.workflows.manage', 'school.admission_requests.manage')
on conflict do nothing;

insert into public.role_permissions (role_id, permission_id)
select 'c0000000-0000-4000-8000-000000000003'::uuid, p.id
from public.permissions p
where p.code = 'core.tasks.read'
on conflict do nothing;

insert into public.organization_products (organization_id, product_definition_id, status)
select fixture.organization_id, pd.id, 'active'
from (values
    ('a0000000-0000-4000-8000-000000000001'::uuid, 'business_os'::text),
    ('a0000000-0000-4000-8000-000000000001'::uuid, 'school_os'::text),
    ('a0000000-0000-4000-8000-000000000002'::uuid, 'business_os'::text)
) as fixture(organization_id, product_code)
join public.product_definitions pd on pd.code = fixture.product_code;

insert into public.organization_product_modules (
    organization_product_id, product_module_id, status
)
select op.id, pm.id, 'active'
from public.organization_products op
join public.product_definitions pd on pd.id = op.product_definition_id
join public.product_modules pm on pm.product_definition_id = pd.id
join public.module_definitions md on md.id = pm.module_definition_id
where pd.code = 'business_os'
  and md.code = 'business_os_tasks_projects'
  and op.organization_id in (
      'a0000000-0000-4000-8000-000000000001',
      'a0000000-0000-4000-8000-000000000002'
  );

insert into public.organization_settings (organization_id)
values
    ('a0000000-0000-4000-8000-000000000001'),
    ('a0000000-0000-4000-8000-000000000002');

insert into public.tasks (organization_id, title, status, priority, origin_product_code)
values ('a0000000-0000-4000-8000-000000000001', 'Unclassified legacy fixture', 'open', 'normal', null);

insert into public.workflow_definitions (
    id, organization_id, code, name, status
)
values (
    'e0000000-0000-4000-8000-000000000001',
    'a0000000-0000-4000-8000-000000000001',
    'student_admission',
    'Release Test Admission',
    'active'
);

insert into public.workflow_states (
    id, organization_id, workflow_definition_id, code, name,
    sequence, is_initial, is_terminal
)
values
    ('e0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000001', 'admission_requested', 'Requested', 1, true, false),
    ('e0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000001', 'admission_review', 'Review', 2, false, false),
    ('e0000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000001', 'admission_approved', 'Approved', 3, false, true);

insert into public.workflow_transitions (
    id, organization_id, workflow_definition_id, from_state_id,
    to_state_id, code, name
)
values
    ('e0000000-0000-4000-8000-000000000005', 'a0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000003', 'start_review', 'Start review'),
    ('e0000000-0000-4000-8000-000000000006', 'a0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000003', 'e0000000-0000-4000-8000-000000000004', 'approve', 'Approve');

insert into public.workflow_transition_actions (
    id, organization_id, workflow_transition_id, code, name, action_type, status
)
values (
    'e0000000-0000-4000-8000-000000000007',
    'a0000000-0000-4000-8000-000000000001',
    'e0000000-0000-4000-8000-000000000005',
    'create_review_task',
    'Create review task',
    'task',
    'active'
);

insert into public.workflow_transition_task_actions (
    organization_id, workflow_transition_action_id, task_title_template,
    task_description_template, task_priority, due_after_minutes
)
values (
    'a0000000-0000-4000-8000-000000000001',
    'e0000000-0000-4000-8000-000000000007',
    'Review release-test admission',
    'Temporary PostgreSQL integration fixture.',
    'high',
    30
);

select set_config(
    'request.jwt.claim.sub',
    'b0000000-0000-4000-8000-000000000001',
    true
);

insert into public.academic_periods (
    id, organization_id, name, code, academic_year, period_number,
    start_date, end_date, status
)
values (
    'f0000000-0000-4000-8000-000000000001',
    'a0000000-0000-4000-8000-000000000001',
    'Release Test Period',
    'RELEASE-TEST',
    2026,
    1,
    date '2026-01-01',
    date '2026-12-31',
    'active'
);

insert into public.students (
    id, organization_id, student_id, full_name, status
)
values (
    'f0000000-0000-4000-8000-000000000002',
    'a0000000-0000-4000-8000-000000000001',
    'RELEASE-TEST-STUDENT',
    'Release Test Student',
    'active'
);

insert into public.school_fee_structures (
    id, organization_id, academic_period_id, fee_category, fee_item,
    amount, payment_frequency, status
)
values (
    'f0000000-0000-4000-8000-000000000003',
    'a0000000-0000-4000-8000-000000000001',
    'f0000000-0000-4000-8000-000000000001',
    'tuition',
    'Release Test Fee',
    1000,
    'per_term',
    'active'
);

insert into public.school_student_fee_accounts (
    id, organization_id, student_id, academic_period_id, fee_structure_id,
    gross_required_amount, due_date, status
)
values (
    'f0000000-0000-4000-8000-000000000004',
    'a0000000-0000-4000-8000-000000000001',
    'f0000000-0000-4000-8000-000000000002',
    'f0000000-0000-4000-8000-000000000001',
    'f0000000-0000-4000-8000-000000000003',
    1000,
    current_date - 1,
    'overdue'
);

select ok(
    exists (
        select 1
        from public.platform_events
        where organization_id = 'a0000000-0000-4000-8000-000000000001'
          and event_type = 'student_fee_account.overdue'
          and entity_type = 'student_fee_account'
          and entity_id = 'f0000000-0000-4000-8000-000000000004'
    ),
    'overdue fee account emits its platform event'
);
select set_config(
    'test.bursar_job',
    (
        select aj.id::text
        from public.automation_jobs aj
        join public.platform_events pe on pe.id = aj.platform_event_id
        join public.automation_rules ar on ar.id = aj.automation_rule_id
        where pe.organization_id = 'a0000000-0000-4000-8000-000000000001'
          and pe.event_type = 'student_fee_account.overdue'
          and pe.entity_type = 'student_fee_account'
          and pe.entity_id = 'f0000000-0000-4000-8000-000000000004'
          and ar.action_type = 'task.create'
          and ar.action_config ->> 'exception_type' = 'overdue'
        limit 1
    ),
    true
);
select ok(
    current_setting('test.bursar_job') is not null,
    'overdue fee event automatically enqueues its bursar task job'
);

select is(
    has_function_privilege(
        'authenticated',
        'public.current_user_can_access_task_product(uuid,text,text)',
        'EXECUTE'
    ),
    false,
    'clients cannot invoke the internal product-access helper directly'
);

select set_config(
    'test.active_assignee_profile',
    (
        select id::text
        from public.user_profiles
        where auth_user_id = 'b0000000-0000-4000-8000-000000000004'
    ),
    true
);
select set_config(
    'test.inactive_assignee_profile',
    (
        select id::text
        from public.user_profiles
        where auth_user_id = 'b0000000-0000-4000-8000-000000000005'
    ),
    true
);
select is(
    (
        select om.status
        from public.organization_memberships om
        where om.user_profile_id = current_setting('test.inactive_assignee_profile')::uuid
          and om.organization_id = 'a0000000-0000-4000-8000-000000000001'
    ),
    'suspended',
    'inactive assignee fixture is a suspended organization member'
);

select set_config('request.jwt.claim.sub', 'b0000000-0000-4000-8000-000000000001', true);
set local role authenticated;

select lives_ok(
    $$select set_config(
        'test.business_task',
        public.create_business_task_for_current_user(
            'a0000000-0000-4000-8000-000000000001',
            'Release test operational task',
            'Temporary integration fixture.',
            'urgent',
            current_setting('test.active_assignee_profile')::uuid,
            now() + interval '1 day'
        )::text,
        false
    )$$,
    'Business OS creates a task assigned to an active member'
);

select is(
    (select count(*) from public.get_business_tasks_for_current_user('a0000000-0000-4000-8000-000000000001')),
    1::bigint,
    'Business register returns only Business-origin tasks'
);
select is(
    (
        select assigned_to_user_id
        from public.get_business_tasks_for_current_user('a0000000-0000-4000-8000-000000000001')
        where id = current_setting('test.business_task')::uuid
    ),
    current_setting('test.active_assignee_profile')::uuid,
    'Business task is assigned to the active organization member'
);
select is(
    (select count(*) from public.get_school_tasks_for_current_user('a0000000-0000-4000-8000-000000000001')),
    0::bigint,
    'School register does not expose the Business-origin task'
);
select is(
    (select active_tasks || ':' || overdue_tasks || ':' || urgent_tasks || ':' || completed_tasks
     from public.get_business_task_summary_for_current_user('a0000000-0000-4000-8000-000000000001')),
    '1:0:1:0',
    'Business dashboard summary reports the created task accurately'
);

select lives_ok(
    $$select set_config(
        'test.unassigned_business_task',
        public.create_business_task_for_current_user(
            'a0000000-0000-4000-8000-000000000001',
            'Release test unassigned operational task',
            'Visible to authorized task managers only.',
            'normal',
            null,
            now() + interval '2 days'
        )::text,
        false
    )$$,
    'manager creates a separate unassigned task for employee-scope validation'
);
select is(
    (select count(*) from public.get_business_tasks_for_current_user('a0000000-0000-4000-8000-000000000001')),
    2::bigint,
    'manager retains organization-wide task visibility'
);

reset role;
select set_config('request.jwt.claim.sub', 'b0000000-0000-4000-8000-000000000004', true);
set local role authenticated;
select is(
    (
        select count(*)
        from public.get_business_tasks_for_current_user('a0000000-0000-4000-8000-000000000001')
        where id = current_setting('test.business_task')::uuid
          and assigned_to_user_id = current_setting('test.active_assignee_profile')::uuid
    ),
    1::bigint,
    'permissioned organization employee can read the task assigned to them'
);
select is(
    (
        select count(*)
        from public.get_business_tasks_for_current_user('a0000000-0000-4000-8000-000000000001')
        where id = current_setting('test.unassigned_business_task')::uuid
    ),
    0::bigint,
    'ordinary employee cannot read an unassigned organization task'
);
select is(
    (
        select active_tasks || ':' || overdue_tasks || ':' || urgent_tasks || ':' || completed_tasks
        from public.get_business_task_summary_for_current_user('a0000000-0000-4000-8000-000000000001')
    ),
    '1:0:1:0',
    'employee dashboard summary is limited to assigned tasks'
);
select is(
    (
        select active_tasks::text
        from public.get_business_task_summary_for_current_user('a0000000-0000-4000-8000-000000000001')
    ),
    (
        select count(*)::text
        from public.get_business_tasks_for_current_user('a0000000-0000-4000-8000-000000000001')
        where status in ('open', 'in_progress')
    ),
    'employee dashboard active count reconciles with the employee-scoped register'
);
select is(
    (
        select completed_tasks::text
        from public.get_business_task_summary_for_current_user('a0000000-0000-4000-8000-000000000001')
    ),
    (
        select count(*)::text
        from public.get_business_tasks_for_current_user('a0000000-0000-4000-8000-000000000001')
        where status = 'completed'
    ),
    'employee dashboard completed count reconciles with the employee-scoped register'
);
select is(
    public.get_current_platform_control_access(),
    false,
    'organization employee does not receive platform Control Centre access'
);
select lives_ok(
    $$select public.update_assigned_business_task_status_for_current_user(
        'a0000000-0000-4000-8000-000000000001',
        current_setting('test.business_task')::uuid,
        'in_progress'
    )$$,
    'read-only employee can update the status of their assigned task'
);
select throws_ok(
    $$select public.update_assigned_business_task_status_for_current_user(
        'a0000000-0000-4000-8000-000000000001',
        current_setting('test.unassigned_business_task')::uuid,
        'in_progress'
    )$$,
    '42501',
    'Task not found or not assigned to the current user',
    'employee cannot update an unassigned organization task'
);
reset role;
select set_config('request.jwt.claim.sub', 'b0000000-0000-4000-8000-000000000006', true);
set local role authenticated;
select is(
    public.get_current_platform_control_access(),
    true,
    'separately assigned platform owner receives Control Centre access'
);
reset role;
select set_config('request.jwt.claim.sub', 'b0000000-0000-4000-8000-000000000001', true);
set local role authenticated;
select throws_ok(
    $$select * from public.tasks$$,
    '42501',
    null,
    'direct authenticated task-table reads are denied'
);
select throws_ok(
    $$update public.tasks set title = 'forbidden' where id = current_setting('test.business_task')::uuid$$,
    '42501',
    null,
    'direct authenticated task-table updates are denied'
);
select throws_ok(
    $$insert into public.tasks (organization_id, title, status, priority, origin_product_code)
      values ('a0000000-0000-4000-8000-000000000001', 'Origin spoof attempt', 'open', 'normal', 'school_os')$$,
    '42501',
    null,
    'direct authenticated task inserts cannot spoof product origin'
);

select lives_ok(
    $$select public.update_business_task_for_current_user(
        'a0000000-0000-4000-8000-000000000001',
        current_setting('test.business_task')::uuid,
        'Release test operational task',
        'Temporary integration fixture.',
        'in_progress',
        'high',
        current_setting('test.active_assignee_profile')::uuid,
        now() + interval '1 day'
    )$$,
    'authorized Business OS update changes status and priority'
);
select is(
    (select status || ':' || priority from public.get_business_tasks_for_current_user('a0000000-0000-4000-8000-000000000001') where id = current_setting('test.business_task')::uuid),
    'in_progress:high',
    'Business task update persists'
);
select lives_ok(
    $$select public.update_business_task_for_current_user(
        'a0000000-0000-4000-8000-000000000001',
        current_setting('test.business_task')::uuid,
        'Release test operational task',
        'Temporary integration fixture.',
        'completed',
        'high',
        current_setting('test.active_assignee_profile')::uuid,
        now() + interval '1 day'
    )$$,
    'Business OS task can be completed'
);
select is(
    (select active_tasks || ':' || overdue_tasks || ':' || urgent_tasks || ':' || completed_tasks
     from public.get_business_task_summary_for_current_user('a0000000-0000-4000-8000-000000000001')),
    '1:0:0:1',
    'Business dashboard summary reflects task completion'
);
select lives_ok(
    $$select public.create_business_task_for_current_user(
        'a0000000-0000-4000-8000-000000000001',
        'Release test overdue operational task',
        'Used to reconcile overdue dashboard counts with the register.',
        'normal',
        null,
        now() - interval '1 day'
    )$$,
    'manager creates an overdue task for dashboard reconciliation'
);
select is(
    (select active_tasks::text
     from public.get_business_task_summary_for_current_user('a0000000-0000-4000-8000-000000000001')),
    (select count(*)::text
     from public.get_business_tasks_for_current_user('a0000000-0000-4000-8000-000000000001')
     where status in ('open', 'in_progress')),
    'dashboard active count reconciles with the product-scoped task register'
);
select is(
    (select completed_tasks::text
     from public.get_business_task_summary_for_current_user('a0000000-0000-4000-8000-000000000001')),
    (select count(*)::text
     from public.get_business_tasks_for_current_user('a0000000-0000-4000-8000-000000000001')
     where status = 'completed'),
    'dashboard completed count reconciles with the product-scoped task register'
);
select is(
    (select overdue_tasks::text
     from public.get_business_task_summary_for_current_user('a0000000-0000-4000-8000-000000000001')),
    (select count(*)::text
     from public.get_business_tasks_for_current_user('a0000000-0000-4000-8000-000000000001')
     where status in ('open', 'in_progress') and due_at < now()),
    'dashboard overdue count reconciles with the product-scoped task register'
);
select is(
    (select urgent_tasks::text
     from public.get_business_task_summary_for_current_user('a0000000-0000-4000-8000-000000000001')),
    (select count(*)::text
     from public.get_business_tasks_for_current_user('a0000000-0000-4000-8000-000000000001')
     where status in ('open', 'in_progress') and priority = 'urgent'),
    'dashboard urgent count reconciles with the product-scoped task register'
);

reset role;
select set_config(
    'test.business_completed_at',
    (select completed_at::text from public.tasks where id = current_setting('test.business_task')::uuid),
    true
);
select ok(current_setting('test.business_completed_at') <> '', 'completion timestamp is recorded');
select throws_ok(
    $$update public.tasks
      set origin_product_code = 'school_os'
      where id = current_setting('test.business_task')::uuid$$,
    '23514',
    null,
    'task origin is immutable even for trusted database-level updates'
);
select set_config('request.jwt.claim.sub', 'b0000000-0000-4000-8000-000000000001', true);
set local role authenticated;
select lives_ok(
    $$select public.update_business_task_for_current_user(
        'a0000000-0000-4000-8000-000000000001',
        current_setting('test.business_task')::uuid,
        'Release test operational task',
        'Temporary integration fixture.',
        'completed',
        'high',
        current_setting('test.active_assignee_profile')::uuid,
        now() + interval '1 day'
    )$$,
    're-saving a completed task is allowed'
);
select throws_ok(
    $$select public.update_business_task_for_current_user(
        'a0000000-0000-4000-8000-000000000001',
        current_setting('test.business_task')::uuid,
        'Release test operational task',
        'Temporary integration fixture.',
        'open',
        'high',
        current_setting('test.active_assignee_profile')::uuid,
        now() + interval '1 day'
    )$$,
    '23514',
    null,
    'invalid completed-to-open lifecycle transition is rejected'
);
select throws_ok(
    $$select public.create_business_task_for_current_user(
        'a0000000-0000-4000-8000-000000000001',
        'Inactive assignee test',
        null,
        'normal',
        current_setting('test.inactive_assignee_profile')::uuid,
        null
    )$$,
    'P0001',
    null,
    'inactive assignees are rejected'
);
select lives_ok(
    $$select set_config(
        'test.cancelled_task',
        public.create_business_task_for_current_user(
            'a0000000-0000-4000-8000-000000000001',
            'Release test cancellation task',
            null,
            'normal',
            null,
            null
        )::text,
        false
    )$$,
    'Business OS can create a task for cancellation'
);
select lives_ok(
    $$select public.update_business_task_for_current_user(
        'a0000000-0000-4000-8000-000000000001',
        current_setting('test.cancelled_task')::uuid,
        'Release test cancellation task',
        null,
        'cancelled',
        'normal',
        null,
        null
    )$$,
    'open Business task can be cancelled'
);
select is(
    (select completed_at from public.get_business_tasks_for_current_user('a0000000-0000-4000-8000-000000000001') where id = current_setting('test.cancelled_task')::uuid),
    null::timestamptz,
    'cancelled task has no completion timestamp'
);

reset role;
update public.organization_product_modules opm
set status = 'suspended'
from public.organization_products op
join public.product_definitions pd on pd.id = op.product_definition_id
join public.product_modules pm on pm.product_definition_id = pd.id
join public.module_definitions md on md.id = pm.module_definition_id
where opm.organization_product_id = op.id
  and opm.product_module_id = pm.id
  and op.organization_id = 'a0000000-0000-4000-8000-000000000001'
  and pd.code = 'business_os'
  and md.code = 'business_os_tasks_projects';

insert into public.organization_product_modules (
    organization_product_id, product_module_id, status
)
select op.id, pm.id, 'active'
from public.organization_products op
join public.product_definitions business on business.id = op.product_definition_id
join public.product_definitions school on school.code = 'school_os'
join public.product_modules pm on pm.product_definition_id = school.id
join public.module_definitions md on md.id = pm.module_definition_id
where op.organization_id = 'a0000000-0000-4000-8000-000000000001'
  and business.code = 'business_os'
  and md.status = 'active'
  and md.code <> 'business_os_tasks_projects'
limit 1;

select is(
    (select count(*) from public.organization_product_modules opm
     join public.organization_products op on op.id = opm.organization_product_id
     join public.product_definitions pd on pd.id = op.product_definition_id
     join public.product_modules pm on pm.id = opm.product_module_id
     where op.organization_id = 'a0000000-0000-4000-8000-000000000001'
       and pd.code = 'business_os'
       and pm.product_definition_id <> pd.id
       and opm.status = 'active'),
    1::bigint,
    'fixture contains a Business deployment with a mismatched product module'
);

select set_config('request.jwt.claim.sub', 'b0000000-0000-4000-8000-000000000001', true);
set local role authenticated;
select throws_ok(
    $$select public.create_business_task_for_current_user(
        'a0000000-0000-4000-8000-000000000001',
        'Mismatched module assignment',
        null,
        'normal',
        null,
        null
    )$$,
    'P0001',
    null,
    'Business task creation rejects a module assigned from another product'
);
reset role;
delete from public.organization_product_modules opm
using public.organization_products op, public.product_definitions pd,
      public.product_modules pm, public.module_definitions md
where opm.organization_product_id = op.id
  and opm.product_module_id = pm.id
  and pm.module_definition_id = md.id
  and op.product_definition_id = pd.id
  and op.organization_id = 'a0000000-0000-4000-8000-000000000001'
  and pd.code = 'business_os'
  and md.code <> 'business_os_tasks_projects';
update public.organization_product_modules opm
set status = 'active'
from public.organization_products op
join public.product_definitions pd on pd.id = op.product_definition_id
join public.product_modules pm on pm.product_definition_id = pd.id
join public.module_definitions md on md.id = pm.module_definition_id
where opm.organization_product_id = op.id
  and opm.product_module_id = pm.id
  and op.organization_id = 'a0000000-0000-4000-8000-000000000001'
  and pd.code = 'business_os'
  and md.code = 'business_os_tasks_projects';

select lives_ok(
    $$select set_config(
        'test.admission',
        admission_request_id::text || ':' || workflow_instance_id::text,
        false
    )
    from public.create_student_admission_with_workflow(
        'a0000000-0000-4000-8000-000000000001',
        'Release Test Applicant',
        'other'
    )$$,
    'School admission request and workflow are created'
);
select lives_ok(
    $$select * from public.execute_workflow_transition(
        'a0000000-0000-4000-8000-000000000001',
        split_part(current_setting('test.admission'), ':', 2)::uuid,
        'e0000000-0000-4000-8000-000000000005',
        '{}'::jsonb
    )$$,
    'admission workflow transition creates its configured School task'
);

reset role;
select set_config(
    'test.admission_task',
    (select task_id::text from public.workflow_task_links
     where workflow_instance_id = split_part(current_setting('test.admission'), ':', 2)::uuid),
    true
);
select is(
    (select origin_product_code from public.tasks where id = current_setting('test.admission_task')::uuid),
    'school_os',
    'admission-generated task is assigned School OS origin'
);
select set_config('request.jwt.claim.sub', 'b0000000-0000-4000-8000-000000000001', true);
set local role authenticated;
select lives_ok(
    $$select * from public.execute_workflow_transition(
        'a0000000-0000-4000-8000-000000000001',
        split_part(current_setting('test.admission'), ':', 2)::uuid,
        'e0000000-0000-4000-8000-000000000006',
        '{}'::jsonb
    )$$,
    'admission workflow can complete its terminal transition'
);
select lives_ok(
    $$select public.update_school_task_for_current_user(
        'a0000000-0000-4000-8000-000000000001',
        current_setting('test.admission_task')::uuid,
        'Review release-test admission',
        'Temporary PostgreSQL integration fixture.',
        'in_progress',
        'high',
        (select id from public.user_profiles where auth_user_id = 'b0000000-0000-4000-8000-000000000001'),
        now() + interval '30 minutes'
    )$$,
    'School-origin admission task can enter progress through its product RPC'
);
select lives_ok(
    $$select public.update_school_task_for_current_user(
        'a0000000-0000-4000-8000-000000000001',
        current_setting('test.admission_task')::uuid,
        'Review release-test admission',
        'Temporary integration fixture.',
        'completed',
        'high',
        (select id from public.user_profiles where auth_user_id = 'b0000000-0000-4000-8000-000000000001'),
        now() + interval '30 minutes'
    )$$,
    'School-origin admission task can be completed through its product RPC'
);
select is(
    (select count(*) from public.get_business_tasks_for_current_user('a0000000-0000-4000-8000-000000000001') where id = current_setting('test.admission_task')::uuid),
    0::bigint,
    'Business task register cannot read the admission task'
);
select is(
    (select count(*) from public.get_school_tasks_for_current_user('a0000000-0000-4000-8000-000000000001') where id = current_setting('test.admission_task')::uuid),
    1::bigint,
    'School task register can read its admission task'
);
select is(
    (select status from public.student_admission_requests where id = split_part(current_setting('test.admission'), ':', 1)::uuid),
    'approved',
    'terminal admission transition synchronizes request status'
);

reset role;
select lives_ok(
    $$select executed
    from public.execute_bursar_task_automation_job_internal(
        current_setting('test.bursar_job')::uuid
    )$$,
    'trusted bursar automation executor creates its task'
);
select is(
    (select aj.status from public.automation_jobs aj where aj.id = current_setting('test.bursar_job')::uuid),
    'completed',
    'bursar automation job completes after task creation'
);
select is(
    (select aj.last_error from public.automation_jobs aj where aj.id = current_setting('test.bursar_job')::uuid),
    null::text,
    'bursar automation job has no execution error'
);
select is(
    (
        select count(*)
        from public.tasks
        where organization_id = 'a0000000-0000-4000-8000-000000000001'
          and description like '%Fee account ID: f0000000-0000-4000-8000-000000000004%'
    ),
    1::bigint,
    'bursar automation creates exactly one fee-account task'
);
select set_config(
    'test.bursar_task',
    (select id::text from public.tasks
     where description like '%Fee account ID: f0000000-0000-4000-8000-000000000004%'),
    true
);
select is(
    (select origin_product_code from public.tasks where id = nullif(current_setting('test.bursar_task'), '')::uuid),
    'school_os',
    'bursar automation task receives School OS origin'
);
select set_config('request.jwt.claim.sub', 'b0000000-0000-4000-8000-000000000001', true);
set local role authenticated;
select lives_ok(
    $$select public.update_school_task_for_current_user(
        'a0000000-0000-4000-8000-000000000001',
        nullif(current_setting('test.bursar_task'), '')::uuid,
        (select title from public.get_school_tasks_for_current_user('a0000000-0000-4000-8000-000000000001') where id = nullif(current_setting('test.bursar_task'), '')::uuid),
        (select description from public.get_school_tasks_for_current_user('a0000000-0000-4000-8000-000000000001') where id = nullif(current_setting('test.bursar_task'), '')::uuid),
        'in_progress',
        'normal',
        null,
        null
    )$$,
    'bursar automation task can enter the normal School task lifecycle'
);
select lives_ok(
    $$select public.update_school_task_for_current_user(
        'a0000000-0000-4000-8000-000000000001',
        nullif(current_setting('test.bursar_task'), '')::uuid,
        (select title from public.get_school_tasks_for_current_user('a0000000-0000-4000-8000-000000000001') where id = nullif(current_setting('test.bursar_task'), '')::uuid),
        (select description from public.get_school_tasks_for_current_user('a0000000-0000-4000-8000-000000000001') where id = nullif(current_setting('test.bursar_task'), '')::uuid),
        'completed',
        'normal',
        null,
        null
    )$$,
    'bursar automation task can be completed through the School task RPC'
);

select is(
    (select count(*) from public.organization_settings where organization_id in ('a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002')),
    1::bigint,
    'authenticated settings SELECT is granted but remains organization-scoped by RLS'
);
select throws_ok(
    $$select * from public.get_business_tasks_for_current_user('a0000000-0000-4000-8000-000000000002')$$,
    '42501',
    null,
    'organization A member cannot read organization B tasks'
);

reset role;
select set_config('request.jwt.claim.sub', 'b0000000-0000-4000-8000-000000000003', true);
set local role authenticated;
select throws_ok(
    $$select * from public.get_business_tasks_for_current_user('a0000000-0000-4000-8000-000000000001')$$,
    '42501',
    null,
    'task read permission is required'
);
select throws_ok(
    $$select public.create_business_task_for_current_user(
        'a0000000-0000-4000-8000-000000000001',
        'Unauthorized fixture',
        null,
        'normal',
        null,
        null
    )$$,
    'P0001',
    null,
    'task manage permission is required'
);

reset role;
select set_config('request.jwt.claim.sub', 'b0000000-0000-4000-8000-000000000001', true);
set local role authenticated;
select is(
    (select count(*) from public.get_business_tasks_for_current_user('a0000000-0000-4000-8000-000000000001') where id = current_setting('test.business_task')::uuid),
    1::bigint,
    'Business-origin task remains available in the Business register'
);
select is(
    (select count(*) from public.get_school_tasks_for_current_user('a0000000-0000-4000-8000-000000000001') where id = current_setting('test.business_task')::uuid),
    0::bigint,
    'School register cannot read a Business-origin task'
);
select is(
    (select count(*) from public.get_business_tasks_for_current_user('a0000000-0000-4000-8000-000000000001') where origin_product_code is null),
    0::bigint,
    'unclassified legacy tasks are excluded from product registers'
);
select is(
    (select count(*) from public.get_school_tasks_for_current_user('a0000000-0000-4000-8000-000000000001') where origin_product_code is null),
    0::bigint,
    'unclassified legacy tasks are excluded from School registers too'
);
select is(
    (select count(*) from public.audit_events where entity_type = 'task' and entity_id = current_setting('test.business_task')::uuid and action in ('task.created', 'task.updated')),
    5::bigint,
    'employee and administrator task changes are retained in audit history'
);
select is(
    (select completed_at::text from public.get_business_tasks_for_current_user('a0000000-0000-4000-8000-000000000001') where id = current_setting('test.business_task')::uuid),
    current_setting('test.business_completed_at'),
    're-saving a completed task preserves its original completion time'
);

reset role;
select set_config('request.jwt.claim.sub', 'b0000000-0000-4000-8000-000000000002', true);
set local role authenticated;
select set_config(
    'test.other_org_task',
    public.create_business_task_for_current_user(
        'a0000000-0000-4000-8000-000000000002',
        'Organization B fixture',
        null,
        'normal',
        null,
        null
    )::text,
    false
);
reset role;
select set_config('request.jwt.claim.sub', 'b0000000-0000-4000-8000-000000000001', true);
set local role authenticated;
select throws_ok(
    $$select * from public.get_business_tasks_for_current_user('a0000000-0000-4000-8000-000000000002')$$,
    '42501',
    null,
    'cross-organization Business task read is rejected'
);
select throws_ok(
    $$select * from public.get_school_tasks_for_current_user('a0000000-0000-4000-8000-000000000002')$$,
    '42501',
    null,
    'cross-organization School task read is rejected'
);

reset role;
update public.organization_products op
set status = 'suspended'
from public.product_definitions pd
where pd.id = op.product_definition_id
  and pd.code = 'school_os'
  and op.organization_id = 'a0000000-0000-4000-8000-000000000001';
select set_config('request.jwt.claim.sub', 'b0000000-0000-4000-8000-000000000001', true);
set local role authenticated;
select throws_ok(
    $$select * from public.get_school_tasks_for_current_user('a0000000-0000-4000-8000-000000000001')$$,
    '42501',
    null,
    'disabled School deployment denies task access'
);

reset role;
update public.organization_products op
set status = 'suspended'
from public.product_definitions pd
where pd.id = op.product_definition_id
  and pd.code = 'business_os'
  and op.organization_id = 'a0000000-0000-4000-8000-000000000001';
select set_config('request.jwt.claim.sub', 'b0000000-0000-4000-8000-000000000001', true);
set local role authenticated;
select throws_ok(
    $$select * from public.get_business_task_summary_for_current_user('a0000000-0000-4000-8000-000000000001')$$,
    '42501',
    null,
    'disabled product deployment denies task access'
);

reset role;
select finish();
rollback;
