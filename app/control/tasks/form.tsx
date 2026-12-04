"use client";

import Link from "next/link";
import {
  TASK_STATE_TRANSITIONS,
  type TaskStatus,
} from "./validation";
import { ACCOUNT_TYPE_LABELS } from "@/app/business/accounts/validation";

import { useActionState } from "react";
import {
  createBusinessTask,
  createSchoolTask,
  createTask,
  updateBusinessTask,
  updateSchoolTask,
  updateTask,
} from "./actions";

type TaskFormTask = {
  id: string;
  origin_product_code: "business_os" | "school_os" | null;
  title: string;
  description: string | null;
  status: "open" | "in_progress" | "completed" | "cancelled";
  priority: "low" | "normal" | "high" | "urgent";
  assigned_to_user_id: string | null;
  due_at: string | null;
  business_account_id: string | null;
};

type TaskMember = {
  user_profile_id: string;
  display_name: string;
};

type TaskAccount = {
  id: string;
  name: string;
  account_type: "customer" | "supplier";
  status: "active" | "inactive";
};

type TaskFormProps = {
  task?: TaskFormTask;
  members: TaskMember[];
  productCode?: "business_os" | "school_os";
  statusOnly?: boolean;
  accounts?: TaskAccount[];
};

const initialState = {
  success: false,
  error: null,
};

