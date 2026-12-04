"use client";

import { useCallback, useEffect, useState } from "react";

type DirectoryDeployment = {
  product_code: string;
  product_name: string;
  status: string;
};

type DirectoryOrganization = {
  organization_id: string;
  organization_name: string;
  organization_slug: string;
  organization_type: string;
  organization_status: string;
  deployments: DirectoryDeployment[];
};

type ProvisioningPanelProps = {
  productCode: string | undefined;
  productName: string;
  onDeployed: () => void;
};

async function fetchProvisioningDirectory(): Promise<DirectoryOrganization[]> {
  const response = await fetch("/api/control/provisioning", {
    cache: "no-store",
  });
  const body = await response.json();

  if (!response.ok) {
    throw new Error(
      typeof body.error === "string" ? body.error : "Directory unavailable",
    );
  }

  return body.organizations as DirectoryOrganization[];
}

export function ProvisioningPanel({
  productCode,
  productName,
  onDeployed,
}: ProvisioningPanelProps) {
  const [organizations, setOrganizations] = useState<
    DirectoryOrganization[] | null
  >(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedOrganizationId, setSelectedOrganizationId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [resultMessage, setResultMessage] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const loadDirectory = useCallback(async () => {
    try {
      const directory = await fetchProvisioningDirectory();
      setLoadError(null);
      setOrganizations(directory);
    } catch (error) {
      setOrganizations(null);
      setLoadError(
        error instanceof Error ? error.message : "Directory unavailable",
      );
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    void fetchProvisioningDirectory()
      .then((directory) => {
        if (!cancelled) {
          setLoadError(null);
          setOrganizations(directory);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setOrganizations(null);
          setLoadError(
            error instanceof Error ? error.message : "Directory unavailable",
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const deployableOrganizations = (organizations ?? []).filter(
    (organization) =>
      !organization.deployments.some(
        (deployment) =>
          deployment.product_code === productCode &&
          deployment.status === "active",
      ),
  );

  async function handleDeploy() {
    if (!productCode || !selectedOrganizationId || submitting) return;

    setSubmitting(true);
    setSubmitError(null);
    setResultMessage(null);

    try {
      const response = await fetch("/api/control/provisioning", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organizationId: selectedOrganizationId,
          productCode,
        }),
      });
      const body = await response.json();

      if (!response.ok) {
        throw new Error(
          typeof body.error === "string" ? body.error : "Deployment failed",
        );
      }

      const result = body.result as {
        already_deployed?: boolean;
        active_module_count?: number;
      } | null;

      setResultMessage(
        result?.already_deployed
          ? `${productName} is already active for that organization.`
          : `${productName} deployed. ${result?.active_module_count ?? 0} modules activated; roles, permissions and an audit record were provisioned.`,
      );
      setSelectedOrganizationId("");
      onDeployed();
      await loadDirectory();
    } catch (error) {
      setSubmitError(
        error instanceof Error ? error.message : "Deployment failed",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mt-4 rounded-xl border border-violet-200 bg-violet-50/60 p-4">
      <div className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-violet-600">
        Tenant provisioning
      </div>
      <p className="mt-2 text-xs leading-5 text-slate-600">
        Deploy {productName} to an organization. Deployment activates all
        registry modules, provisions product roles and permissions, and writes
        an audit event. Only products with an implemented workspace can be
        deployed.
      </p>

      {loadError ? (
        <p className="mt-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          {loadError === "Platform control access required"
            ? "Platform control access is required to provision organizations."
            : `Provisioning directory unavailable: ${loadError}`}
        </p>
      ) : organizations === null ? (
        <p className="mt-3 text-xs text-slate-500">Loading organizations…</p>
      ) : (
        <>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <select
              aria-label="Select organization to provision"
              value={selectedOrganizationId}
              onChange={(event) =>
                setSelectedOrganizationId(event.target.value)
              }
              className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-violet-400 focus:ring-2 focus:ring-violet-100"
            >
              <option value="">Select organization…</option>
              {deployableOrganizations.map((organization) => (
                <option
                  key={organization.organization_id}
                  value={organization.organization_id}
                >
                  {organization.organization_name} (
                  {organization.organization_type})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleDeploy}
              disabled={!selectedOrganizationId || submitting}
              className="rounded-lg bg-slate-950 px-4 py-2 text-xs font-bold text-white transition hover:bg-violet-700 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              {submitting ? "Deploying…" : "Enable product"}
            </button>
          </div>
          {deployableOrganizations.length === 0 && (
            <p className="mt-2 text-xs text-slate-500">
              Every organization already has this product active.
            </p>
          )}
          {organizations.some((organization) =>
            organization.deployments.some(
              (deployment) =>
                deployment.product_code === productCode &&
                deployment.status === "active",
            ),
          ) && (
            <p className="mt-2 text-[11px] text-slate-500">
              Active for:{" "}
              {organizations
                .filter((organization) =>
                  organization.deployments.some(
                    (deployment) =>
                      deployment.product_code === productCode &&
                      deployment.status === "active",
                  ),
                )
                .map((organization) => organization.organization_name)
                .join(", ")}
            </p>
          )}
        </>
      )}

      {resultMessage && (
        <p className="mt-3 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
          {resultMessage}
        </p>
      )}
      {submitError && (
        <p className="mt-3 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-900">
          {submitError}
        </p>
      )}
    </div>
  );
}
