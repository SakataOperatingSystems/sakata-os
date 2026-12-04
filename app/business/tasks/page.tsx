import TasksPage from "@/app/control/tasks/page";

type SearchParams = Promise<{
  q?: string | string[];
  status?: string | string[];
  priority?: string | string[];
}>;

function firstValue(value: string | string[] | undefined): string {
  return typeof value === "string" ? value : "";
}

function taskStatusFilter(
  value: string,
): "open" | "in_progress" | "completed" | "cancelled" | "all" {
  switch (value) {
    case "open":
    case "in_progress":
    case "completed":
    case "cancelled":
      return value;
    default:
      return "all";
  }
}

function taskPriorityFilter(
  value: string,
): "low" | "normal" | "high" | "urgent" | "all" {
  switch (value) {
    case "low":
    case "normal":
    case "high":
    case "urgent":
      return value;
    default:
      return "all";
  }
}

export default async function BusinessTasksPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const filters = await searchParams;
  const status = firstValue(filters.status);
  const priority = firstValue(filters.priority);

  return (
    <TasksPage
      workspaceName="Business OS"
      includeSchoolWorkflowContext={false}
      productOriginCode="business_os"
      searchTerm={firstValue(filters.q).slice(0, 100)}
      statusFilter={taskStatusFilter(status)}
      priorityFilter={taskPriorityFilter(priority)}
    />
  );
}
