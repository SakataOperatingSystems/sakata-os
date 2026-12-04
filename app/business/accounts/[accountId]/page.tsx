import Link from "next/link";
import { hasPermission } from "@/app/lib/auth/authorization";
import { getOrganizationContext } from "@/app/lib/auth/organization-context";
import { createClient } from "@/app/lib/supabase/server";
import AccountForm from "../form";
import {
  ACCOUNT_STATUS_LABELS,
  ACCOUNT_TYPE_LABELS,
  type AccountStatus,
  type AccountType,
} from "../validation";

type BusinessAccount = {
  id: string;
  organization_id: string;
  account_type: AccountType;
  name: string;
  contact_name: string | null;
  contact_email: string | null;
  notes: string | null;
  status: AccountStatus;
  created_by_user_id: string | null;
  updated_by_user_id: string | null;
  created_at: string;
  updated_at: string;
};

type BusinessTask = {
  id: string;
  title: string;
  description: string | null;
  status: "open" | "in_progress" | "completed" | "cancelled";
  priority: "low" | "normal" | "high" | "urgent";
  assigned_to_user_id: string | null;
  due_at: string | null;
  completed_at: string | null;
  business_account_id: string | null;
  updated_at: string;
};

type OrganizationMember = {
  user_profile_id: string;
  display_name: string;
};

type AuditEvent = {
  id: string;
  action: string;
  actor_user_id: string | null;
  entity_id: string | null;
  previous_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
};

const statusLabels: Record<BusinessTask["status"], string> = {
  open: "Open",
  in_progress: "In progress",
  completed: "Completed",
  cancelled: "Cancelled",
};

const priorityLabels: Record<BusinessTask["priority"], string> = {
  low: "Low",
  normal: "Normal",
  high: "High",
  urgent: "Urgent",
};

const statusStyles: Record<BusinessTask["status"], string> = {
  open: "bg-slate-800 text-slate-300",
  in_progress: "bg-violet-500/10 text-violet-300",
  completed: "bg-emerald-500/10 text-emerald-300",
  cancelled: "bg-slate-800 text-slate-400",
};

const accountAuditLabels: Record<string, string> = {
  "business_account.created": "Account created",
  "business_account.updated": "Account updated",
  "task.created": "Task created with this account",
  "task.updated": "Task updated",
  "task.account_linked": "Task linked to this account",
  "task.account_unlinked": "Task unlinked from this account",
};

const fieldLabels: Record<string, string> = {
  name: "name",
  contact_name: "contact name",
  contact_email: "contact email",
  notes: "notes",
  status: "status",
};

function formatDateTime(value: string | null): string {
  if (!value) {
    return "Not set";
  }

  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : new Intl.DateTimeFormat("en-GB", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "UTC",
      }).format(date);
}

function timelineDetail(
  event: AuditEvent,
  taskTitle: string | null,
): string | null {
  if (event.action === "business_account.updated") {
    const changed = event.metadata?.changed_fields;
    if (Array.isArray(changed) && changed.length > 0) {
      return `Changed: ${changed
        .map((field) =>
          typeof field === "string" ? fieldLabels[field] ?? field : "",
        )
        .filter(Boolean)
        .join(", ")}`;
    }
  }

  if (event.action.startsWith("task.") && taskTitle) {
    return taskTitle;
  }

  return null;
}

