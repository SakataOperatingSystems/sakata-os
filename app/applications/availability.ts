export type OrganizationProductDeployment = {
  id: string;
  organization_id: string;
  status: string;
  product: {
    id: string;
    code: string;
    name: string;
    description: string | null;
    status: string;
  } | null;
};

export type AvailableApplication = Omit<
  OrganizationProductDeployment,
  "product"
> & {
  product: NonNullable<OrganizationProductDeployment["product"]>;
  href: string;
};

type ApplicationEntryPoint = {
  href: string;
  permissions: string[];
};

const APPLICATION_ENTRY_POINTS: Record<
  string,
  ApplicationEntryPoint
> = {
  business_os: {
    href: "/business",
    permissions: ["core.tasks.read"],
  },
  school_os: {
    href: "/school",
    permissions: [
      "school.academic_periods.read",
      "school.assessments.read",
    ],
  },
};

export function getAvailableApplications(
  deployments: OrganizationProductDeployment[],
  organizationId: string,
  permissions: ReadonlySet<string>,
): AvailableApplication[] {
  return deployments.flatMap<AvailableApplication>((deployment) => {
    if (
      deployment.organization_id !== organizationId ||
      deployment.status !== "active" ||
      deployment.product?.status !== "active"
    ) {
      return [];
    }

    const entryPoint = APPLICATION_ENTRY_POINTS[deployment.product.code];
    if (
      !entryPoint ||
      !entryPoint.permissions.some((permission) => permissions.has(permission))
    ) {
      return [];
    }

    return [
      {
        ...deployment,
        product: deployment.product,
        href: entryPoint.href,
      },
    ];
  });
}
