import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

function read(path: string): string {
  return readFileSync(new URL(path, import.meta.url), "utf8");
}

const registerPage = read("../app/business/accounts/page.tsx");
const detailPage = read("../app/business/accounts/[accountId]/page.tsx");
const accountForm = read("../app/business/accounts/form.tsx");
const accountActions = read("../app/business/accounts/actions.ts");
const businessLayout = read("../app/business/layout.tsx");
const applicationsPage = read("../app/applications/page.tsx");
const taskPage = read("../app/control/tasks/page.tsx");
const taskForm = read("../app/control/tasks/form.tsx");
const taskActions = read("../app/control/tasks/actions.ts");
const documentsPage = read("../app/documents/page.tsx");
const authorization = read("../app/lib/auth/authorization.ts");

describe("connected business accounts presentation", () => {
  it("exposes a customer and supplier register with type, status and search filters", () => {
    expect(registerPage).toContain("get_business_accounts_for_current_user");
    expect(registerPage).toContain("Customers &amp; suppliers");
    expect(registerPage).toContain('name="type"');
    expect(registerPage).toContain('name="status"');
    expect(registerPage).toContain('name="q"');
    expect(registerPage).toContain("Account manager");
    expect(registerPage).toContain("Linked accounts only");
    expect(registerPage).toContain("details, notes and account management are restricted");
    expect(accountForm).toContain("Register Account");
    expect(accountForm).toContain("Contact email");
    expect(accountActions).toContain("business.accounts.manage");
  });

  it("renders account detail with linked work, audit history and manager editing", () => {
    expect(detailPage).toContain("get_business_account_for_current_user");
    expect(detailPage).toContain("Linked operational work");
    expect(detailPage).toContain("Account audit history");
    expect(detailPage).toContain("business_account.created");
    expect(detailPage).toContain("task.account_linked");
    expect(detailPage).toContain("AccountForm");
    expect(detailPage).toContain(
      "This account is not available",
    );
    expect(detailPage).toContain("assigned to you");
  });

  it("adds Customers & Suppliers navigation and sign-out to the Business OS shell", () => {
    expect(businessLayout).toContain("/business/accounts");
    expect(businessLayout).toContain("Customers &amp; Suppliers");
    expect(businessLayout).toContain("SignOutButton");
    expect(businessLayout).toContain("SAKATA TECHNOLOGIES");
    expect(businessLayout).toContain("SAKATA OPERATING SYSTEMS");
    expect(businessLayout).toContain("business.accounts.read");
  });

  it("offers optional account selection on Business OS tasks and identifies linked accounts", () => {
    expect(taskForm).toContain('name="business_account_id"');
    expect(taskForm).toContain("Customer or supplier");
    expect(taskForm).toContain("Not linked");
    expect(taskPage).toContain("get_business_accounts_for_current_user");
    expect(taskPage).toContain("businessAccountById");
    expect(taskPage).toContain("/business/accounts/${linkedAccount.id}");
    expect(taskActions).toContain(
      "set_business_task_account_for_current_user",
    );
    expect(taskActions).toContain("business_account_id");
  });

  it("presents the brand hierarchy and removes raw product codes from application cards", () => {
    expect(applicationsPage).toContain("SAKATA TECHNOLOGIES");
    expect(applicationsPage).toContain("SAKATA OPERATING SYSTEMS");
    expect(applicationsPage).toContain("Business operating system");
    expect(applicationsPage).toContain("School operating system");
    expect(applicationsPage).not.toContain("{application.product.code}");
    expect(applicationsPage).toContain("catalogue modules linked");
    expect(applicationsPage).toContain("catalogueModuleCount");
    expect(applicationsPage).toContain(
      "The School OS document register is a",
    );
  });

  it("explains permission redirects and provides sign-out", () => {
    expect(businessLayout).toContain("notice=business-unavailable");
    expect(businessLayout).toContain("notice=business-access");
    expect(authorization).toContain("notice=control-access");
    expect(applicationsPage).toContain("Your role does not include the task access");
    expect(applicationsPage).toContain("SignOutButton");
    expect(read("../app/components/sign-out-button.tsx")).toContain(
      'router.replace("/login")',
    );
  });

  it("renders a professional unavailable Documents state instead of crashing", () => {
    expect(documentsPage).toContain("Document register unavailable");
    expect(documentsPage).toContain("hasActiveProductDeployment");
    expect(documentsPage).toContain("SCHOOL OS CAPABILITY");
    expect(documentsPage).toContain(
      "It is not a Business OS document feature",
    );
    expect(documentsPage).not.toContain("requirePermission");
  });
});
