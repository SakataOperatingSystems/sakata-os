import type { TaskPriority, TaskStatus } from "./validation";

export type TaskMetricRecord = {
  status: TaskStatus;
  priority: TaskPriority;
  assigned_to_user_id: string | null;
  due_at: string | null;
};

export type TaskMetrics = {
  total: number;
  open: number;
  inProgress: number;
  completed: number;
  cancelled: number;
  active: number;
  overdue: number;
  urgent: number;
  unassignedActive: number;
};

const ACTIVE_STATUSES: ReadonlySet<TaskStatus> = new Set([
  "open",
  "in_progress",
]);

export function isActiveTaskStatus(status: TaskStatus): boolean {
  return ACTIVE_STATUSES.has(status);
}

export function isTaskOverdue(
  dueAt: string | null,
  now = new Date(),
): boolean {
  if (!dueAt) {
    return false;
  }

  const dueDate = new Date(dueAt);

  return !Number.isNaN(dueDate.getTime()) && dueDate.getTime() < now.getTime();
}

/**
 * Single source for register and overview counts. Both surfaces render the
 * same product-scoped RPC rows, so the totals here reconcile by construction.
 */
export function summarizeTasks(
  tasks: readonly TaskMetricRecord[],
  now = new Date(),
): TaskMetrics {
  const metrics: TaskMetrics = {
    total: tasks.length,
    open: 0,
    inProgress: 0,
    completed: 0,
    cancelled: 0,
    active: 0,
    overdue: 0,
    urgent: 0,
    unassignedActive: 0,
  };

  for (const task of tasks) {
    switch (task.status) {
      case "open":
        metrics.open += 1;
        break;
      case "in_progress":
        metrics.inProgress += 1;
        break;
      case "completed":
        metrics.completed += 1;
        break;
      case "cancelled":
        metrics.cancelled += 1;
        break;
    }

    if (!isActiveTaskStatus(task.status)) {
      continue;
    }

    metrics.active += 1;

    if (isTaskOverdue(task.due_at, now)) {
      metrics.overdue += 1;
    }

    if (task.priority === "urgent") {
      metrics.urgent += 1;
    }

    if (!task.assigned_to_user_id) {
      metrics.unassignedActive += 1;
    }
  }

  return metrics;
}