export default async function BusinessAccountDetailPage({
  params,
}: {
  params: Promise<{ accountId: string }>;
}) {
  const { accountId } = await params;
  const canRead = await hasPermission("business.accounts.read");
  const canManage = await hasPermission("business.accounts.manage");

  if (!canRead) {
    return (
      <main className="min-h-screen bg-slate-950 px-6 py-10 text-white">
        <div className="mx-auto max-w-3xl rounded-2xl border border-slate-800 bg-slate-900 p-8">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
            Business Accounts
          </p>
          <h1 className="mt-2 text-2xl font-semibold">
            Account details are not available to your role
          </h1>
          <p className="mt-3 text-sm leading-6 text-slate-400">
            Your role does not include the Business OS account permission.
          </p>
          <Link
            href="/business"
            className="mt-6 inline-flex rounded-xl bg-violet-300 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-violet-200"
          >
            Return to Business OS
          </Link>
        </div>
      </main>
    );
  }

  const { organizationId, organization, profile } =
    await getOrganizationContext();
  const supabase = await createClient();

  const { data: accountData, error: accountError } = await supabase.rpc(
    "get_business_account_for_current_user",
    {
      p_organization_id: organizationId,
      p_account_id: accountId,
    },
  );

  if (accountError) {
    const accountUnavailable =
      accountError.code === "42501" || accountError.code === "22P02";

    if (accountUnavailable) {
      return (
        <main className="min-h-screen bg-slate-950 px-6 py-10 text-white">
          <div className="mx-auto max-w-3xl rounded-2xl border border-slate-800 bg-slate-900 p-8">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
              Business Accounts
            </p>
            <h1 className="mt-2 text-2xl font-semibold">
              This account is not available
            </h1>
            <p className="mt-3 text-sm leading-6 text-slate-400">
              The account may not exist in this organisation, or it may not be
              linked to work assigned to you.
            </p>
            <Link
              href="/business/accounts"
              className="mt-6 inline-flex rounded-xl bg-violet-300 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-violet-200"
            >
              Return to customers &amp; suppliers
            </Link>
          </div>
        </main>
      );
    }

    throw new Error(`Failed to load business account: ${accountError.message}`);
  }

  const account = ((accountData ?? []) as BusinessAccount[])[0] ?? null;

  if (!account) {
    return (
      <main className="min-h-screen bg-slate-950 px-6 py-10 text-white">
        <div className="mx-auto max-w-3xl rounded-2xl border border-slate-800 bg-slate-900 p-8">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
            Business Accounts
          </p>
          <h1 className="mt-2 text-2xl font-semibold">
            This account is not available
          </h1>
          <p className="mt-3 text-sm leading-6 text-slate-400">
            The account may not exist in this organisation, or it may not be
            linked to work assigned to you.
          </p>
          <Link
            href="/business/accounts"
            className="mt-6 inline-flex rounded-xl bg-violet-300 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-violet-200"
          >
            Return to customers &amp; suppliers
          </Link>
        </div>
      </main>
    );
  }

  const { data: taskData, error: tasksError } = await supabase.rpc(
    "get_business_tasks_for_current_user",
    {
      p_organization_id: organizationId,
      p_search: null,
      p_status: null,
      p_priority: null,
    },
  );

  if (tasksError) {
    throw new Error(`Failed to load linked work: ${tasksError.message}`);
  }

  const linkedTasks = ((taskData ?? []) as BusinessTask[]).filter(
    (task) => task.business_account_id === account.id,
  );

  const { data: memberRows, error: membersError } = await supabase
    .from("organization_memberships")
    .select("user_profile_id, user_profiles!inner(id, display_name)")
    .eq("organization_id", organizationId)
    .eq("status", "active")
    .eq("user_profiles.status", "active")
    .order("user_profiles(display_name)", { ascending: true });

  if (membersError) {
    throw new Error(
      `Failed to load organisation members: ${membersError.message}`,
    );
  }

  const members: OrganizationMember[] = (memberRows ?? [])
    .map((member) => {
      const memberProfile = Array.isArray(member.user_profiles)
        ? member.user_profiles[0]
        : member.user_profiles;

      return {
        user_profile_id: member.user_profile_id,
        display_name: memberProfile?.display_name ?? "",
      };
    })
    .filter((member) => member.display_name.length > 0);

  const memberById = new Map(
    members.map((member) => [member.user_profile_id, member.display_name]),
  );

  let auditEvents: AuditEvent[] = [];

  if (canManage) {
    const [accountEventsResult, taskEventsResult] = await Promise.all([
      supabase
        .from("audit_events")
        .select(
          "id, action, actor_user_id, entity_id, previous_data, new_data, metadata, created_at",
        )
        .eq("organization_id", organizationId)
        .eq("entity_type", "business_account")
        .eq("entity_id", account.id)
        .order("created_at", { ascending: false })
        .limit(20),
      supabase
        .from("audit_events")
        .select(
          "id, action, actor_user_id, entity_id, previous_data, new_data, metadata, created_at",
        )
        .eq("organization_id", organizationId)
        .eq("entity_type", "task")
        .contains("metadata", { business_account_id: account.id })
        .order("created_at", { ascending: false })
        .limit(20),
    ]);

    if (accountEventsResult.error || taskEventsResult.error) {
      throw new Error(
        `Failed to load account audit history: ${
          accountEventsResult.error?.message ??
          taskEventsResult.error?.message ??
          "Unknown error"
        }`,
      );
    }

    const eventsById = new Map<string, AuditEvent>();
    for (const event of [
      ...((accountEventsResult.data ?? []) as AuditEvent[]),
      ...((taskEventsResult.data ?? []) as AuditEvent[]),
    ]) {
      eventsById.set(event.id, event);
    }

    auditEvents = [...eventsById.values()]
      .sort((left, right) => right.created_at.localeCompare(left.created_at))
      .slice(0, 20);
  }

  return (
    <main className="min-h-screen bg-slate-950 px-6 py-10 text-white">
      <div className="mx-auto max-w-6xl">
        <nav
          aria-label="Breadcrumb"
          className="mb-6 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-slate-400"
        >
          <Link
            href="/business/accounts"
            className="transition hover:text-white"
          >
            Customers &amp; suppliers
          </Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page" className="text-slate-200">
            {account.name}
          </span>
        </nav>

        <header className="mb-8 flex flex-col justify-between gap-5 md:flex-row md:items-start">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-violet-300">
              {organization.name} ·{" "}
              {ACCOUNT_TYPE_LABELS[account.account_type]} account
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
                {account.name}
              </h1>
              <span
                className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                  account.account_type === "customer"
                    ? "bg-sky-500/10 text-sky-300"
                    : "bg-amber-500/10 text-amber-300"
                }`}
              >
                {ACCOUNT_TYPE_LABELS[account.account_type]}
              </span>
              <span
                className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                  account.status === "active"
                    ? "bg-emerald-500/10 text-emerald-300"
                    : "bg-slate-800 text-slate-400"
                }`}
              >
                {ACCOUNT_STATUS_LABELS[account.status]}
              </span>
            </div>
            <p className="mt-3 text-sm text-slate-500">
              Registered {formatDateTime(account.created_at)} · Updated{" "}
              {formatDateTime(account.updated_at)}
            </p>
          </div>

          <Link
            href="/business/tasks"
            className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm font-semibold text-slate-200 transition hover:border-violet-400 hover:text-violet-200"
          >
            Open task register
          </Link>
        </header>

        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_380px]">
          <div className="space-y-8">
            {canManage && (
              <section
                aria-labelledby="contact-heading"
                className="rounded-2xl border border-slate-800 bg-slate-900 p-6"
              >
                <h2 id="contact-heading" className="text-lg font-semibold">
                  Contact details
                </h2>
                {account.contact_name ||
                account.contact_email ||
                account.notes ? (
                  <div className="mt-4 space-y-4">
                    {(account.contact_name || account.contact_email) && (
                      <dl className="grid gap-4 sm:grid-cols-2">
                        <div>
                          <dt className="text-xs uppercase tracking-wider text-slate-500">
                            Contact name
                          </dt>
                          <dd className="mt-1 text-sm text-slate-200">
                            {account.contact_name ?? "Not recorded"}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs uppercase tracking-wider text-slate-500">
                            Contact email
                          </dt>
                          <dd className="mt-1 break-all text-sm text-slate-200">
                            {account.contact_email ?? "Not recorded"}
                          </dd>
                        </div>
                      </dl>
                    )}
                    {account.notes && (
                      <div>
                        <p className="text-xs uppercase tracking-wider text-slate-500">
                          Notes
                        </p>
                        <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-300">
                          {account.notes}
                        </p>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="mt-3 text-sm text-slate-500">
                    No contact details or notes have been recorded.
                  </p>
                )}
              </section>
            )}

            <section
              aria-labelledby="linked-work-heading"
              className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900"
            >
              <div className="border-b border-slate-800 px-6 py-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 id="linked-work-heading" className="text-lg font-semibold">
                      Linked operational work
                    </h2>
                    <p className="mt-1 text-sm text-slate-500">
                      {canManage
                        ? "All Business OS tasks linked to this account."
                        : "Business OS tasks linked to this account that are assigned to you."}
                    </p>
                  </div>
                  <span className="rounded-full bg-slate-800 px-3 py-1 text-xs font-semibold text-slate-300">
                    {linkedTasks.length}{" "}
                    {linkedTasks.length === 1 ? "task" : "tasks"}
                  </span>
                </div>
              </div>

              {linkedTasks.length === 0 ? (
                <p className="px-6 py-10 text-center text-sm text-slate-500">
                  {canManage
                    ? "No tasks are linked to this account yet. Select it when creating or editing a Business OS task."
                    : "No work assigned to you is linked to this account."}
                </p>
              ) : (
                <ul className="divide-y divide-slate-800">
                  {linkedTasks.map((task) => (
                    <li key={task.id} className="px-6 py-5">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              href={`/business/tasks#task-${task.id}`}
                              className="text-base font-semibold text-slate-100 transition hover:text-violet-200"
                            >
                              {task.title}
                            </Link>
                            <span
                              className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusStyles[task.status]}`}
                            >
                              {statusLabels[task.status]}
                            </span>
                            <span className="rounded-full bg-slate-800 px-2.5 py-1 text-xs font-semibold text-slate-300">
                              {priorityLabels[task.priority]}
                            </span>
                          </div>
                          <p className="mt-2 text-xs text-slate-500">
                            {task.assigned_to_user_id
                              ? memberById.get(task.assigned_to_user_id) ??
                                "Unresolved assignee"
                              : "Unassigned"}{" "}
                            · Due {formatDateTime(task.due_at)} · Updated{" "}
                            {formatDateTime(task.updated_at)}
                          </p>
                        </div>
                        <Link
                          href={`/business/tasks#task-${task.id}`}
                          className="text-sm font-semibold text-violet-300 transition hover:text-violet-200"
                        >
                          Open task
                        </Link>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {canManage && (
              <section
                aria-labelledby="account-audit-heading"
                className="rounded-2xl border border-slate-800 bg-slate-900 p-6"
              >
                <h2 id="account-audit-heading" className="text-lg font-semibold">
                  Account audit history
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Attributable account and linked task activity, newest first.
                </p>

                {auditEvents.length === 0 ? (
                  <p className="mt-6 text-sm text-slate-500">
                    No audit activity has been recorded for this account yet.
                  </p>
                ) : (
                  <ol className="mt-5 space-y-4">
                    {auditEvents.map((event) => {
                      const taskTitle =
                        typeof event.new_data?.title === "string"
                          ? event.new_data.title
                          : null;
                      const detail = timelineDetail(event, taskTitle);

                      return (
                        <li
                          key={event.id}
                          className="border-l border-slate-700 pl-4"
                        >
                          <p className="text-sm font-medium text-slate-200">
                            {accountAuditLabels[event.action] ?? event.action}
                          </p>
                          {detail && (
                            <p className="mt-1 text-sm text-slate-400">
                              {detail}
                            </p>
                          )}
                          <p className="mt-1 text-xs text-slate-500">
                            {event.actor_user_id
                              ? memberById.get(event.actor_user_id) ??
                                "Recorded user"
                              : "System"}{" "}
                            · {formatDateTime(event.created_at)}
                          </p>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </section>
            )}
          </div>

          {canManage && (
            <aside>
              <AccountForm account={account} />
              <p className="mt-3 px-1 text-xs leading-5 text-slate-500">
                Account type is fixed after registration. Status changes are
                audited and attributed to signed-in user {profile.display_name}.
              </p>
            </aside>
          )}
        </div>
      </div>
    </main>
  );
}
