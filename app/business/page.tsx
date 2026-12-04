import Link from "next/link";
import {
  hasPermission,
  requirePermission,
} from "@/app/lib/auth/authorization";
import { getOrganizationContext } from "@/app/lib/auth/organization-context";
import { createClient } from "@/app/lib/supabase/server";
import {
  getTaskExceptions,
  type TaskException,
  type TaskPriority,
  type TaskStatus,
} from "@/app/control/tasks/validation";
import {
  isActiveTaskStatus,
  isTaskOverdue,
  summarizeTasks,
} from "@/app/control/tasks/metrics";
import {
  BUSINESS_OS_LIVE_CAPABILITIES,
  BUSINESS_OS_PARTIAL_CAPABILITIES,
  BUSINESS_OS_PLANNED_CAPABILITIES,
  BUSINESS_OS_SCOPE_NOTE,
} from "@/app/lib/products/business-os";

type BusinessTask = {
  id: string;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  assigned_to_user_id: string | null;
  due_at: string | null;
  updated_at: string;
};

type OrganizationMember = {
  id: string;
  name: string;
};

type TaskAuditEvent = {
  id: string;
  action: string;
  actor_user_id: string | null;
  entity_id: string | null;
  previous_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
};

const priorityStyles: Record<TaskPriority, string> = {
  low: "text-slate-400",
  normal: "text-slate-300",
  high: "text-amber-200",
  urgent: "text-rose-200",
};

const priorityRank: Record<TaskPriority, number> = {
  low: 1,
  normal: 2,
  high: 3,
  urgent: 4,
};

const exceptionLabels: Record<TaskException, string> = {
  unassigned: "Unassigned",
  overdue: "Overdue",
  no_deadline: "No deadline",
};

const dateFormatter = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeZone: "UTC",
});

const dateTimeFormatter = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

function formatDate(value: string): string {
  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : dateFormatter.format(date);
}

function formatDateTime(value: string): string {
  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : dateTimeFormatter.format(date);
}

function formatStatus(value: string): string {
  if (value === "in_progress") {
    return "In progress";
  }

  return value.length > 0
    ? `${value.charAt(0).toUpperCase()}${value.slice(1)}`
    : value;
}

function auditPayloadString(
  payload: Record<string, unknown> | null,
  key: string,
): string | null {
  const value = payload?.[key];

  return typeof value === "string" ? value : null;
}

function describeAuditEvent(event: TaskAuditEvent): string {
  const title =
    auditPayloadString(event.new_data, "title") ??
    auditPayloadString(event.previous_data, "title") ??
    auditPayloadString(event.metadata, "task_title") ??
    "Task";

  if (event.action === "task.account_linked") {
    return `linked “${title}” to a customer or supplier account`;
  }

  if (event.action === "task.account_unlinked") {
    return `removed the account link from “${title}”`;
  }

  if (event.action === "task.created") {
    return `created “${title}”`;
  }

  if (event.action === "task.updated") {
    const previousStatus = auditPayloadString(event.previous_data, "status");
    const nextStatus = auditPayloadString(event.new_data, "status");

    if (
      previousStatus &&
      nextStatus &&
      previousStatus !== nextStatus
    ) {
      return `moved “${title}” from ${formatStatus(previousStatus)} to ${formatStatus(nextStatus)}`;
    }

    return `updated “${title}”`;
  }

  return `${event.action.replace(".", " ")} “${title}”`;
}

