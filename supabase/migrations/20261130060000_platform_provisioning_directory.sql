begin;

-- Platform-wide provisioning directory for the control plane.
-- Organization and deployment rows are tenant-scoped by RLS, so the control
-- plane reads the platform view through a guarded definer function, the same
-- pattern as get_platform_product_deployment_summary.
create or replace function public.get_platform_provisioning_directory()
returns table (
    organization_id uuid,
    organization_name text,
    organization_slug text,
    organization_type text,
    organization_status text,
    deployments jsonb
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
        o.id,
        o.name,
        o.slug,
        o.organization_type,
        o.status,
        coalesce(
            jsonb_agg(
                jsonb_build_object(
                    'product_code', pd.code,
                    'product_name', pd.name,
                    'status', op.status
                )
                order by pd.code
            ) filter (where op.id is not null),
            '[]'::jsonb
        )
    from public.organizations o
    left join public.organization_products op
        on op.organization_id = o.id
    left join public.product_definitions pd
        on pd.id = op.product_definition_id
    group by o.id, o.name, o.slug, o.organization_type, o.status
    order by o.name;
end;
$$;

revoke all on function public.get_platform_provisioning_directory()
    from public, anon;
grant execute on function public.get_platform_provisioning_directory()
    to authenticated;

commit;
