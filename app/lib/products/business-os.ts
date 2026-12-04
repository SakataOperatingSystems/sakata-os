export const BUSINESS_OS_SUMMARY =
  "An organisation-scoped operational workspace for task ownership, priorities, deadlines, status flow, customer and supplier accounts, audit history and management visibility.";

export const BUSINESS_OS_SCOPE_NOTE =
  "The Business OS catalogue defines additional modules. Only the capabilities marked live are implemented in this MVP; planned modules have no workspace surface yet.";

export const BUSINESS_OS_LIVE_CAPABILITIES = [
  {
    name: "Operational overview",
    detail:
      "Organisation context, workload by owner, attention items and task activity in one view.",
  },
  {
    name: "Task register",
    detail:
      "Create and assign work, set priorities and deadlines, move status and retain an audit trail.",
  },
  {
    name: "Customers & suppliers",
    detail:
      "Register organisation-scoped customer and supplier accounts, link them to operational work and retain account and link history.",
  },
] as const;

export const BUSINESS_OS_PARTIAL_CAPABILITIES = [
  {
    name: "Tasks & projects",
    detail:
      "The task workflow is live. Project records and project-level reporting are not implemented.",
  },
  {
    name: "Executive dashboard",
    detail:
      "This overview is task-based. Cross-module executive metrics are not implemented.",
  },
] as const;

export const BUSINESS_OS_PLANNED_CAPABILITIES = [
  "CRM",
  "Approvals",
  "Documents",
  "Team directory",
  "Expenses",
  "Budgets",
  "Service requests",
  "Reports",
  "Notifications",
  "Organisation settings",
] as const;
