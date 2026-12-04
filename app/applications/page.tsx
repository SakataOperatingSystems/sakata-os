import OrganizationSwitcher from "./organization-switcher";
import SignOutButton from "@/app/components/sign-out-button";
import ThemeToggle from "@/app/components/theme-toggle";
import Link from "next/link";
import {
  getCurrentPermissions,
  getPlatformControlPlaneAccess,
} from "@/app/lib/auth/authorization";
import { getOrganizationContext } from "@/app/lib/auth/organization-context";
import { createClient } from "@/app/lib/supabase/server";
import {
  BUSINESS_OS_LIVE_CAPABILITIES,
  BUSINESS_OS_PARTIAL_CAPABILITIES,
  BUSINESS_OS_PLANNED_CAPABILITIES,
  BUSINESS_OS_SUMMARY,
} from "@/app/lib/products/business-os";
import {
  getAvailableApplications,
  type OrganizationProductDeployment,
} from "./availability";

type SearchParams = Promise<{
  notice?: string | string[];
}>;

const ACCESS_NOTICES: Record<string, string> = {
  "business-unavailable":
    "Business OS is not actively deployed to this organisation, so its workspace is unavailable.",
  "business-access":
    "Your role does not include the task access required by the Business OS workspace. Ask an organisation administrator for the required permission.",
  "school-unavailable":
    "School OS is not actively deployed to this organisation, so its workspace is unavailable.",
  "control-access":
    "The control plane is restricted to users with platform administration access.",
};

function noticeMessage(value: string | string[] | undefined): string | null {
  const notice = typeof value === "string" ? value : "";
  return ACCESS_NOTICES[notice] ?? null;
}

