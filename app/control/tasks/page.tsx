import Link from "next/link";
import {
  hasPermission,
  requirePermission,
} from "@/app/lib/auth/authorization";
import { getOrganizationContext } from "@/app/lib/auth/organization-context";
import { createClient } from "@/app/lib/supabase/server";
import { ACCOUNT_TYPE_LABELS } from "@/app/business/accounts/validation";
import TaskForm from "./form";
import { summarizeTasks } from "./metrics";
import {
  getTaskExceptions,
  TASK_STATE_TRANSITIONS,
  type TaskException,
} from "./validation";

type Task = {
  id: string;
  origin_product_code: "business_os" | "school_os" | null;
  title: string;
  description: string | null;
  status: "open" | "in_progress" | "completed" | "cancelled";
  priority: "low" | "normal" | "high" | "urgent";
  assigned_to_user_id: string | null;
  due_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  business_account_id: string | null;
};

type BusinessAccountOption = {
  id: string;
  name: string;
  account_type: "customer" | "supplier";
  status: "active" | "inactive";
};

type OrganizationMember = {
  user_profile_id: string;
  display_name: string;
};

type WorkflowTaskLink = {
  task_id: string;
  workflow_instance_id: string;
  workflow_instance_transition_id: string;
  workflow_transition_action_id: string;
  action_code: string;
  action_name: string;
  admissionReference: string | null;
  applicantName: string | null;
};

type WorkflowInstanceSubject = {
  id: string;
  subject_type: string;
  subject_id: string | null;
};

type AdmissionContext = {
  id: string;
  admission_request_id: string;
  applicant_name: string;
};

type TaskWithWorkflow = Task & {
  workflowLink: WorkflowTaskLink | null;
};

type TasksPageOptions = {
  workspaceName?: string;
  includeSchoolWorkflowContext?: boolean;
  productOriginCode?: "business_os" | "school_os";
  searchTerm?: string;
  statusFilter?: Task["status"] | "all";
  priorityFilter?: Task["priority"] | "all";
};

async function loadTaskProducts(
  supabase: Awaited<ReturnType<typeof createClient>>,
  organizationId: string,
): Promise<Array<"business_os" | "school_os">> {
  const { data, error } = await supabase.rpc(
    "get_current_user_task_products",
    { p_organization_id: organizationId },
  );

  if (error) {
    throw new Error(`Failed to load accessible task products: ${error.message}`);
  }

  const productCodes: Array<"business_os" | "school_os"> = [];
  for (const row of data ?? []) {
    if (
      typeof row === "object" &&
      row !== null &&
      "origin_product_code" in row
    ) {
      const code = row.origin_product_code;
      if (code === "business_os" || code === "school_os") {
        productCodes.push(code);
      }
    }
  }

  return [...new Set(productCodes)];
}

async function loadTaskRows(
  supabase: Awaited<ReturnType<typeof createClient>>,
  organizationId: string,
  taskProducts: Array<"business_os" | "school_os">,
  search: string | null,
  status: Task["status"] | null,
  priority: Task["priority"] | null,
): Promise<Task[]> {
  const results = await Promise.all(
    taskProducts.map((productCode) =>
      supabase.rpc(
        productCode === "business_os"
          ? "get_business_tasks_for_current_user"
          : "get_school_tasks_for_current_user",
        {
          p_organization_id: organizationId,
          p_search: search,
          p_status: status,
          p_priority: priority,
        },
      ),
    ),
  );

  for (const result of results) {
    if (result.error) {
      throw new Error(`Failed to load tasks: ${result.error.message}`);
    }
  }

  return results
    .flatMap((result) => (result.data ?? []) as Task[])
    .sort((left, right) => right.created_at.localeCompare(left.created_at));
}

