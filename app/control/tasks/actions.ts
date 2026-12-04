"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/app/lib/supabase/server";
import { getOrganizationContext } from "@/app/lib/auth/organization-context";
import {
  hasPermission,
  requirePermission,
} from "@/app/lib/auth/authorization";
import { normalizeOptionalUuid } from "@/app/business/accounts/validation";
import {
  isTaskStatus,
  isValidTaskStateTransition,
  validateTaskInput,
} from "./validation";

export type TaskActionState = {
  success: boolean;
  error: string | null;
};

function getErrorMessage(
  error: { code?: string; message?: string } | unknown,
  operation: "create" | "update"
): string {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "23503"
  ) {
    return "The task references an invalid or inactive organization member.";
  }

  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "23514"
  ) {
    return "The task contains a value that violates the database rules.";
  }

  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "23505"
  ) {
    return "The task conflicts with an existing database record.";
  }

  if (error instanceof Error) {
    return error.message;
  }

  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string"
  ) {
    return error.message;
  }

  return `Failed to ${operation} task.`;
}

async function validateTaskAssignee(
  supabase: Awaited<ReturnType<typeof createClient>>,
  organizationId: string,
  assignedToUserId: string | null
): Promise<void> {
  if (!assignedToUserId) {
    return;
  }

  const { data, error } = await supabase
    .from("organization_memberships")
    .select(
      "user_profile_id, status, user_profiles!inner(id, status)"
    )
    .eq("organization_id", organizationId)
    .eq("user_profile_id", assignedToUserId)
    .eq("status", "active")
    .eq("user_profiles.status", "active")
    .maybeSingle();

  if (error) {
    throw new Error(
      `Failed to validate task assignee: ${error.message}`
    );
  }

  if (!data) {
    throw new Error(
      "The selected assignee is not an active member of this organization."
    );
  }
}
export async function createTask(
  _previousState: TaskActionState,
  formData: FormData
): Promise<TaskActionState> {
  const productCode = formData.get("origin_product_code");
  if (productCode !== "business_os" && productCode !== "school_os") {
    return {
      success: false,
      error: "Choose the product workspace that owns this task.",
    };
  }

  return createProductTask(formData, productCode);
}

async function createProductTask(
  formData: FormData,
  productCode: "business_os" | "school_os",
): Promise<TaskActionState> {
  try {
    await requirePermission("core.tasks.manage");

    const { organizationId } = await getOrganizationContext();
    const supabase = await createClient();
    const {
      title,
      description,
      status,
      priority,
      assignedToUserId,
      dueAt,
    } = validateTaskInput(formData);

    if (status !== "open") {
      return {
        success: false,
        error: "New tasks must start in the open state.",
      };
    }

    await validateTaskAssignee(supabase, organizationId, assignedToUserId);

    const businessAccountId =
      productCode === "business_os" &&
      formData.has("business_account_id")
        ? normalizeOptionalUuid(
            formData.get("business_account_id"),
            "customer or supplier",
          )
        : null;

    const rpcName = productCode === "business_os"
      ? "create_business_task_for_current_user"
      : "create_task_for_current_user";
    const { data: createdTaskId, error } = await supabase.rpc(rpcName, {
      p_organization_id: organizationId,
      p_title: title,
      p_description: description,
      p_priority: priority,
      p_assigned_to_user_id: assignedToUserId,
      p_due_at: dueAt,
    });

    if (error) {
      return { success: false, error: getErrorMessage(error, "create") };
    }

    if (
      productCode === "business_os" &&
      businessAccountId &&
      createdTaskId
    ) {
      const { error: linkError } = await supabase.rpc(
        "set_business_task_account_for_current_user",
        {
          p_organization_id: organizationId,
          p_task_id: String(createdTaskId),
          p_account_id: businessAccountId,
        },
      );

      if (linkError) {
        revalidateTaskSurfaces();
        return {
          success: false,
          error: `The task was created, but the account link failed: ${getErrorMessage(
            linkError,
            "update",
          )}`,
        };
      }
    }

    revalidateTaskSurfaces();
    return { success: true, error: null };
  } catch (error) {
    return { success: false, error: getErrorMessage(error, "create") };
  }
}

export async function createBusinessTask(
  _previousState: TaskActionState,
  formData: FormData,
): Promise<TaskActionState> {
  return createProductTask(formData, "business_os");
}

export async function createSchoolTask(
  _previousState: TaskActionState,
  formData: FormData,
): Promise<TaskActionState> {
  return createProductTask(formData, "school_os");
}

function revalidateTaskSurfaces(): void {
  revalidatePath("/control/tasks");
  revalidatePath("/school/tasks");
  revalidatePath("/school");
  revalidatePath("/business");
  revalidatePath("/business/tasks");
  revalidatePath("/business/accounts");
  revalidatePath("/business/accounts/[accountId]", "page");
}

export async function updateTask(
  _previousState: TaskActionState,
  formData: FormData
): Promise<TaskActionState> {
  return updateTaskForProduct(formData, null);
}

