begin;

-- Keep the existing membership-only RLS policy as the boundary for settings.
grant select on public.organization_settings to authenticated;

-- The task-product helper is an implementation detail of the fixed-origin
-- SECURITY DEFINER RPCs and does not need to be callable by clients directly.
revoke all on function public.current_user_can_access_task_product(
    uuid, text, text
) from public, anon, authenticated;

comment on function public.current_user_can_access_task_product(
    uuid, text, text
) is
'Internal authorization helper for fixed-origin task RPCs. Authenticated clients must use the product-specific RPCs.';

commit;