export default async function ApplicationsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const { organization, profile } = await getOrganizationContext();
  const permissions = await getCurrentPermissions();
  const supabase = await createClient();
  const filters = await searchParams;
  const accessNotice = noticeMessage(filters.notice);

  const { data: organizationProducts, error: deploymentsError } =
    await supabase
      .from("organization_products")
      .select(
        `
          id,
          organization_id,
          status,
          product_definitions (
            id,
            code,
            name,
            description,
            status
          )
        `
      )
      .eq("organization_id", organization.id)
      .eq("status", "active")
      .order("created_at");

  if (deploymentsError) {
    throw new Error(
      `Failed to load applications for ${organization.name}: ${deploymentsError.message}`
    );
  }

  const deployments: OrganizationProductDeployment[] = (
    organizationProducts ?? []
  ).map((organizationProduct) => {
    const product = Array.isArray(organizationProduct.product_definitions)
      ? organizationProduct.product_definitions[0]
      : organizationProduct.product_definitions;

    return {
      id: organizationProduct.id,
      organization_id: organizationProduct.organization_id,
      status: organizationProduct.status,
      product: product
        ? {
            id: product.id,
            code: product.code,
            name: product.name,
            description: product.description,
            status: product.status,
          }
        : null,
    };
  });

  const availableApplications = getAvailableApplications(
    deployments,
    organization.id,
    permissions,
  );
  const deployedProductIds = availableApplications.map(
    (application) => application.id
  );
  const activeModuleCounts = new Map<string, number>();

  if (deployedProductIds.length > 0) {
    const { data: modules, error: modulesError } = await supabase
      .from("organization_product_modules")
      .select("organization_product_id")
      .in("organization_product_id", deployedProductIds)
      .eq("status", "active");

    if (modulesError) {
      throw new Error(
        `Failed to load application module links for ${organization.name}: ${modulesError.message}`
      );
    }

    for (const productModule of modules ?? []) {
      activeModuleCounts.set(
        productModule.organization_product_id,
        (activeModuleCounts.get(productModule.organization_product_id) ?? 0) + 1
      );
    }
  }

  const catalogueModuleCounts = new Map<string, number>();
  const deployedProductDefinitionIds = [
    ...new Set(availableApplications.map((application) => application.product.id)),
  ];

  if (deployedProductDefinitionIds.length > 0) {
    const { data: catalogueModules, error: catalogueError } = await supabase
      .from("product_modules")
      .select("product_definition_id")
      .in("product_definition_id", deployedProductDefinitionIds)
      .eq("status", "active");

    if (catalogueError) {
      throw new Error(
        `Failed to load catalogue module scope: ${catalogueError.message}`
      );
    }

    for (const productModule of catalogueModules ?? []) {
      catalogueModuleCounts.set(
        productModule.product_definition_id,
        (catalogueModuleCounts.get(productModule.product_definition_id) ?? 0) +
          1
      );
    }
  }

  const canAccessControlPlane = await getPlatformControlPlaneAccess();

  return (
    <main className="min-h-screen bg-slate-950 px-6 py-10 text-white">
      <div className="mx-auto max-w-7xl">
        <header className="mb-8">
          <p className="text-xs font-semibold uppercase tracking-[0.28em] text-slate-500">
            SAKATA TECHNOLOGIES
          </p>
          <p className="mt-2 text-xs font-semibold uppercase tracking-[0.22em] text-sky-300">
            SAKATA OPERATING SYSTEMS
          </p>
          <div className="mt-5 flex flex-col justify-between gap-6 md:flex-row md:items-end">
            <div>
              <h1 className="text-4xl font-bold tracking-tight md:text-5xl">
                My Applications
              </h1>
              <p className="mt-4 max-w-2xl text-base leading-7 text-slate-400">
                Open the operating applications deployed to your organisation.
                Application access depends on deployment, permissions and the
                capabilities that are actually implemented.
              </p>
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <ThemeToggle />
              <span className="pb-2 text-xs text-slate-500">
                Signed in as{" "}
                <span className="font-medium text-slate-300">
                  {profile.display_name}
                </span>
              </span>
              {canAccessControlPlane && (
                <Link
                  href="/control"
                  className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm font-semibold text-slate-200 transition hover:border-slate-500 hover:bg-slate-800"
                >
                  Control Plane
                </Link>
              )}
              <Link
                href="/preferences"
                className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm font-semibold text-slate-200 transition hover:border-slate-500 hover:bg-slate-800"
              >
                Preferences
              </Link>
              <SignOutButton />
            </div>
          </div>
        </header>

        {accessNotice && (
          <div
            role="status"
            className="mb-6 flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-5 py-4"
          >
            <p className="max-w-3xl text-sm leading-6 text-amber-100">
              {accessNotice}
            </p>
            <Link
              href="/applications"
              className="text-sm font-semibold text-amber-200 transition hover:text-amber-100"
            >
              Dismiss
            </Link>
          </div>
        )}

        <OrganizationSwitcher />

        {availableApplications.length > 0 ? (
          <section aria-label="Available applications">
            <div className="mb-5">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
                Deployed for your organisation
              </p>
              <h2 className="mt-2 text-2xl font-semibold">
                Available applications
              </h2>
              <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-400">
                Catalogue module counts describe product scope. Only
                capabilities marked live are implemented in the workspace
                today. Planned modules are not implemented.
              </p>
            </div>

            <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
              {availableApplications.map((application) => {
                const isBusinessOs =
                  application.product.code === "business_os";
                const moduleCount =
                  activeModuleCounts.get(application.id) ?? 0;
                const catalogueModuleCount =
                  catalogueModuleCounts.get(application.product.id) ?? 0;
                const moduleScope =
                  catalogueModuleCount > 0
                    ? `${moduleCount} of ${catalogueModuleCount} catalogue modules linked`
                    : `${moduleCount} catalogue ${
                        moduleCount === 1 ? "module" : "modules"
                      } linked`;

                return (
                  <article
                    key={application.id}
                    className="flex flex-col rounded-2xl border border-slate-800 bg-slate-900 p-6 transition hover:border-sky-500/30"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-sky-300">
                          {isBusinessOs
                            ? "Business operating system"
                            : application.product.code === "school_os"
                              ? "School operating system"
                              : "Operating application"}
                        </p>
                        <h3 className="mt-3 text-2xl font-semibold text-white">
                          {application.product.name}
                        </h3>
                      </div>
                      <span className="rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">
                        {isBusinessOs ? "Workspace live" : "Available"}
                      </span>
                    </div>

                    <p className="mt-4 text-sm leading-6 text-slate-400">
                      {isBusinessOs
                        ? BUSINESS_OS_SUMMARY
                        : application.product.description}
                    </p>

                    {isBusinessOs ? (
                      <div className="mt-5 flex-1 rounded-xl border border-slate-800 bg-slate-950/60 p-4">
                        <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
                          Live now
                        </p>
                        <ul className="mt-2 space-y-1">
                          {BUSINESS_OS_LIVE_CAPABILITIES.map((capability) => (
                            <li
                              key={capability.name}
                              className="text-sm text-slate-200"
                            >
                              {capability.name}
                            </li>
                          ))}
                        </ul>
                        <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-amber-300">
                          Partially available
                        </p>
                        <p className="mt-2 text-xs leading-5 text-slate-400">
                          {BUSINESS_OS_PARTIAL_CAPABILITIES.map(
                            (capability) => capability.name
                          ).join(" · ")}
                        </p>
                        <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-slate-400">
                          Planned
                        </p>
                        <p className="mt-2 text-xs leading-5 text-slate-500">
                          {BUSINESS_OS_PLANNED_CAPABILITIES.join(" · ")}
                        </p>
                        <p className="mt-4 border-t border-slate-800 pt-3 text-xs leading-5 text-slate-500">
                          {moduleScope}. Planned modules are not implemented
                          in this MVP. The School OS document register is a
                          separate capability and is not presented as Business
                          OS Documents.
                        </p>
                      </div>
                    ) : (
                      <div className="mt-5 flex-1 rounded-xl border border-slate-800 bg-slate-950/60 p-4">
                        <p className="text-sm text-slate-300">{moduleScope}</p>
                        <p className="mt-2 text-xs leading-5 text-slate-500">
                          Catalogue scope is registered. Implemented
                          capabilities may be narrower than the module count.
                        </p>
                      </div>
                    )}

                    <div className="mt-6 flex items-center justify-between border-t border-slate-800 pt-4">
                      <p className="text-xs text-slate-500">
                        Organisation-scoped access
                      </p>
                      <Link
                        href={application.href}
                        className="inline-flex items-center rounded-xl bg-sky-400 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-sky-300 focus:outline-none focus:ring-2 focus:ring-sky-300/50"
                      >
                        Open workspace
                        <span className="ml-2" aria-hidden="true">
                          -&gt;
                        </span>
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        ) : (
          <section className="rounded-2xl border border-slate-800 bg-slate-900 p-8">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
              No applications available
            </p>
            <h2 className="mt-2 text-2xl font-semibold text-white">
              Your organisation has no accessible applications yet
            </h2>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-400">
              Applications appear here when they are actively deployed to your
              organisation, you hold the entry permission and the product has
              an implemented customer workspace.
            </p>
          </section>
        )}
      </div>
    </main>
  );
}
