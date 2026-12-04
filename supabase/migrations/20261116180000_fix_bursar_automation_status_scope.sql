begin;

create or replace function public.execute_bursar_task_automation_job_internal(
    p_automation_job_id uuid
)
returns table (
    automation_job_id uuid,
    status text,
    notification_id uuid,
    delivery_id uuid,
    executed boolean
)
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
    v_job public.automation_jobs%rowtype;
    v_rule public.automation_rules%rowtype;
    v_event public.platform_events%rowtype;
    v_account public.school_student_fee_accounts%rowtype;

    v_student_name text;
    v_fee_item text;
    v_fee_category text;

    v_exception text;
    v_title text;
    v_description text;
    v_due_at timestamptz;

    v_task_id uuid;
begin
    select *
    into v_job
    from public.automation_jobs
    where public.automation_jobs.id = p_automation_job_id
    for update;

    if not found then
        raise exception 'Automation job not found.';
    end if;

    if v_job.status <> 'queued' or v_job.available_at > now() then
        return query
        select
            v_job.id,
            v_job.status,
            null::uuid,
            null::uuid,
            false;
        return;
    end if;

    update public.automation_jobs
    set
        status = 'running',
        attempt_count = attempt_count + 1,
        started_at = now(),
        last_error = null,
        updated_at = now()
    where public.automation_jobs.id = v_job.id
      and public.automation_jobs.status = 'queued';

    if not found then
        return query
        select
            v_job.id,
            'running'::text,
            null::uuid,
            null::uuid,
            false;
        return;
    end if;

    select *
    into v_rule
    from public.automation_rules
    where public.automation_rules.id = v_job.automation_rule_id
      and public.automation_rules.organization_id = v_job.organization_id
      and public.automation_rules.enabled = true;

    if not found then
        raise exception
            'Enabled automation rule for this job could not be resolved.';
    end if;

    if v_rule.action_type <> 'task.create' then
        raise exception
            'Bursar task executor received unsupported action type: %',
            v_rule.action_type;
    end if;

    select *
    into v_event
    from public.platform_events
    where public.platform_events.id = v_job.platform_event_id
      and public.platform_events.organization_id = v_job.organization_id;

    if not found then
        raise exception
            'Platform event for this automation job could not be resolved.';
    end if;

    if v_event.entity_type <> 'student_fee_account'
       or v_event.entity_id is null then
        raise exception
            'task.create requires a student_fee_account event.';
    end if;

    v_exception := nullif(
        trim(v_rule.action_config ->> 'exception_type'),
        ''
    );

    if v_exception not in ('overdue', 'no_deadline') then
        raise exception
            'Unsupported Bursar task exception type: %',
            v_exception;
    end if;

    select *
    into v_account
    from public.school_student_fee_accounts
    where public.school_student_fee_accounts.id = v_event.entity_id
      and public.school_student_fee_accounts.organization_id = v_job.organization_id;

    if not found then
        raise exception 'Bursar fee account could not be resolved.';
    end if;

    if v_account.balance_amount <= 0 then
        update public.automation_jobs
        set
            status = 'completed',
            completed_at = now(),
            updated_at = now()
        where public.automation_jobs.id = v_job.id;

        return query
        select
            v_job.id,
            'completed'::text,
            null::uuid,
            null::uuid,
            false;
        return;
    end if;

    if v_account.due_date is null then
        if v_exception <> 'no_deadline' then
            update public.automation_jobs
            set
                status = 'completed',
                completed_at = now(),
                updated_at = now()
            where public.automation_jobs.id = v_job.id;

            return query
            select
                v_job.id,
                'completed'::text,
                null::uuid,
                null::uuid,
                false;
            return;
        end if;

        v_title := 'Fee deadline review';
        v_due_at := null;

    elsif v_account.due_date < current_date then
        if v_exception <> 'overdue' then
            update public.automation_jobs
            set
                status = 'completed',
                completed_at = now(),
                updated_at = now()
            where public.automation_jobs.id = v_job.id;

            return query
            select
                v_job.id,
                'completed'::text,
                null::uuid,
                null::uuid,
                false;
            return;
        end if;

        v_title := 'Fee follow-up';
        v_due_at :=
            (
                v_account.due_date::timestamp
                at time zone 'UTC'
            )
            + interval '23 hours 59 minutes 59.999 seconds';

    else
        update public.automation_jobs
        set
            status = 'completed',
            completed_at = now(),
            updated_at = now()
        where public.automation_jobs.id = v_job.id;

        return query
        select
            v_job.id,
            'completed'::text,
            null::uuid,
            null::uuid,
            false;
        return;
    end if;

    perform pg_advisory_xact_lock(hashtext(v_account.id::text));

    select
        coalesce(s.full_name, 'Unknown student'),
        coalesce(fs.fee_item, 'Fee item'),
        coalesce(fs.fee_category, 'School Fees')
    into
        v_student_name,
        v_fee_item,
        v_fee_category
    from public.school_student_fee_accounts a
    left join public.students s
      on s.id = a.student_id
     and s.organization_id = a.organization_id
    left join public.school_fee_structures fs
      on fs.id = a.fee_structure_id
     and fs.organization_id = a.organization_id
    where a.id = v_account.id;

    v_description := concat(
        'Bursar operational follow-up required.',
        E'\nStudent: ', v_student_name,
        E'\nFee item: ', v_fee_item,
        E'\nFee category: ', v_fee_category,
        E'\nOutstanding balance: UGX ',
            v_account.balance_amount::text,
        E'\nException: ',
            case
                when v_exception = 'overdue'
                    then 'Overdue'
                else 'Deadline missing'
            end,
        E'\nNext action: ',
            case
                when v_exception = 'overdue'
                    then 'Follow up outstanding balance'
                else 'Set or review due date'
            end,
        E'\nFee account ID: ', v_account.id::text,
        E'\nOriginal due date: ',
            coalesce(v_account.due_date::text, 'Not set')
    );

    if exists (
        select 1
        from public.tasks t
        where t.organization_id = v_job.organization_id
          and t.status not in ('completed', 'cancelled')
          and t.description like
              '%' || ('Fee account ID: ' || v_account.id::text) || '%'
          and (
                (
                    v_exception = 'overdue'
                    and t.title like 'Fee follow-up%'
                )
                or
                (
                    v_exception = 'no_deadline'
                    and t.title like 'Fee deadline review%'
                )
          )
    ) then
        update public.automation_jobs
        set
            status = 'completed',
            completed_at = now(),
            updated_at = now()
        where public.automation_jobs.id = v_job.id;

        return query
        select
            v_job.id,
            'completed'::text,
            null::uuid,
            null::uuid,
            false;
        return;
    end if;

    v_task_id := public.create_task_internal(
        v_job.organization_id,
        v_title || ' — ' || v_student_name || ' — ' || v_fee_item,
        v_description,
        'normal',
        null,
        v_due_at
    );

    update public.automation_jobs
    set
        status = 'completed',
        completed_at = now(),
        updated_at = now()
    where public.automation_jobs.id = v_job.id;

    return query
    select
        v_job.id,
        'completed'::text,
        null::uuid,
        null::uuid,
        true;

exception
    when others then
        update public.automation_jobs
        set
            status = 'failed',
            failed_at = now(),
            completed_at = null,
            last_error = left(sqlerrm, 2000),
            updated_at = now()
        where public.automation_jobs.id = p_automation_job_id;

        return query
        select
            p_automation_job_id,
            'failed'::text,
            null::uuid,
            null::uuid,
            false;
end;
$function$;

revoke all on function public.execute_bursar_task_automation_job_internal(uuid)
from public, authenticated;

commit;