export async function updateBusinessTask(
  _previousState: TaskActionState,
  formData: FormData,
): Promise<TaskActionState> {
  return updateTaskForProduct(formData, "business_os");
}

export async function updateSchoolTask(
  _previousState: TaskActionState,
  formData: FormData,
): Promise<TaskActionState> {
  return updateTaskForProduct(formData, "school_os");
}

async function updateTaskForProduct(
  formData: FormData,
  productCode: "business_os" | "school_os" | null,
): Promise<TaskActionState> {
  const operation = "update";
  try {
    const canManageTasks = await hasPermission("core.tasks.manage");
    const context = await getOrganizationContext();
    const { organizationId } = context;
    const supabase = await createClient();

    const id = String(formData.get("id") ?? "").trim();

    if (!id) {
      return {
        success: false,
        error: "Task ID is required for an update.",
      };
    }

    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
      return {
        success: false,
        error: "Invalid task ID.",
      };
    }

    const effectiveProductCode = productCode ??
      formData.get("origin_product_code");
    if (
      effectiveProductCode !== "business_os" &&
      effectiveProductCode !== "school_os"
    ) {
      return {
        success: false,
        error: "Task product origin is required for updates.",
      };
    }

    if (!canManageTasks) {
      await requirePermission("core.tasks.read");

      const requestedStatus = String(formData.get("status") ?? "");
      if (!isTaskStatus(requestedStatus)) {
        return { success: false, error: "Choose a valid task status." };
      }

      const listRpcName = effectiveProductCode === "business_os"
        ? "get_business_tasks_for_current_user"
        : "get_school_tasks_for_current_user";
      const { data: tasks, error: listError } = await supabase.rpc(
        listRpcName,
        {
          p_organization_id: organizationId,
          p_search: null,
          p_status: null,
          p_priority: null,
        },
      );

      if (listError) {
        return {
          success: false,
          error: `Failed to verify assigned task: ${listError.message}`,
        };
      }

      const task = tasks?.find(
        (candidate: {
          id: string;
          status: string;
          assigned_to_user_id: string | null;
        }) => candidate.id === id,
      );
      if (
        !task ||
        task.assigned_to_user_id !== context.profile.id
      ) {
        return {
          success: false,
          error: "You can update only tasks assigned to you.",
        };
      }

      if (
        !isTaskStatus(task.status) ||
        !isValidTaskStateTransition(task.status, requestedStatus)
      ) {
        return {
          success: false,
          error: "That task status transition is not allowed.",
        };
      }

      const statusRpcName = effectiveProductCode === "business_os"
        ? "update_assigned_business_task_status_for_current_user"
        : "update_assigned_school_task_status_for_current_user";
      const { data, error } = await supabase.rpc(statusRpcName, {
        p_organization_id: organizationId,
        p_task_id: id,
        p_status: requestedStatus,
      });

      if (error) {
        return {
          success: false,
          error: getErrorMessage(error, operation),
        };
      }

      if (!data) {
        return {
          success: false,
          error: "Task was not updated because the record could not be found.",
        };
      }

      revalidateTaskSurfaces();
      return { success: true, error: null };
    }

    await requirePermission("core.tasks.manage");

    const {
      title,
      description,
      status,
      priority,
      assignedToUserId,
      dueAt,
    } = validateTaskInput(formData);

    await validateTaskAssignee(
      supabase,
      organizationId,
      assignedToUserId
    );

    const syncBusinessAccount =
      effectiveProductCode === "business_os" &&
      formData.has("business_account_id");
    const businessAccountId = syncBusinessAccount
      ? normalizeOptionalUuid(
          formData.get("business_account_id"),
          "customer or supplier",
        )
      : null;

    const rpcName = effectiveProductCode === "business_os"
      ? "update_business_task_for_current_user"
      : "update_school_task_for_current_user";
    const { data, error } = await supabase.rpc(rpcName, {
      p_organization_id: organizationId,
      p_task_id: id,
      p_title: title,
      p_description: description,
      p_status: status,
      p_priority: priority,
      p_assigned_to_user_id: assignedToUserId,
      p_due_at: dueAt,
    });

    if (error) {
      return {
        success: false,
        error: getErrorMessage(error, operation),
      };
    }

    if (!data) {
      return {
        success: false,
        error: "Task was not updated because the record could not be found.",
      };
    }

    if (syncBusinessAccount) {
      const { error: linkError } = await supabase.rpc(
        "set_business_task_account_for_current_user",
        {
          p_organization_id: organizationId,
          p_task_id: id,
          p_account_id: businessAccountId,
        },
      );

      if (linkError) {
        revalidateTaskSurfaces();
        return {
          success: false,
          error: `Task details were saved, but the account link could not be updated: ${getErrorMessage(
            linkError,
            operation,
          )}`,
        };
      }
    }

    revalidateTaskSurfaces();

    return {
      success: true,
      error: null,
    };
  } catch (error) {
    return {
      success: false,
      error: getErrorMessage(error, operation),
    };
  }
}
