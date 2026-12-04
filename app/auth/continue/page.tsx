import { createClient } from "@/app/lib/supabase/server";
import { getPlatformControlPlaneAccess } from "@/app/lib/auth/authorization";
import { getOrganizationContext } from "@/app/lib/auth/organization-context";
import ContinueRedirect from "./continue-redirect";

export default async function ContinueAfterAuthenticationPage() {
  const supabase = await createClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return <ContinueRedirect destination="/login" />;
  }

  await supabase.rpc("accept_organization_staff_invitation");

  const { data: profile, error: profileError } = await supabase
    .from("user_profiles")
    .select("id")
    .eq("auth_user_id", user.id)
    .eq("status", "active")
    .maybeSingle();

  if (profileError) {
    throw new Error(
      `Failed to resolve authenticated user profile: ${profileError.message}`
    );
  }

  if (!profile) {
    return <ContinueRedirect destination="/onboarding" />;
  }

  await getOrganizationContext();

  const destination = (await getPlatformControlPlaneAccess())
    ? "/control"
    : "/applications";

  return <ContinueRedirect destination={destination} />;
}


