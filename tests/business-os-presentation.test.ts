import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const overview = readFileSync(
  new URL("../app/business/page.tsx", import.meta.url),
  "utf8",
);
const applicationsPage = readFileSync(
  new URL("../app/applications/page.tsx", import.meta.url),
  "utf8",
);
const businessLayout = readFileSync(
  new URL("../app/business/layout.tsx", import.meta.url),
  "utf8",
);
const presentation = readFileSync(
  new URL("../app/lib/products/business-os.ts", import.meta.url),
  "utf8",
);

describe("Business OS presentation", () => {
  it("separates live, partial and planned capability scope", () => {
    expect(presentation).toContain("BUSINESS_OS_LIVE_CAPABILITIES");
    expect(presentation).toContain("BUSINESS_OS_PARTIAL_CAPABILITIES");
    expect(presentation).toContain("BUSINESS_OS_PLANNED_CAPABILITIES");
    expect(presentation).toContain("Task register");
    expect(presentation).toContain("Tasks & projects");
    expect(presentation).toContain("Project records");
    expect(presentation).toContain("CRM");
    expect(presentation).toContain("Documents");
    expect(presentation).toContain("Organisation settings");
    expect(presentation).toContain("planned modules have no workspace surface");
  });

  it("presents the overview around workload, attention, activity and scope", () => {
    expect(overview).toContain("Needs attention");
    expect(overview).toContain("Task audit history");
    expect(overview).toContain("Workload by owner");
    expect(overview).toContain("What is live in this MVP");
    expect(overview).toContain("Assigned work only");
    expect(overview).toContain("Counts cover");
    expect(overview).toContain("Total equals open + in progress");
    expect(overview).toContain("Business OS task counts");
  });

  it("describes account link activity without exposing raw event names", () => {
    expect(overview).toContain("task.account_linked");
    expect(overview).toContain("task.account_unlinked");
    expect(overview).toContain("to a customer or supplier account");
    expect(overview).toContain("removed the account link from");
    expect(overview).toContain('auditPayloadString(event.metadata, "task_title")');
  });

  it("labels application scope truthfully instead of claiming active capabilities", () => {
    expect(applicationsPage).toContain("BUSINESS_OS_LIVE_CAPABILITIES");
    expect(applicationsPage).toContain("BUSINESS_OS_PARTIAL_CAPABILITIES");
    expect(applicationsPage).toContain("BUSINESS_OS_PLANNED_CAPABILITIES");
    expect(applicationsPage).toContain("Workspace live");
    expect(applicationsPage).toContain("catalogue modules linked");
    expect(applicationsPage).not.toContain("active capabilities");
    expect(applicationsPage).toContain(
      "Catalogue module counts describe product scope",
    );
  });

  it("does not nest the organisation switcher inside the page heading", () => {
    expect(applicationsPage).toContain("<OrganizationSwitcher />");
    expect(applicationsPage).not.toMatch(
      /<h1[\s\S]*?<OrganizationSwitcher[\s\S]*?<\/h1>/,
    );
  });

  it("exposes the capability scope from the Business OS navigation", () => {
    expect(businessLayout).toContain('href="/business#capabilities"');
    expect(businessLayout).toContain("Capabilities");
  });
});
