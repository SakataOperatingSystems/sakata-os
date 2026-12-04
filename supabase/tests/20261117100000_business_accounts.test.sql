begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions, auth, pg_temp;
select no_plan();

insert into public.organizations (id, name, slug, organization_type)
values
    ('aa000000-0000-4000-8000-000000000001', 'Accounts Test A', 'accounts-test-a', 'business'),
    ('aa000000-0000-4000-8000-000000000002', 'Accounts Test B', 'accounts-test-b', 'business');

insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data
)
values
    ('bb000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'accounts-manager-a@example.test', '', now(), '{"provider":"email","providers":["email"]}', '{"display_name":"Accounts Manager A"}'),
    ('bb000000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'accounts-employee-a@example.test', '', now(), '{"provider":"email","providers":["email"]}', '{"display_name":"Accounts Employee A"}'),
    ('bb000000-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'accounts-manager-b@example.test', '', now(), '{"provider":"email","providers":["email"]}', '{"display_name":"Accounts Manager B"}');

insert into public.roles (
    id, organization_id, scope, code, name, is_system_role, status
)
values
    ('cc000000-0000-4000-8000-000000000001', 'aa000000-0000-4000-8000-000000000001', 'organization', 'organization_admin', 'Accounts Admin A', true, 'active'),
    ('cc000000-0000-4000-8000-000000000002', 'aa000000-0000-4000-8000-000000000001', 'organization', 'business_employee', 'Accounts Employee', false, 'active'),
    ('cc000000-0000-4000-8000-000000000003', 'aa000000-0000-4000-8000-000000000002', 'organization', 'organization_admin', 'Accounts Admin B', true, 'active');

insert into public.organization_memberships (id, organization_id, user_profile_id, status)
select
    case up.auth_user_id
        when 'bb000000-0000-4000-8000-000000000001'::uuid then 'dd000000-0000-4000-8000-000000000001'::uuid
        when 'bb000000-0000-4000-8000-000000000002'::uuid then 'dd000000-0000-4000-8000-000000000002'::uuid
        else 'dd000000-0000-4000-8000-000000000003'::uuid
    end,
    case when up.auth_user_id = 'bb000000-0000-4000-8000-000000000003'::uuid
        then 'aa000000-0000-4000-8000-000000000002'::uuid
        else 'aa000000-0000-4000-8000-000000000001'::uuid
    end,
    up.id,
    'active'
from public.user_profiles up
where up.auth_user_id in (
    'bb000000-0000-4000-8000-000000000001',
    'bb000000-0000-4000-8000-000000000002',
    'bb000000-0000-4000-8000-000000000003'
);

insert into public.membership_roles (membership_id, role_id, is_primary)
values
    ('dd000000-0000-4000-8000-000000000001', 'cc000000-0000-4000-8000-000000000001', true),
    ('dd000000-0000-4000-8000-000000000002', 'cc000000-0000-4000-8000-000000000002', true),
    ('dd000000-0000-4000-8000-000000000003', 'cc000000-0000-4000-8000-000000000003', true);

insert into public.role_permissions (role_id, permission_id)
select 'cc000000-0000-4000-8000-000000000001'::uuid, p.id
from public.permissions p
where p.code in ('core.tasks.read', 'core.tasks.manage')
on conflict do nothing;

insert into public.role_permissions (role_id, permission_id)
select 'cc000000-0000-4000-8000-000000000002'::uuid, p.id
from public.permissions p
where p.code = 'core.tasks.read'
on conflict do nothing;

insert into public.role_permissions (role_id, permission_id)
select 'cc000000-0000-4000-8000-000000000003'::uuid, p.id
from public.permissions p
where p.code in ('core.tasks.read', 'core.tasks.manage')
on conflict do nothing;

select is(
    (
        select count(*)
        from public.role_permissions rp
        join public.permissions p on p.id = rp.permission_id
        where rp.role_id = 'cc000000-0000-4000-8000-000000000001'
          and p.code in ('business.accounts.read', 'business.accounts.manage')
    ),
    2::bigint,
    'task management role receives both dedicated account permissions'
);
select is(
    (
        select count(*)
        from public.role_permissions rp
        join public.permissions p on p.id = rp.permission_id
        where rp.role_id = 'cc000000-0000-4000-8000-000000000002'
          and p.code = 'business.accounts.read'
    ),
    1::bigint,
    'task read-only employee role receives account read permission'
);

insert into public.organization_products (organization_id, product_definition_id, status)
select fixture.organization_id, pd.id, 'active'
from (values
    ('aa000000-0000-4000-8000-000000000001'::uuid, 'business_os'::text),
    ('aa000000-0000-4000-8000-000000000002'::uuid, 'business_os'::text)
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
      'aa000000-0000-4000-8000-000000000001',
      'aa000000-0000-4000-8000-000000000002'
  );

insert into public.organization_settings (organization_id)
values
    ('aa000000-0000-4000-8000-000000000001'),
    ('aa000000-0000-4000-8000-000000000002');

select set_config(
    'test.manager_a_profile',
    (select id::text from public.user_profiles where auth_user_id = 'bb000000-0000-4000-8000-000000000001'),
    true
);
select set_config(
    'test.employee_a_profile',
    (select id::text from public.user_profiles where auth_user_id = 'bb000000-0000-4000-8000-000000000002'),
    true
);

select set_config('request.jwt.claim.sub', 'bb000000-0000-4000-8000-000000000001', true);
set local role authenticated;

select lives_ok(
    $$select set_config(
        'test.supplier_id',
        public.create_business_account_for_current_user(
            'aa000000-0000-4000-8000-000000000001',
            'supplier',
            'Fixture Supplier',
            'Sam Supplier',
            'sam@supplier.example',
            'Primary facilities supplier.'
        )::text,
        false
    )$$,
    'manager registers a supplier through the governed function'
);

select lives_ok(
    $$select set_config(
        'test.customer_id',
        public.create_business_account_for_current_user(
            'aa000000-0000-4000-8000-000000000001',
            'customer',
            'Fixture Customer',
            null,
            null,
            null
        )::text,
        false
    )$$,
    'manager registers a customer through the governed function'
);

select throws_ok(
    $$select public.create_business_account_for_current_user(
        'aa000000-0000-4000-8000-000000000001',
        'supplier',
        'fixture supplier',
        null,
        null,
        null
    )$$,
    '23505',
    'A supplier with this name already exists in the organization',
    'organization-scoped supplier names are case-insensitively unique'
);

select is(
    (
        select account_type
        from public.get_business_accounts_for_current_user(
            'aa000000-0000-4000-8000-000000000001',
            null,
            null,
            null
        )
        where id = current_setting('test.supplier_id')::uuid
          and account_type = 'supplier'
    ),
    'supplier',
    'manager can read the created supplier'
);
select is(
    (
        select count(*)
        from public.get_business_accounts_for_current_user(
            'aa000000-0000-4000-8000-000000000001',
            'customer',
            null,
            null
        )
    ),
    1::bigint,
    'customer filter separates customers from suppliers'
);
select is(
    (
        select count(*)
        from public.get_business_accounts_for_current_user(
            'aa000000-0000-4000-8000-000000000001',
            'supplier',
            null,
            null
        )
    ),
    1::bigint,
    'supplier filter separates suppliers from customers'
);

select lives_ok(
    $$select public.update_business_account_for_current_user(
        'aa000000-0000-4000-8000-000000000001',
        current_setting('test.supplier_id')::uuid,
        'Fixture Supplier',
        'Sam Supplier',
        'sam@supplier.example',
        'Updated facilities supplier notes.',
        'active'
    )$$,
    'manager updates supplier contact details and notes'
);
select is(
    (
        select notes
        from public.get_business_account_for_current_user(
            'aa000000-0000-4000-8000-000000000001',
            current_setting('test.supplier_id')::uuid
        )
    ),
    'Updated facilities supplier notes.',
    'manager reads the updated supplier record'
);
select is(
    (
        select updated_by_user_id
        from public.get_business_account_for_current_user(
            'aa000000-0000-4000-8000-000000000001',
            current_setting('test.supplier_id')::uuid
        )
    ),
    current_setting('test.manager_a_profile')::uuid,
    'account update is attributed to the manager profile'
);

select lives_ok(
    $$select set_config(
        'test.linked_task',
        public.create_business_task_for_current_user(
            'aa000000-0000-4000-8000-000000000001',
            'Deliver supplier onboarding',
            'Accounts MVP linked work fixture.',
            'high',
            current_setting('test.employee_a_profile')::uuid,
            now() + interval '2 days'
        )::text,
        false
    )$$,
    'manager creates Business OS work for the supplier workflow'
);

select lives_ok(
    $$select public.set_business_task_account_for_current_user(
        'aa000000-0000-4000-8000-000000000001',
        current_setting('test.linked_task')::uuid,
        current_setting('test.supplier_id')::uuid
    )$$,
    'manager links the operational task to the supplier'
);

select is(
    (
        select business_account_id
        from public.get_business_tasks_for_current_user(
            'aa000000-0000-4000-8000-000000000001'
        )
        where id = current_setting('test.linked_task')::uuid
    ),
    current_setting('test.supplier_id')::uuid,
    'linked task exposes the supplier reference to the manager'
);
select is(
    (
        select count(*)
        from public.get_business_accounts_for_current_user(
            'aa000000-0000-4000-8000-000000000001'
        )
    ),
    2::bigint,
    'manager retains full organization account visibility'
);

select lives_ok(
    $$select set_config(
        'test.unassigned_task',
        public.create_business_task_for_current_user(
            'aa000000-0000-4000-8000-000000000001',
            'Unassigned supplier audit task',
            'Temporary employee restriction fixture.',
            'normal',
            null,
            null
        )::text,
        false
    )$$,
    'manager creates a separate unassigned task'
);

reset role;
select set_config('request.jwt.claim.sub', 'bb000000-0000-4000-8000-000000000002', true);
set local role authenticated;

select is(
    (
        select count(*)
        from public.get_business_accounts_for_current_user(
            'aa000000-0000-4000-8000-000000000001'
        )
    ),
    1::bigint,
    'employee discovers only accounts linked to assigned tasks'
);
select is(
    (
        select id
        from public.get_business_accounts_for_current_user(
            'aa000000-0000-4000-8000-000000000001'
        )
    ),
    current_setting('test.supplier_id')::uuid,
    'employee sees the supplier linked to the assigned task'
);
select is(
    (
        select contact_name
        from public.get_business_accounts_for_current_user(
            'aa000000-0000-4000-8000-000000000001'
        )
        where id = current_setting('test.supplier_id')::uuid
    ),
    null::text,
    'employee list hides supplier contact name'
);
select is(
    (
        select notes
        from public.get_business_account_for_current_user(
            'aa000000-0000-4000-8000-000000000001',
            current_setting('test.supplier_id')::uuid
        )
    ),
    null::text,
    'employee detail hides supplier notes'
);
select is(
    (
        select count(*)
        from public.get_business_account_for_current_user(
            'aa000000-0000-4000-8000-000000000001',
            current_setting('test.customer_id')::uuid
        )
    ),
    0::bigint,
    'employee cannot discover an unrelated customer by identifier'
);

select throws_ok(
    $$select * from public.business_accounts$$,
    '42501',
    null,
    'direct authenticated account-table reads are denied'
);
select throws_ok(
    $$select public.create_business_account_for_current_user(
        'aa000000-0000-4000-8000-000000000001',
        'supplier',
        'Employee created supplier',
        null,
        null,
        null
    )$$,
    '42501',
    'Business account management access is required',
    'employee cannot create accounts'
);
select throws_ok(
    $$select public.update_business_account_for_current_user(
        'aa000000-0000-4000-8000-000000000001',
        current_setting('test.supplier_id')::uuid,
        'Employee renamed supplier',
        null,
        null,
        null,
        'active'
    )$$,
    '42501',
    'Business account management access is required',
    'employee cannot update accounts'
);
select throws_ok(
    $$select public.set_business_task_account_for_current_user(
        'aa000000-0000-4000-8000-000000000001',
        current_setting('test.linked_task')::uuid,
        current_setting('test.customer_id')::uuid
    )$$,
    '42501',
    'Business account management access is required',
    'employee cannot change task account links'
);

select lives_ok(
    $$select public.update_assigned_business_task_status_for_current_user(
        'aa000000-0000-4000-8000-000000000001',
        current_setting('test.linked_task')::uuid,
        'in_progress'
    )$$,
    'employee updates the status of the linked task assigned to them'
);
select throws_ok(
    $$select public.update_assigned_business_task_status_for_current_user(
        'aa000000-0000-4000-8000-000000000001',
        current_setting('test.unassigned_task')::uuid,
        'in_progress'
    )$$,
    '42501',
    'Task not found or not assigned to the current user',
    'employee still cannot update an unassigned task'
);

reset role;
select set_config('request.jwt.claim.sub', 'bb000000-0000-4000-8000-000000000001', true);
set local role authenticated;

select is(
    (
        select status
        from public.get_business_tasks_for_current_user(
            'aa000000-0000-4000-8000-000000000001'
        )
        where id = current_setting('test.linked_task')::uuid
    ),
    'in_progress',
    'manager sees the employee status update on the linked task'
);
select is(
    (
        select business_account_id
        from public.get_business_tasks_for_current_user(
            'aa000000-0000-4000-8000-000000000001'
        )
        where id = current_setting('test.linked_task')::uuid
    ),
    current_setting('test.supplier_id')::uuid,
    'employee status update preserves the account link'
);
select is(
    (
        select active_tasks || ':' || completed_tasks
        from public.get_business_task_summary_for_current_user(
            'aa000000-0000-4000-8000-000000000001'
        )
    ),
    '2:0',
    'business task summary remains reconciled after account workflow'
);

reset role;
select is(
    (
        select actor_user_id
        from public.audit_events
        where action = 'business_account.created'
          and entity_type = 'business_account'
          and entity_id = current_setting('test.supplier_id')::uuid
    ),
    current_setting('test.manager_a_profile')::uuid,
    'account creation audit event is attributed to the manager'
);
select is(
    (
        select previous_data->>'status'
        from public.audit_events
        where action = 'business_account.updated'
          and entity_type = 'business_account'
          and entity_id = current_setting('test.supplier_id')::uuid
    ),
    'active',
    'account update audit event records the previous state'
);
select ok(
    exists (
        select 1
        from public.audit_events
        where action = 'business_account.updated'
          and entity_type = 'business_account'
          and entity_id = current_setting('test.supplier_id')::uuid
          and metadata->'changed_fields' ? 'notes'
    ),
    'account update audit event records changed field names'
);
select ok(
    (
        select count(*) >= 1
        from public.audit_events
        where action = 'task.account_linked'
          and entity_type = 'task'
          and entity_id = current_setting('test.linked_task')::uuid
          and actor_user_id = current_setting('test.manager_a_profile')::uuid
          and metadata->>'business_account_id' = current_setting('test.supplier_id')
    ),
    'task account link audit event is attributed to the manager'
);
select ok(
    (
        select count(*) >= 1
        from public.audit_events
        where action = 'task.updated'
          and entity_type = 'task'
          and entity_id = current_setting('test.linked_task')::uuid
          and actor_user_id = current_setting('test.employee_a_profile')::uuid
          and new_data->>'status' = 'in_progress'
    ),
    'employee task update audit event is attributed to the employee'
);

reset role;
update public.tasks
set business_account_id = current_setting('test.supplier_id')::uuid
where id = current_setting('test.unassigned_task')::uuid;
select ok(
    (
        select business_account_id
        from public.tasks
        where id = current_setting('test.unassigned_task')::uuid
    ) = current_setting('test.supplier_id')::uuid,
    'same-organization direct link passes the tenant integrity trigger'
);

reset role;
select set_config('request.jwt.claim.sub', 'bb000000-0000-4000-8000-000000000003', true);
set local role authenticated;

select is(
    (
        select count(*)
        from public.get_business_accounts_for_current_user(
            'aa000000-0000-4000-8000-000000000002'
        )
    ),
    0::bigint,
    'manager of another organization sees no foreign accounts'
);
select is(
    (
        select count(*)
        from public.get_business_account_for_current_user(
            'aa000000-0000-4000-8000-000000000002',
            current_setting('test.supplier_id')::uuid
        )
    ),
    0::bigint,
    'manager of another organization cannot enumerate a foreign account'
);
select throws_ok(
    $$select public.update_business_account_for_current_user(
        'aa000000-0000-4000-8000-000000000002',
        current_setting('test.supplier_id')::uuid,
        'Foreign rename attempt',
        null,
        null,
        null,
        'active'
    )$$,
    '42501',
    'Business account was not found in this organization',
    'cross-organization account updates are denied'
);

select lives_ok(
    $$select set_config(
        'test.foreign_task',
        public.create_business_task_for_current_user(
            'aa000000-0000-4000-8000-000000000002',
            'Foreign organization task',
            'Cross-organization link denial fixture.',
            'normal',
            null,
            null
        )::text,
        false
    )$$,
    'manager B creates a task in their own organization'
);
select throws_ok(
    $$select public.set_business_task_account_for_current_user(
        'aa000000-0000-4000-8000-000000000002',
        current_setting('test.foreign_task')::uuid,
        current_setting('test.supplier_id')::uuid
    )$$,
    '23514',
    'The account must belong to the task organization',
    'governed task linkage denies cross-organization accounts'
);

reset role;
select throws_ok(
    $$update public.tasks
      set business_account_id = current_setting('test.supplier_id')::uuid
      where id = current_setting('test.foreign_task')::uuid$$,
    '23514',
    'The linked business account must belong to the task organization',
    'database trigger denies cross-organization task/account links'
);

select finish();
rollback;