export default async function TasksPage({
  workspaceName = "Task Engine",
  includeSchoolWorkflowContext = true,
  productOriginCode,
  searchTerm = "",
  statusFilter = "all",
  priorityFilter = "all",
}: TasksPageOptions = {}) {
  await requirePermission("core.tasks.read");
  const canManageTasks = await hasPermission("core.tasks.manage");

  const context = await getOrganizationContext();
  const supabase = await createClient();

  const { data: memberRows, error: membersError } = await supabase
    .from("organization_memberships")
    .select("user_profile_id, user_profiles!inner(id, display_name)")
    .eq("organization_id", context.organization.id)
    .eq("status", "active")
    .eq("user_profiles.status", "active")
    .order("user_profiles(display_name)", { ascending: true });

  if (membersError) {
    throw new Error(
      `Failed to load organization members: ${membersError.message}`
    );
  }

  const members: OrganizationMember[] = (memberRows ?? [])
    .map((member) => {
      const profile = Array.isArray(member.user_profiles)
        ? member.user_profiles[0]
        : member.user_profiles;

      return {
        user_profile_id: member.user_profile_id,
        display_name: profile?.display_name ?? "",
      };
    })
    .filter((member) => member.display_name.length > 0);

  const taskProducts = productOriginCode
    ? [productOriginCode]
    : await loadTaskProducts(supabase, context.organization.id);
  const filtersActive =
    searchTerm.trim().length > 0 ||
    statusFilter !== "all" ||
    priorityFilter !== "all";
  const taskRows = await loadTaskRows(
    supabase,
    context.organization.id,
    taskProducts,
    searchTerm.trim() || null,
    statusFilter === "all" ? null : statusFilter,
    priorityFilter === "all" ? null : priorityFilter,
  );
  const countRows = filtersActive
    ? await loadTaskRows(
        supabase,
        context.organization.id,
        taskProducts,
        null,
        null,
        null,
      )
    : taskRows;
  const now = new Date();
  const counts = summarizeTasks(countRows, now);

  const canReadBusinessAccounts =
    taskProducts.includes("business_os") &&
    (await hasPermission("business.accounts.read"));
  let businessAccounts: BusinessAccountOption[] = [];

  if (canReadBusinessAccounts) {
    const { data: accountRows, error: accountsError } = await supabase.rpc(
      "get_business_accounts_for_current_user",
      {
        p_organization_id: context.organization.id,
        p_account_type: null,
        p_status: null,
        p_search: null,
      },
    );

    if (accountsError) {
      throw new Error(
        `Failed to load customer and supplier accounts: ${accountsError.message}`,
      );
    }

    businessAccounts = (accountRows ?? []) as BusinessAccountOption[];
  }

  const businessAccountById = new Map(
    businessAccounts.map((account) => [account.id, account]),
  );

  const taskIds = taskRows.map((task) => task.id);

  let workflowLinks: WorkflowTaskLink[] = [];

  if (includeSchoolWorkflowContext && taskIds.length > 0) {
    const { data: links, error: linksError } = await supabase
      .from("workflow_task_links")
      .select(
        "task_id, workflow_instance_id, workflow_instance_transition_id, workflow_transition_action_id, workflow_transition_actions(code, name)"
      )
      .eq("organization_id", context.organization.id)
      .in("task_id", taskIds);

    if (linksError) {
      throw new Error(
        `Failed to load workflow task links: ${linksError.message}`
      );
    }

    const rawWorkflowLinks = (links ?? []).map((link) => {
      const action = Array.isArray(link.workflow_transition_actions)
        ? link.workflow_transition_actions[0]
        : link.workflow_transition_actions;

      return {
        task_id: link.task_id,
        workflow_instance_id: link.workflow_instance_id,
        workflow_instance_transition_id:
          link.workflow_instance_transition_id,
        workflow_transition_action_id:
          link.workflow_transition_action_id,
        action_code: action?.code ?? "",
        action_name: action?.name ?? "",
      };
    });

    const workflowInstanceIds = [
      ...new Set(
        rawWorkflowLinks.map((link) => link.workflow_instance_id)
      ),
    ];

    let workflowInstances: WorkflowInstanceSubject[] = [];

    if (workflowInstanceIds.length > 0) {
      const { data: instances, error: instancesError } = await supabase
        .from("workflow_instances")
        .select("id, subject_type, subject_id")
        .eq("organization_id", context.organization.id)
        .in("id", workflowInstanceIds);

      if (instancesError) {
        throw new Error(
          `Failed to load workflow subjects: ${instancesError.message}`
        );
      }

      workflowInstances = (instances ?? []) as WorkflowInstanceSubject[];
    }

    const admissionSubjectIds = [
      ...new Set(
        workflowInstances
          .filter(
            (instance) =>
              instance.subject_type === "student_admission_request" &&
              instance.subject_id
          )
          .map((instance) => instance.subject_id as string)
      ),
    ];

    let admissions: AdmissionContext[] = [];

    if (admissionSubjectIds.length > 0) {
      const { data: admissionRows, error: admissionsError } = await supabase
        .from("student_admission_requests")
        .select("id, admission_request_id, applicant_name")
        .eq("organization_id", context.organization.id)
        .in("id", admissionSubjectIds);

      if (admissionsError) {
        throw new Error(
          `Failed to load admission context: ${admissionsError.message}`
        );
      }

      admissions = (admissionRows ?? []) as AdmissionContext[];
    }

    const workflowInstanceById = new Map(
      workflowInstances.map((instance) => [instance.id, instance])
    );

    const admissionById = new Map(
      admissions.map((admission) => [admission.id, admission])
    );

    workflowLinks = rawWorkflowLinks.map((link) => {
      const workflowInstance = workflowInstanceById.get(
        link.workflow_instance_id
      );

      const admission =
        workflowInstance?.subject_type === "student_admission_request" &&
        workflowInstance.subject_id
          ? admissionById.get(workflowInstance.subject_id)
          : undefined;

      return {
        ...link,
        admissionReference: admission?.admission_request_id ?? null,
        applicantName: admission?.applicant_name ?? null,
      };
    });
  }

  const workflowLinkByTaskId = new Map(
    workflowLinks.map((link) => [link.task_id, link])
  );

  const tasksWithWorkflow: TaskWithWorkflow[] = taskRows.map((task) => ({
    ...task,
    workflowLink: workflowLinkByTaskId.get(task.id) ?? null,
  }));

  const memberById = new Map(
    members.map((member) => [member.user_profile_id, member.display_name])
  );

  const taskExceptionLabels: Record<TaskException, string> = {
    unassigned: "Unassigned",
    overdue: "Overdue",
    no_deadline: "No deadline",
  };
  const statusLabels: Record<Task["status"], string> = {
    open: "Open",
    in_progress: "In progress",
    completed: "Completed",
    cancelled: "Cancelled",
  };

  function getTaskNextAction(status: Task["status"]): string | null {
    switch (status) {
      case "open":
        return "Start work";
      case "in_progress":
        return "Complete or cancel";
      case "completed":
      case "cancelled":
        return null;
    }
  }

  const dateTimeFormatter = new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  });

  function formatDateTime(value: string | null): string {
    if (!value) {
      return "Not set";
    }

    const date = new Date(value);

    return Number.isNaN(date.getTime())
      ? "Date unavailable"
      : dateTimeFormatter.format(date);
  }

  const priorityLabels: Record<Task["priority"], string> = {
    low: "Low",
    normal: "Normal",
    high: "High",
    urgent: "Urgent",
  };
  const priorityStyles: Record<Task["priority"], string> = {
    low: "bg-slate-800 text-slate-300",
    normal: "bg-blue-500/10 text-blue-300",
    high: "bg-amber-500/10 text-amber-300",
    urgent: "bg-rose-500/15 text-rose-300",
  };

  return (
    <main className="min-h-screen bg-slate-950 px-6 py-10 text-white">
      <div className="mx-auto max-w-7xl">
        <div className="mb-10">
          <p className="mb-2 text-sm font-semibold uppercase tracking-[0.2em] text-violet-300">
            {workspaceName === "Business OS"
              ? "SAKATA BUSINESS OS · ORGANISATION WORKSPACE"
              : `SAKATA OPERATING SYSTEMS · ${workspaceName}`}
          </p>

          <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
            <div>
              <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
                {workspaceName === "Business OS"
                  ? "Task workspace"
                  : "Operational tasks"}
              </h1>

              <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-400">
                {productOriginCode
                  ? `Tasks created for ${workspaceName} at `
                  : "Organisation-scoped task execution for "}
                <span className="font-medium text-slate-200">
                  {context.organization.name}
                </span>
                .
              </p>
            </div>

            <div className="rounded-xl border border-violet-400/20 bg-violet-950/30 px-4 py-3">
              <p className="text-xs uppercase tracking-wider text-slate-500">
                Active organisation
              </p>

              <p className="mt-1 font-semibold text-violet-100">
                {context.organization.name}
              </p>

              <p className="text-xs text-slate-500">
                {productOriginCode
                  ? `${workspaceName} task register`
                  : "Tenant-scoped operational work"}
              </p>
            </div>
          </div>
        </div>

        <section aria-label="Task status summary" className="mb-8">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
            {[
              {
                label: "Total tasks",
                value: counts.total,
                accent: "text-white",
              },
              { label: "Open", value: counts.open, accent: "text-sky-200" },
              {
                label: "In progress",
                value: counts.inProgress,
                accent: "text-violet-200",
              },
              {
                label: "Overdue",
                value: counts.overdue,
                accent: "text-amber-200",
              },
              {
                label: "Urgent",
                value: counts.urgent,
                accent: "text-rose-200",
              },
              {
                label: "Completed",
                value: counts.completed,
                accent: "text-emerald-200",
              },
              {
                label: "Cancelled",
                value: counts.cancelled,
                accent: "text-slate-300",
              },
            ].map((card) => (
              <div
                key={card.label}
                className="rounded-2xl border border-slate-800 bg-slate-900 p-5"
              >
                <p className="text-sm text-slate-400">{card.label}</p>
                <p
                  className={`mt-2 text-3xl font-bold tabular-nums ${card.accent}`}
                >
                  {card.value}
                </p>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs leading-5 text-slate-500">
            {canManageTasks
              ? "Counts cover every task visible in this register"
              : "Counts cover tasks assigned to you"}{" "}
            for {workspaceName}. The table shows {taskRows.length}{" "}
            {taskRows.length === 1 ? "task" : "tasks"} matching the current
            filters. Dates are shown in UTC. Total equals open + in progress +
            completed + cancelled; overdue and urgent count active work only.
          </p>
        </section>

        {canManageTasks ? (
          <section id="new-task" className="mb-8 scroll-mt-6">
            <TaskForm
              members={members}
              productCode={productOriginCode}
              accounts={
                canReadBusinessAccounts ? businessAccounts : undefined
              }
            />
          </section>
        ) : (
          <p className="mb-8 rounded-xl border border-slate-800 bg-slate-900 px-5 py-4 text-sm text-slate-400">
            You can update the status of tasks assigned to you. Task
            creation, assignment and deadline changes require the task
            management permission.
          </p>
        )}

        <section className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900">
          <div className="border-b border-slate-800 px-6 py-5">
            <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
              <div>
                <h2 className="text-xl font-semibold">
                  {workspaceName === "Business OS"
                    ? "Business OS task register"
                    : "Operational task register"}
                </h2>

                <p className="mt-1 text-sm text-slate-500">
                  {productOriginCode
                    ? `Only ${workspaceName}-originated tasks are shown.`
                    : "Tasks currently recorded for this organization."}
                </p>
              </div>

              <span className="inline-flex w-fit rounded-full bg-slate-800 px-3 py-1 text-xs font-semibold text-slate-300">
                {taskRows.length} matching{" "}
                {taskRows.length === 1 ? "task" : "tasks"}
              </span>
            </div>
            {productOriginCode === "business_os" && (
              <form
                method="get"
                action="/business/tasks"
                className="mt-5 grid gap-3 sm:grid-cols-[minmax(0,1fr)_180px_160px_auto]"
              >
                <label className="sr-only" htmlFor="task-search">
                  Search task titles
                </label>
                <input
                  id="task-search"
                  type="search"
                  name="q"
                  maxLength={100}
                  defaultValue={searchTerm}
                  placeholder="Search task titles"
                  className="rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-sm text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
                />
                <label className="sr-only" htmlFor="task-status-filter">
                  Filter by status
                </label>
                <select
                  id="task-status-filter"
                  name="status"
                  defaultValue={statusFilter}
                  className="rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-sm text-white focus:border-violet-400 focus:outline-none"
                >
                  <option value="all">All statuses</option>
                  {Object.entries(statusLabels).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
                <label className="sr-only" htmlFor="task-priority-filter">
                  Filter by priority
                </label>
                <select
                  id="task-priority-filter"
                  name="priority"
                  defaultValue={priorityFilter}
                  className="rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-sm text-white focus:border-violet-400 focus:outline-none"
                >
                  <option value="all">All priorities</option>
                  {Object.entries(priorityLabels).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
                <button
                  type="submit"
                  className="rounded-xl bg-violet-300 px-5 py-3 text-sm font-bold text-slate-950 transition hover:bg-violet-200"
                >
                  Filter
                </button>
              </form>
            )}
          </div>

          {tasksWithWorkflow.length > 0 ? (
            <div className="divide-y divide-slate-800">
              {tasksWithWorkflow.map((task) => {
                const nextAction = getTaskNextAction(task.status);
                const linkedAccount = task.business_account_id
                  ? businessAccountById.get(task.business_account_id)
                  : undefined;

                return (
                <article
                  key={task.id}
                  id={`task-${task.id}`}
                  className="scroll-mt-6 px-6 py-6"
                >
                  <div className="flex flex-col justify-between gap-6 xl:flex-row xl:items-start">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-lg font-semibold text-slate-100">
                          {task.title}
                        </h3>

                        <span className="rounded-full bg-slate-800 px-2.5 py-1 text-xs font-semibold text-slate-300">
                          {statusLabels[task.status]}
                        </span>

                        {nextAction && (
                          <span className="rounded-full bg-sky-500/10 px-2.5 py-1 text-xs font-semibold text-sky-300">
                            Next: {nextAction}
                          </span>
                        )}

                        {getTaskExceptions(
                          task.status,
                          task.assigned_to_user_id,
                          task.due_at,
                          now
                        ).map((exception) => (
                          <span
                            key={exception}
                            className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                              exception === "overdue"
                                ? "bg-rose-500/10 text-rose-300"
                                : "bg-amber-500/10 text-amber-300"
                            }`}
                          >
                            {taskExceptionLabels[exception]}
                          </span>
                        ))}
                        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${priorityStyles[task.priority]}`}>
                          {priorityLabels[task.priority]}
                        </span>

                        {linkedAccount && (
                          <Link
                            href={`/business/accounts/${linkedAccount.id}`}
                            className="rounded-full border border-violet-400/30 bg-violet-500/10 px-2.5 py-1 text-xs font-semibold text-violet-200 transition hover:border-violet-300/60 hover:text-violet-100"
                          >
                            {ACCOUNT_TYPE_LABELS[linkedAccount.account_type]}:{" "}
                            {linkedAccount.name}
                          </Link>
                        )}
                      </div>

                      {task.description && (
                        <p className="mt-3 max-w-3xl whitespace-pre-wrap text-sm text-slate-400">
                          {task.description}
                        </p>
                      )}

                      {task.workflowLink && (
                        <div className="mt-5 rounded-xl border border-slate-800 bg-slate-950/70 px-4 py-4">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                              Workflow Context
                            </span>

                            <span className="rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-300">
                              {task.workflowLink.action_name ||
                                task.workflowLink.action_code}
                            </span>
                          </div>

                          <p className="mt-2 text-sm text-slate-300">
                            This task was created by a workflow transition
                            action.
                          </p>

                          {task.workflowLink.admissionReference ||
                          task.workflowLink.applicantName ? (
                            <div className="mt-4 grid gap-4 sm:grid-cols-2">
                              {task.workflowLink.admissionReference && (
                                <div>
                                  <span className="text-xs uppercase tracking-wider text-slate-500">
                                    Admission
                                  </span>

                                  <p className="mt-1 font-semibold text-slate-200">
                                    {task.workflowLink.admissionReference}
                                  </p>
                                </div>
                              )}

                              {task.workflowLink.applicantName && (
                                <div>
                                  <span className="text-xs uppercase tracking-wider text-slate-500">
                                    Applicant
                                  </span>

                                  <p className="mt-1 font-semibold text-slate-200">
                                    {task.workflowLink.applicantName}
                                  </p>
                                </div>
                              )}
                            </div>
                          ) : (
                            <p className="mt-3 text-sm text-slate-500">
                              The workflow subject is not a school admission
                              record.
                            </p>
                          )}
                        </div>
                      )}

                      <div className="mt-4 grid gap-3 text-xs text-slate-500 sm:grid-cols-2 lg:grid-cols-4">
                        <div>
                          <span className="uppercase tracking-wider">
                            Assignee
                          </span>

                          <p className="mt-1 font-medium text-slate-400">
                            {task.assigned_to_user_id
                              ? memberById.get(task.assigned_to_user_id) ??
                                "Unresolved assignee"
                              : "Unassigned"}
                          </p>
                        </div>

                        <div>
                          <span className="uppercase tracking-wider">
                            Due
                          </span>

                          <p className="mt-1 text-slate-400">
                            {task.due_at
                              ? formatDateTime(task.due_at)
                              : "No deadline"}
                          </p>
                        </div>

                        <div>
                          <span className="uppercase tracking-wider">
                            Created
                          </span>

                          <p className="mt-1 text-slate-400">
                            {formatDateTime(task.created_at)}
                          </p>
                        </div>

                        <div>
                          <span className="uppercase tracking-wider">
                            Completed
                          </span>

                          <p className="mt-1 text-slate-400">
                            {task.completed_at
                              ? formatDateTime(task.completed_at)
                              : "Not completed"}
                          </p>
                        </div>
                      </div>
                    </div>

                    {canManageTasks && (
                      <details className="w-full shrink-0 xl:w-[420px]">
                        <summary className="cursor-pointer text-sm font-semibold text-emerald-400 hover:text-emerald-300">
                          Edit task
                        </summary>

                        <div className="mt-4">
                          <TaskForm
                            task={task}
                            members={members}
                            productCode={
                              task.origin_product_code === "business_os"
                                ? "business_os"
                                : task.origin_product_code === "school_os"
                                  ? "school_os"
                                  : undefined
                            }
                            accounts={
                              canReadBusinessAccounts
                                ? businessAccounts
                                : undefined
                            }
                          />
                        </div>
                      </details>
                    )}
                    {!canManageTasks &&
                      task.assigned_to_user_id === context.profile.id &&
                      TASK_STATE_TRANSITIONS[task.status].some(
                        (status) => status !== task.status,
                      ) && (
                        <div className="w-full shrink-0 xl:w-[420px]">
                          <TaskForm
                            task={task}
                            members={[]}
                            productCode={
                              task.origin_product_code === "business_os"
                                ? "business_os"
                                : task.origin_product_code === "school_os"
                                  ? "school_os"
                                  : undefined
                            }
                            statusOnly
                          />
                        </div>
                      )}
                  </div>
                </article>
                );
              })}
            </div>
          ) : (
            <div className="px-6 py-16 text-center">
              <p className="font-semibold text-slate-200">
                {filtersActive
                  ? "No tasks match these filters."
                  : canManageTasks
                    ? "No tasks have been created yet."
                    : "No tasks are assigned to you yet."}
              </p>

              <p className="mt-2 text-sm text-slate-500">
                {filtersActive
                  ? "Adjust the search or filters to see more work."
                  : canManageTasks
                    ? "Use the form above to create the first operational task."
                    : "A manager must assign work to you before it appears here."}
              </p>
              {productOriginCode === "business_os" && filtersActive && (
                  <a
                    href="/business/tasks"
                    className="mt-4 inline-flex text-sm font-semibold text-violet-300 hover:text-violet-200"
                  >
                    Clear filters
                  </a>
                )}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