function toDateTimeLocal(value: string | null): string {
  if (!value) {
    return "";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  const pad = (number: number) => String(number).padStart(2, "0");

  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
  ].join("-") + `T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export default function TaskForm({
  task,
  members,
  productCode,
  statusOnly = false,
  accounts,
}: TaskFormProps) {
  const availableStatuses: readonly TaskStatus[] = task
    ? TASK_STATE_TRANSITIONS[task.status as TaskStatus]
    : ["open"];
  const isEditing = Boolean(task);
  const createAction =
    productCode === "business_os"
      ? createBusinessTask
      : productCode === "school_os"
        ? createSchoolTask
        : createTask;
  const updateAction =
    productCode === "business_os"
      ? updateBusinessTask
      : productCode === "school_os"
        ? updateSchoolTask
        : updateTask;
  const accentText = productCode === "business_os"
    ? "text-violet-300"
    : "text-emerald-400";
  const focusBorder = productCode === "business_os"
    ? "focus:border-violet-500"
    : "focus:border-emerald-500";
  const submitButton = productCode === "business_os"
    ? "bg-violet-300 hover:bg-violet-200"
    : "bg-emerald-500 hover:bg-emerald-400";

  const [state, formAction, pending] = useActionState(
    isEditing ? updateAction : createAction,
    initialState
  );

  return (
    <form
      action={formAction}
      className="space-y-5 rounded-2xl border border-slate-800 bg-slate-950/60 p-6"
    >
      {isEditing && (
        <>
          <input type="hidden" name="id" value={task?.id ?? ""} />
          <input
            type="hidden"
            name="origin_product_code"
            value={task?.origin_product_code ?? productCode ?? ""}
          />
        </>
      )}

      <div>
        <p className={`text-xs font-semibold uppercase tracking-[0.16em] ${accentText}`}>
          {statusOnly
            ? "Assigned Task"
            : isEditing
              ? "Edit Task"
              : "Create Task"}
        </p>

        <h2 className="mt-2 text-xl font-semibold text-slate-100">
          {statusOnly
            ? "Update your task status"
            : isEditing
              ? "Update operational work"
              : "Record operational work"}
        </h2>

        <p className="mt-1 text-sm text-slate-500">
          {statusOnly
            ? "Only the task status can be changed."
            : isEditing
              ? "Change the task state or operational details."
              : productCode === "business_os"
                ? "Assign an operational outcome to a member of this organization."
                : "Create a reusable organization-scoped unit of accountable work."}
        </p>
      </div>

      {state.error && (
        <div
          role="alert"
          className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3"
        >
          <p className="text-sm font-medium text-red-300">
            {state.error}
          </p>
        </div>
      )}

      {state.success && (
        <div
          role="status"
          className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3"
        >
          <p className="text-sm font-medium text-emerald-300">
            Task saved successfully.
          </p>
        </div>
      )}

      {!isEditing && !productCode && (
        <div>
          <label
            htmlFor="task-origin-product"
            className="block text-sm font-medium text-slate-300"
          >
            Product workspace
          </label>
          <select
            id="task-origin-product"
            name="origin_product_code"
            required
            defaultValue=""
            className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm text-white outline-none transition focus:border-emerald-500"
          >
            <option value="" disabled>Choose a product</option>
            <option value="business_os">Business OS</option>
            <option value="school_os">School OS</option>
          </select>
        </div>
      )}

      {!statusOnly && <div>
        <label
          htmlFor={isEditing ? `task-title-${task?.id}` : "task-title"}
          className="block text-sm font-medium text-slate-300"
        >
          Title
        </label>

        <input
          id={isEditing ? `task-title-${task?.id}` : "task-title"}
          name="title"
          type="text"
          required
          maxLength={200}
          defaultValue={task?.title ?? ""}
          className={`mt-2 w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm text-white outline-none transition ${focusBorder}`}
          placeholder={
            productCode === "business_os"
              ? "e.g. Prepare quarterly operations review"
              : "e.g. Verify attendance register"
          }
        />
      </div>}

      {!statusOnly && <div>
        <label
          htmlFor={
            isEditing
              ? `task-description-${task?.id}`
              : "task-description"
          }
          className="block text-sm font-medium text-slate-300"
        >
          Description
        </label>

        <textarea
          id={
            isEditing
              ? `task-description-${task?.id}`
              : "task-description"
          }
          name="description"
          rows={4}
          maxLength={5000}
          defaultValue={task?.description ?? ""}
          className={`mt-2 w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm text-white outline-none transition ${focusBorder}`}
          placeholder="Describe the operational outcome required."
        />
      </div>}

      <div className={statusOnly ? "" : "grid gap-5 md:grid-cols-2"}>
        <div>
          <label
            htmlFor={isEditing ? `task-status-${task?.id}` : "task-status"}
            className="block text-sm font-medium text-slate-300"
          >
            Status
          </label>

          <select
            id={isEditing ? `task-status-${task?.id}` : "task-status"}
            name="status"
            defaultValue={task?.status ?? "open"}
            className={`mt-2 w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm text-white outline-none transition ${focusBorder}`}
          >
          {availableStatuses.map((status) => (
            <option key={status} value={status}>
              {status === "open"
                ? "Open"
                : status === "in_progress"
                  ? "In Progress"
                  : status === "completed"
                    ? "Completed"
                    : "Cancelled"}
            </option>
          ))}
        </select>
        </div>

        {!statusOnly && <div>
          <label
            htmlFor={
              isEditing
                ? `task-priority-${task?.id}`
                : "task-priority"
            }
            className="block text-sm font-medium text-slate-300"
          >
            Priority
          </label>

          <select
            id={
              isEditing
                ? `task-priority-${task?.id}`
                : "task-priority"
            }
            name="priority"
            defaultValue={task?.priority ?? "normal"}
            className={`mt-2 w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm text-white outline-none transition ${focusBorder}`}
          >
            <option value="low">Low</option>
            <option value="normal">Normal</option>
            <option value="high">High</option>
            <option value="urgent">Urgent</option>
          </select>
        </div>}
      </div>

      {!statusOnly && <div>
        <label
          htmlFor={
            isEditing
              ? `task-assignee-${task?.id}`
              : "task-assignee"
          }
          className="block text-sm font-medium text-slate-300"
        >
          Assignee
        </label>

        <select
          id={
            isEditing
              ? `task-assignee-${task?.id}`
              : "task-assignee"
          }
          name="assigned_to_user_id"
          defaultValue={task?.assigned_to_user_id ?? ""}
          className={`mt-2 w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm text-white outline-none transition ${focusBorder}`}
        >
          <option value="">Unassigned</option>

          {members.map((member) => (
            <option
              key={member.user_profile_id}
              value={member.user_profile_id}
            >
              {member.display_name}
            </option>
          ))}
        </select>

        <p className="mt-2 text-xs text-slate-500">
          Assignment is limited to active members of this organization.
        </p>
      </div>}

      {!statusOnly && productCode === "business_os" && accounts !== undefined && (
        <div>
          <label
            htmlFor={isEditing ? `task-account-${task?.id}` : "task-account"}
            className="block text-sm font-medium text-slate-300"
          >
            Customer or supplier
          </label>

          <select
            id={isEditing ? `task-account-${task?.id}` : "task-account"}
            name="business_account_id"
            defaultValue={task?.business_account_id ?? ""}
            className={`mt-2 w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm text-white outline-none transition ${focusBorder}`}
          >
            <option value="">Not linked</option>
            {accounts.map((account) => {
              const inactive =
                account.status === "inactive" &&
                account.id !== task?.business_account_id;

              return (
                <option
                  key={account.id}
                  value={account.id}
                  disabled={inactive}
                >
                  {account.name} · {ACCOUNT_TYPE_LABELS[account.account_type]}
                  {account.status === "inactive" ? " (inactive)" : ""}
                </option>
              );
            })}
          </select>

          <p className="mt-2 text-xs text-slate-500">
            Optional link to a registered customer or supplier.{" "}
            <Link
              href="/business/accounts"
              className="font-semibold text-violet-300 hover:text-violet-200"
            >
              Manage accounts
            </Link>
          </p>
        </div>
      )}

      {!statusOnly && <div>
        <label
          htmlFor={isEditing ? `task-due-${task?.id}` : "task-due"}
          className="block text-sm font-medium text-slate-300"
        >
          Due date and time
        </label>

        <input
          id={isEditing ? `task-due-${task?.id}` : "task-due"}
          name="due_at"
          type="datetime-local"
          defaultValue={toDateTimeLocal(task?.due_at ?? null)}
          className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm text-white outline-none transition focus:border-emerald-500"
        />

        <p className="mt-2 text-xs text-slate-500">
          Optional operational deadline.
        </p>
      </div>}

      <button
        type="submit"
        disabled={pending}
        className={`inline-flex w-full items-center justify-center rounded-xl px-5 py-3 text-sm font-semibold text-slate-950 transition disabled:cursor-not-allowed disabled:opacity-50 ${submitButton}`}
      >
        {pending
          ? "Saving..."
          : isEditing
            ? "Save Task"
            : "Create Task"}
      </button>
    </form>
  );
}