export default async function BusinessDashboard() {
  await requirePermission("core.tasks.read");
  const canManageTasks = await hasPermission("core.tasks.manage");

  const { organization, profile } = await getOrganizationContext();
  const supabase = await createClient();
  const [taskResult, memberResult] = await Promise.all([
    supabase.rpc("get_business_tasks_for_current_user", {
      p_organization_id: organization.id,
      p_search: null,
      p_status: null,
      p_priority: null,
    }),
    supabase
      .from("organization_memberships")
      .select("user_profile_id, user_profiles!inner(id, display_name)")
      .eq("organization_id", organization.id)
      .eq("status", "active")
      .eq("user_profiles.status", "active"),
  ]);

  if (taskResult.error) {
    throw new Error(
      `Failed to load Business OS tasks for ${organization.name}: ${taskResult.error.message}`,
    );
  }
  if (memberResult.error) {
    throw new Error(
      `Failed to load active organization members: ${memberResult.error.message}`,
    );
  }

  const tasks = (taskResult.data ?? []) as BusinessTask[];
  const members: OrganizationMember[] = (memberResult.data ?? [])
    .map((member) => {
      const memberProfile = Array.isArray(member.user_profiles)
        ? member.user_profiles[0]
        : member.user_profiles;

      return {
        id: member.user_profile_id,
        name: memberProfile?.display_name ?? "",
      };
    })
    .filter((member) => member.name.length > 0);

  const membersById = new Map(
    members.map((member) => [member.id, member.name]),
  );

  const taskIds = tasks.map((task) => task.id);
  let auditEvents: TaskAuditEvent[] = [];

  if (taskIds.length > 0) {
    const { data: auditRows, error: auditError } = await supabase
      .from("audit_events")
      .select(
        "id, action, actor_user_id, entity_id, previous_data, new_data, metadata, created_at",
      )
      .eq("organization_id", organization.id)
      .eq("entity_type", "task")
      .in("entity_id", taskIds)
      .order("created_at", { ascending: false })
      .limit(8);

    if (auditError) {
      throw new Error(
        `Failed to load Business OS task activity: ${auditError.message}`,
      );
    }

    auditEvents = (auditRows ?? []) as TaskAuditEvent[];
  }

  const now = new Date();
  const taskMetrics = summarizeTasks(tasks, now);
  const activeTasks = tasks.filter((task) =>
    isActiveTaskStatus(task.status),
  );
  const unassignedActive = activeTasks.filter(
    (task) => !task.assigned_to_user_id,
  ).length;

  const allAttentionTasks = tasks
    .filter(
      (task) =>
        getTaskExceptions(
          task.status,
          task.assigned_to_user_id,
          task.due_at,
          now,
        ).length > 0,
    )
    .sort((left, right) => {
      const overdueDelta =
        Number(isTaskOverdue(right.due_at, now)) -
        Number(isTaskOverdue(left.due_at, now));

      if (overdueDelta !== 0) {
        return overdueDelta;
      }

      const priorityDelta =
        priorityRank[right.priority] - priorityRank[left.priority];

      if (priorityDelta !== 0) {
        return priorityDelta;
      }

      if (left.due_at && right.due_at) {
        return left.due_at.localeCompare(right.due_at);
      }
      if (left.due_at) {
        return -1;
      }
      if (right.due_at) {
        return 1;
      }

      return right.updated_at.localeCompare(left.updated_at);
    });
  const attentionCount = allAttentionTasks.length;
  const attentionTasks = allAttentionTasks.slice(0, 5);

  const workload = members
    .map((member) => {
      const assignedTasks = activeTasks.filter(
        (task) => task.assigned_to_user_id === member.id,
      );

      return {
        ...member,
        active: assignedTasks.length,
        overdue: assignedTasks.filter((task) =>
          isTaskOverdue(task.due_at, now),
        ).length,
      };
    })
    .sort(
      (left, right) =>
        right.active - left.active || left.name.localeCompare(right.name),
    );
  const visibleWorkload = workload.slice(0, 6);
  const recentActivity = auditEvents.slice(0, 6);

  const scopeLabel = canManageTasks
    ? "all Business OS tasks in this organisation"
    : "tasks assigned to you";
  const accessLabel = canManageTasks
    ? "Task manager"
    : "Task contributor";

  const metrics = [
    {
      label: "Total tasks",
      value: taskMetrics.total,
      detail: "All statuses in scope",
      accent: "text-white",
    },
    {
      label: "Open",
      value: taskMetrics.open,
      detail: "Ready to begin",
      accent: "text-sky-200",
    },
    {
      label: "In progress",
      value: taskMetrics.inProgress,
      detail: "Currently being worked",
      accent: "text-violet-200",
    },
    {
      label: "Overdue",
      value: taskMetrics.overdue,
      detail: "Active work past deadline",
      accent: "text-amber-200",
    },
    {
      label: "Urgent",
      value: taskMetrics.urgent,
      detail: "Active urgent priority",
      accent: "text-rose-200",
    },
    {
      label: "Completed",
      value: taskMetrics.completed,
      detail: "Completed to date",
      accent: "text-emerald-200",
    },
    {
      label: "Cancelled",
      value: taskMetrics.cancelled,
      detail: "Closed without completion",
      accent: "text-slate-300",
    },
  ];

  return (
    <div className="mx-auto max-w-7xl px-5 py-8 sm:px-6 sm:py-10">
      <section className="overflow-hidden rounded-3xl border border-violet-400/20 bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-violet-800/35 via-slate-900 to-slate-950 p-6 sm:p-9">
        <div className="flex flex-col justify-between gap-8 lg:flex-row lg:items-end">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-violet-300">
              SAKATA Business OS · Operational workspace
            </p>
            <h1 className="mt-4 text-3xl font-bold tracking-tight text-white sm:text-5xl">
              Every operational task, clearly owned.
            </h1>
            <p className="mt-4 max-w-2xl text-sm leading-7 text-slate-300 sm:text-base">
              A management view of task workload, priorities, deadlines and
              execution for{" "}
              <span className="font-semibold text-white">
                {organization.name}
              </span>
              . Managers assign work across the organisation; employees see and
              update only the tasks assigned to them.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              href={
                canManageTasks
                  ? "/business/tasks#new-task"
                  : "/business/tasks"
              }
              className="inline-flex items-center justify-center rounded-xl bg-violet-300 px-5 py-3 text-sm font-bold text-slate-950 transition hover:bg-violet-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-200"
            >
              {canManageTasks ? "Create operational work" : "Open my tasks"}
              {canManageTasks && (
                <span className="ml-2" aria-hidden="true">+</span>
              )}
            </Link>
            <Link
              href={canManageTasks ? "/business/tasks" : "/applications"}
              className="inline-flex items-center justify-center rounded-xl border border-slate-600 bg-slate-900/70 px-5 py-3 text-sm font-semibold text-slate-100 transition hover:border-violet-300/60 hover:bg-slate-800"
            >
              {canManageTasks ? "Task register" : "All applications"}
            </Link>
          </div>
        </div>
        <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-white/10 pt-5 text-sm text-slate-400">
          <span>
            Active organisation{" "}
            <span className="font-medium text-slate-200">
              {organization.name}
            </span>
          </span>
          <span>
            Signed in as{" "}
            <span className="font-medium text-slate-200">
              {profile.display_name}
            </span>
            <span className="text-slate-500"> · {accessLabel}</span>
          </span>
          <span>
            {members.length}{" "}
            {members.length === 1 ? "active member" : "active members"}
          </span>
          <Link
            href="/applications"
            className="font-medium text-violet-200 transition hover:text-white"
          >
            All applications
            <span className="ml-1" aria-hidden="true">→</span>
          </Link>
        </div>
      </section>

      <section
        aria-label="Business OS task counts"
        aria-describedby="task-count-scope"
        className="mt-6"
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
          {metrics.map((metric) => (
            <article
              key={metric.label}
              className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5"
            >
              <p className="text-sm font-medium text-slate-400">
                {metric.label}
              </p>
              <p
                className={`mt-3 text-3xl font-bold tabular-nums ${metric.accent}`}
              >
                {metric.value}
              </p>
              <p className="mt-2 text-xs text-slate-500">{metric.detail}</p>
            </article>
          ))}
        </div>
        <p
          id="task-count-scope"
          className="mt-3 text-xs leading-5 text-slate-500"
        >
          Counts cover {scopeLabel} and are derived from the same product-scoped
          task register. Total equals open + in progress + completed +
          cancelled; overdue and urgent count active work only.
        </p>
      </section>

      <section className="mt-7 grid gap-5 lg:grid-cols-[1.05fr_0.95fr]">
        <article className="rounded-2xl border border-slate-800 bg-slate-900/80">
          <div className="flex items-start justify-between gap-4 border-b border-slate-800 px-5 py-5 sm:px-6">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-amber-200">
                Needs attention
              </p>
              <h2 className="mt-2 text-xl font-semibold text-white">
                Keep work moving
              </h2>
            </div>
            <span className="rounded-full bg-slate-800 px-3 py-1 text-xs font-semibold text-slate-300">
              {attentionCount}
            </span>
          </div>
          {attentionTasks.length > 0 ? (
            <ul className="divide-y divide-slate-800">
              {attentionTasks.map((task) => {
                const exceptions = getTaskExceptions(
                  task.status,
                  task.assigned_to_user_id,
                  task.due_at,
                  now,
                );

                return (
                  <li key={task.id} className="px-5 py-4 sm:px-6">
                    <Link
                      href={`/business/tasks#task-${task.id}`}
                      className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center"
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-medium text-slate-100">
                          {task.title}
                        </span>
                        <span className="mt-1 block text-xs text-slate-500">
                          {task.assigned_to_user_id
                            ? `Assigned to ${membersById.get(task.assigned_to_user_id) ?? "an organisation member"}`
                            : "No owner assigned"}
                          {task.due_at
                            ? ` · Due ${formatDate(task.due_at)}`
                            : ""}
                        </span>
                      </span>
                      <span className="flex shrink-0 flex-wrap items-center gap-2">
                        <span
                          className={`text-xs font-semibold ${priorityStyles[task.priority]}`}
                        >
                          {task.priority}
                        </span>
                        {exceptions.map((exception) => (
                          <span
                            key={exception}
                            className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                              exception === "overdue"
                                ? "bg-rose-400/10 text-rose-200"
                                : "bg-amber-400/10 text-amber-200"
                            }`}
                          >
                            {exceptionLabels[exception]}
                          </span>
                        ))}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="px-6 py-10 text-center">
              <p className="font-medium text-slate-200">
                {tasks.length === 0
                  ? "No operational work yet"
                  : "Nothing needs attention"}
              </p>
              <p className="mt-2 text-sm text-slate-500">
                {tasks.length === 0
                  ? "Create the first task to start the organisation’s operational register."
                  : "Active tasks are assigned and their deadlines are on track."}
              </p>
            </div>
          )}
          <div className="border-t border-slate-800 px-5 py-4 sm:px-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Link
                href="/business/tasks"
                className="text-sm font-semibold text-violet-200 hover:text-white"
              >
                Review all tasks <span aria-hidden="true">→</span>
              </Link>
              {attentionCount > attentionTasks.length && (
                <span className="text-xs text-slate-500">
                  Showing 5 of {attentionCount} tasks needing attention
                </span>
              )}
            </div>
          </div>
        </article>

        <article className="rounded-2xl border border-slate-800 bg-slate-900/80">
          <div className="border-b border-slate-800 px-5 py-5 sm:px-6">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-violet-200">
              Recent activity
            </p>
            <h2 className="mt-2 text-xl font-semibold text-white">
              Task audit history
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Task creation, status and account-link changes recorded for the
              work you can access.
            </p>
          </div>
          {recentActivity.length > 0 ? (
            <ul className="divide-y divide-slate-800">
              {recentActivity.map((event) => {
                const actor = event.actor_user_id
                  ? membersById.get(event.actor_user_id) ?? "Team member"
                  : "System";
                const href = event.entity_id
                  ? `/business/tasks#task-${event.entity_id}`
                  : "/business/tasks";

                return (
                  <li key={event.id} className="px-5 py-4 sm:px-6">
                    <Link href={href} className="block group">
                      <p className="text-sm leading-6 text-slate-300">
                        <span className="font-semibold text-slate-100">
                          {actor}
                        </span>{" "}
                        {describeAuditEvent(event)}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {formatDateTime(event.created_at)}
                      </p>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="px-6 py-10 text-center">
              <p className="font-medium text-slate-200">
                No task activity recorded
              </p>
              <p className="mt-2 text-sm text-slate-500">
                {tasks.length === 0
                  ? "Create the first task and its creation event will appear here."
                  : "The organisation audit trail has no recorded events for these tasks yet."}
              </p>
            </div>
          )}
          <div className="border-t border-slate-800 px-5 py-4 sm:px-6">
            <Link
              href={
                canManageTasks
                  ? "/business/tasks#new-task"
                  : "/business/tasks"
              }
              className="text-sm font-semibold text-violet-200 hover:text-white"
            >
              {canManageTasks
                ? "Create operational work"
                : "Open the task register"}
              {" "}
              <span aria-hidden="true">→</span>
            </Link>
          </div>
        </article>
      </section>

      <section className="mt-5 grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
        {canManageTasks ? (
          <article className="rounded-2xl border border-slate-800 bg-slate-900/80">
            <div className="flex items-start justify-between gap-4 border-b border-slate-800 px-5 py-5 sm:px-6">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-sky-200">
                  Operational workload
                </p>
                <h2 className="mt-2 text-xl font-semibold text-white">
                  Workload by owner
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Active tasks assigned to each organisation member.
                </p>
              </div>
              <span className="rounded-full bg-slate-800 px-3 py-1 text-xs font-semibold text-slate-300">
                {activeTasks.length} active
              </span>
            </div>
            <ul className="divide-y divide-slate-800">
              {unassignedActive > 0 && (
                <li className="flex items-center justify-between gap-4 px-5 py-4 sm:px-6">
                  <span className="font-medium text-amber-200">
                    Unassigned work
                  </span>
                  <span className="text-xs font-semibold text-amber-200">
                    {unassignedActive} active
                  </span>
                </li>
              )}
              {visibleWorkload.map((member) => (
                <li
                  key={member.id}
                  className="flex items-center justify-between gap-4 px-5 py-4 sm:px-6"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="truncate font-medium text-slate-100">
                      {member.name}
                    </span>
                    {member.id === profile.id && (
                      <span className="rounded-full bg-violet-400/10 px-2 py-0.5 text-xs font-semibold text-violet-200">
                        You
                      </span>
                    )}
                  </span>
                  <span className="flex shrink-0 items-center gap-3 text-xs">
                    <span
                      className={
                        member.active > 0
                          ? "font-semibold text-slate-200"
                          : "text-slate-500"
                      }
                    >
                      {member.active === 0
                        ? "No active tasks"
                        : `${member.active} active`}
                    </span>
                    {member.overdue > 0 && (
                      <span className="font-semibold text-rose-200">
                        {member.overdue} overdue
                      </span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
            <div className="border-t border-slate-800 px-5 py-4 sm:px-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Link
                  href="/business/tasks"
                  className="text-sm font-semibold text-violet-200 hover:text-white"
                >
                  Assign and review work <span aria-hidden="true">→</span>
                </Link>
                {workload.length > visibleWorkload.length && (
                  <span className="text-xs text-slate-500">
                    Showing 6 of {workload.length} members
                  </span>
                )}
              </div>
            </div>
          </article>
        ) : (
          <article className="rounded-2xl border border-slate-800 bg-slate-900/80">
            <div className="border-b border-slate-800 px-5 py-5 sm:px-6">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-sky-200">
                Your access
              </p>
              <h2 className="mt-2 text-xl font-semibold text-white">
                Assigned work only
              </h2>
            </div>
            <div className="px-5 py-5 sm:px-6">
              <p className="text-sm leading-6 text-slate-400">
                You can view and update the status of tasks assigned to you.
                Managers control assignment, priority and deadlines. Every
                count and activity item on this page is limited to your assigned
                Business OS tasks.
              </p>
              <Link
                href="/business/tasks"
                className="mt-4 inline-flex text-sm font-semibold text-violet-200 hover:text-white"
              >
                Open your task register <span aria-hidden="true">→</span>
              </Link>
            </div>
          </article>
        )}

        <article
          id="capabilities"
          className="scroll-mt-6 rounded-2xl border border-slate-800 bg-slate-900/80"
        >
          <div className="border-b border-slate-800 px-5 py-5 sm:px-6">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-200">
              Capabilities
            </p>
            <h2 className="mt-2 text-xl font-semibold text-white">
              What is live in this MVP
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Available, partial and planned scope are separated so the
              workspace does not imply capability that is not implemented.
            </p>
          </div>
          <div className="grid gap-6 px-5 py-5 sm:grid-cols-2 sm:px-6">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
                Live now
              </p>
              <ul className="mt-3 space-y-3">
                {BUSINESS_OS_LIVE_CAPABILITIES.map((capability) => (
                  <li key={capability.name} className="flex gap-2.5">
                    <span
                      className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-emerald-400"
                      aria-hidden="true"
                    />
                    <span>
                      <span className="block text-sm font-medium text-slate-100">
                        {capability.name}
                      </span>
                      <span className="mt-0.5 block text-xs leading-5 text-slate-500">
                        {capability.detail}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                Partially available
              </p>
              <ul className="mt-3 space-y-3">
                {BUSINESS_OS_PARTIAL_CAPABILITIES.map((capability) => (
                  <li key={capability.name} className="flex gap-2.5">
                    <span
                      className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-amber-400"
                      aria-hidden="true"
                    />
                    <span>
                      <span className="block text-sm font-medium text-slate-100">
                        {capability.name}
                      </span>
                      <span className="mt-0.5 block text-xs leading-5 text-slate-500">
                        {capability.detail}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <div className="border-t border-slate-800 px-5 py-5 sm:px-6">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Planned
            </p>
            <ul className="mt-3 flex flex-wrap gap-2">
              {BUSINESS_OS_PLANNED_CAPABILITIES.map((capability) => (
                <li
                  key={capability}
                  className="rounded-full border border-slate-700 bg-slate-950/60 px-2.5 py-1 text-xs text-slate-400"
                >
                  {capability}
                </li>
              ))}
            </ul>
            <p className="mt-4 text-xs leading-5 text-slate-500">
              {BUSINESS_OS_SCOPE_NOTE}
            </p>
          </div>
        </article>
      </section>
    </div>
  );
}
