import { describe, expect, it } from "vitest";
import {
  isTaskOverdue,
  summarizeTasks,
  type TaskMetricRecord,
} from "../app/control/tasks/metrics";

const NOW = new Date("2026-11-17T12:00:00.000Z");

function task(
  overrides: Partial<TaskMetricRecord> = {},
): TaskMetricRecord {
  return {
    status: "open",
    priority: "normal",
    assigned_to_user_id: "employee-1",
    due_at: "2026-11-20T12:00:00.000Z",
    ...overrides,
  };
}

describe("task metrics", () => {
  it("derives every dashboard and register count from one task snapshot", () => {
    const tasks: TaskMetricRecord[] = [
      task({
        status: "open",
        priority: "urgent",
        assigned_to_user_id: null,
        due_at: "2026-11-16T12:00:00.000Z",
      }),
      task({
        status: "in_progress",
        priority: "high",
        due_at: "2026-11-20T12:00:00.000Z",
      }),
      task({
        status: "completed",
        priority: "urgent",
        due_at: "2026-11-10T12:00:00.000Z",
      }),
      task({
        status: "cancelled",
        priority: "high",
        due_at: null,
      }),
      task({
        status: "open",
        priority: "normal",
        due_at: null,
      }),
      task({
        status: "in_progress",
        priority: "low",
        due_at: "2026-11-15T12:00:00.000Z",
      }),
    ];

    const metrics = summarizeTasks(tasks, NOW);

    expect(metrics).toEqual({
      total: 6,
      open: 2,
      inProgress: 2,
      completed: 1,
      cancelled: 1,
      active: 4,
      overdue: 2,
      urgent: 1,
      unassignedActive: 1,
    });
    expect(metrics.total).toBe(
      metrics.open +
        metrics.inProgress +
        metrics.completed +
        metrics.cancelled,
    );
    expect(metrics.overdue).toBeLessThanOrEqual(metrics.active);
    expect(metrics.urgent).toBeLessThanOrEqual(metrics.active);
  });

  it("counts overdue and urgent work only while it is active", () => {
    const metrics = summarizeTasks(
      [
        task({
          status: "completed",
          priority: "urgent",
          due_at: "2026-01-01T00:00:00.000Z",
        }),
        task({
          status: "cancelled",
          priority: "urgent",
          due_at: "2026-01-01T00:00:00.000Z",
        }),
      ],
      NOW,
    );

    expect(metrics.completed).toBe(1);
    expect(metrics.cancelled).toBe(1);
    expect(metrics.active).toBe(0);
    expect(metrics.overdue).toBe(0);
    expect(metrics.urgent).toBe(0);
  });

  it("treats a missing or invalid deadline as not overdue", () => {
    expect(isTaskOverdue(null, NOW)).toBe(false);
    expect(isTaskOverdue("not-a-date", NOW)).toBe(false);
    expect(isTaskOverdue("2026-11-16T12:00:00.000Z", NOW)).toBe(true);
    expect(isTaskOverdue("2026-11-18T12:00:00.000Z", NOW)).toBe(false);
  });

  it("returns zeroed metrics for an empty register", () => {
    expect(summarizeTasks([], NOW)).toEqual({
      total: 0,
      open: 0,
      inProgress: 0,
      completed: 0,
      cancelled: 0,
      active: 0,
      overdue: 0,
      urgent: 0,
      unassignedActive: 0,
    });
  });
});
