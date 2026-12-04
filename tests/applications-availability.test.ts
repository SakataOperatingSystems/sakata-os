import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { getAvailableApplications } from "../app/applications/availability";

const applicationsPage = readFileSync(
  new URL("../app/applications/page.tsx", import.meta.url),
  "utf8",
);

const businessDeployment = {
  id: "business-assignment",
  organization_id: "org-one",
  status: "active",
  product: {
    id: "business-definition",
    code: "business_os",
    name: "SAKATA Business OS",
    description: "Business operations",
    status: "active",
  },
};

describe("organization application availability", () => {
  it("shows a deployed application only when its required permission is present", () => {
    expect(
      getAvailableApplications(
        [businessDeployment],
        "org-one",
        new Set(["core.tasks.read"]),
      ),
    ).toMatchObject([{ id: "business-assignment", href: "/business" }]);
    expect(
      getAvailableApplications([businessDeployment], "org-one", new Set()),
    ).toEqual([]);
  });

  it("does not expose assignments belonging to another organization", () => {
    expect(
      getAvailableApplications(
        [businessDeployment],
        "org-two",
        new Set(["core.tasks.read"]),
      ),
    ).toEqual([]);
    expect(applicationsPage).toContain('.eq("organization_id", organization.id)');
  });

  it("hides suspended deployments and inactive product definitions", () => {
    const disabledDeployment = {
      ...businessDeployment,
      status: "suspended",
    };
    const inactiveProductDeployment = {
      ...businessDeployment,
      product: { ...businessDeployment.product, status: "archived" },
    };

    expect(
      getAvailableApplications(
        [disabledDeployment, inactiveProductDeployment],
        "org-one",
        new Set(["core.tasks.read"]),
      ),
    ).toEqual([]);
    expect(applicationsPage).toContain('.eq("status", "active")');
  });

  it("does not expose applications outside the supported routes", () => {
    expect(
      getAvailableApplications(
        [
          {
            ...businessDeployment,
            product: {
              ...businessDeployment.product,
              code: "commerce_os",
            },
          },
        ],
        "org-one",
        new Set(["core.tasks.read"]),
      ),
    ).toEqual([]);
  });

  it("preserves School OS visibility behind its existing read permission", () => {
    const schoolDeployment = {
      ...businessDeployment,
      id: "school-assignment",
      product: {
        ...businessDeployment.product,
        code: "school_os",
        name: "SAKATA Education OS",
      },
    };

    expect(
      getAvailableApplications(
        [schoolDeployment],
        "org-one",
        new Set(["school.academic_periods.read"]),
      ),
    ).toMatchObject([{ id: "school-assignment", href: "/school" }]);
  });

  it("allows assessment readers to enter Education OS without academic-period read access", () => {
    const educationDeployment = {
      ...businessDeployment,
      id: "education-assignment",
      product: {
        ...businessDeployment.product,
        code: "school_os",
        name: "SAKATA Education OS",
      },
    };

    expect(
      getAvailableApplications(
        [educationDeployment],
        "org-one",
        new Set(["school.assessments.read"]),
      ),
    ).toMatchObject([{ id: "education-assignment", href: "/school" }]);
  });
});
