import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  createClient,
  getOrganizationContext,
  insertTask,
  hasPermission,
  memberQuery,
  revalidatePath,
  requirePermission,
  rpcTask,
} = vi.hoisted(() => ({
  createClient: vi.fn(),
  getOrganizationContext: vi.fn(),
  insertTask: vi.fn(),
  hasPermission: vi.fn(),
  memberQuery: {
    eq: vi.fn(),
    maybeSingle: vi.fn(),
  },
  revalidatePath: vi.fn(),
  requirePermission: vi.fn(),
  rpcTask: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("@/app/lib/auth/authorization", () => ({
  hasPermission,
  requirePermission,
}));
vi.mock("@/app/lib/auth/organization-context", () => ({
  getOrganizationContext,
}));
vi.mock("@/app/lib/supabase/server", () => ({ createClient }));

import {
  createBusinessTask,
  createSchoolTask,
  createTask,
  updateBusinessTask,
} from "@/app/control/tasks/actions";

const organizationId = "123e4567-e89b-42d3-a456-426614174000";
const assigneeId = "723e4567-e89b-42d3-a456-426614174001";
const taskId = "823e4567-e89b-42d3-a456-426614174002";

function createForm(): FormData {
  const formData = new FormData();
  formData.set("title", "Review attendance register");
  formData.set("description", "");
  formData.set("status", "open");
  formData.set("priority", "normal");
  formData.set("assigned_to_user_id", "");
  formData.set("due_at", "");
  formData.set("origin_product_code", "school_os");
  return formData;
}

describe("task actions from tenant School OS", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requirePermission.mockResolvedValue(undefined);
    getOrganizationContext.mockResolvedValue({
      organizationId,
      profile: { id: assigneeId },
    });
    hasPermission.mockResolvedValue(true);
    insertTask.mockResolvedValue({ error: null });
    rpcTask.mockResolvedValue({ error: null });
    memberQuery.eq.mockReturnValue(memberQuery);
    memberQuery.maybeSingle.mockResolvedValue({
      data: {
        user_profile_id: assigneeId,
        status: "active",
        user_profiles: { id: assigneeId, status: "active" },
      },
      error: null,
    });
    createClient.mockResolvedValue({
      from: (table: string) => {
        if (table === "organization_memberships") {
          return { select: () => memberQuery };
        }

        throw new Error(`Unexpected table access: ${table}`);
      },
      rpc: rpcTask,
    });
  });

  it("creates a School OS task through its fixed-origin RPC and refreshes task surfaces", async () => {
    const result = await createTask(
      { success: false, error: null },
      createForm(),
    );

    expect(result).toEqual({ success: true, error: null });
    expect(requirePermission).toHaveBeenCalledWith("core.tasks.manage");
    expect(rpcTask).toHaveBeenCalledWith(
      "create_task_for_current_user",
      expect.objectContaining({
        p_organization_id: organizationId,
        p_title: "Review attendance register",
      }),
    );
    expect(insertTask).not.toHaveBeenCalled();
    expect(revalidatePath).toHaveBeenCalledWith("/control/tasks");
    expect(revalidatePath).toHaveBeenCalledWith("/school/tasks");
    expect(revalidatePath).toHaveBeenCalledWith("/school");
    expect(revalidatePath).toHaveBeenCalledWith("/business");
    expect(revalidatePath).toHaveBeenCalledWith("/business/tasks");
  });

  it("validates the assignee against active membership in the current organization", async () => {
    const formData = createForm();
    formData.set("assigned_to_user_id", assigneeId);

    const result = await createTask(
      { success: false, error: null },
      formData,
    );

    expect(result).toEqual({ success: true, error: null });
    expect(memberQuery.eq.mock.calls).toEqual([
      ["organization_id", organizationId],
      ["user_profile_id", assigneeId],
      ["status", "active"],
      ["user_profiles.status", "active"],
    ]);
    expect(rpcTask).toHaveBeenCalledWith(
      "create_task_for_current_user",
      expect.objectContaining({ p_assigned_to_user_id: assigneeId }),
    );
  });

  it("does not create a task for a user outside the active organization membership", async () => {
    const formData = createForm();
    formData.set("assigned_to_user_id", assigneeId);
    memberQuery.maybeSingle.mockResolvedValueOnce({
      data: null,
      error: null,
    });

    const result = await createTask(
      { success: false, error: null },
      formData,
    );

    expect(result).toEqual({
      success: false,
      error: "The selected assignee is not an active member of this organization.",
    });
    expect(rpcTask).not.toHaveBeenCalled();
  });

  it("does not create a task for a member whose profile is inactive", async () => {
    const formData = createForm();
    formData.set("assigned_to_user_id", assigneeId);
    memberQuery.maybeSingle.mockResolvedValueOnce({
      data: null,
      error: null,
    });

    const result = await createTask(
      { success: false, error: null },
      formData,
    );

    expect(result.success).toBe(false);
    expect(result.error).toContain("not an active member");
    expect(memberQuery.eq).toHaveBeenCalledWith(
      "user_profiles.status",
      "active",
    );
    expect(rpcTask).not.toHaveBeenCalled();
  });

  it("rejects a task created directly in a terminal state", async () => {
    const formData = createForm();
    formData.set("status", "completed");

    const result = await createTask(
      { success: false, error: null },
      formData,
    );

    expect(result).toEqual({
      success: false,
      error: "New tasks must start in the open state.",
    });
    expect(rpcTask).not.toHaveBeenCalled();
  });

  it("requires an explicit product origin in the shared task form", async () => {
    const formData = createForm();
    formData.delete("origin_product_code");

    const result = await createTask(
      { success: false, error: null },
      formData,
    );

    expect(result).toEqual({
      success: false,
      error: "Choose the product workspace that owns this task.",
    });
    expect(rpcTask).not.toHaveBeenCalled();
  });

  it("routes shared-form Business OS creation through the fixed Business RPC", async () => {
    const formData = createForm();
    formData.set("origin_product_code", "business_os");

    const result = await createTask(
      { success: false, error: null },
      formData,
    );

    expect(result).toEqual({ success: true, error: null });
    expect(rpcTask).toHaveBeenCalledWith(
      "create_business_task_for_current_user",
      expect.objectContaining({ p_organization_id: organizationId }),
    );
  });

  it("does not write or refresh when task management permission is denied", async () => {
    requirePermission.mockRejectedValue(new Error("Forbidden"));

    const result = await createTask(
      { success: false, error: null },
      createForm(),
    );

    expect(result).toEqual({ success: false, error: "Forbidden" });
    expect(rpcTask).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("creates Business OS tasks only through the fixed-origin, deployment-gated RPC", async () => {
    const formData = createForm();
    formData.set("title", "Prepare quarterly operations review");
    formData.set("priority", "high");
    formData.set("assigned_to_user_id", assigneeId);
    formData.set("due_at", "2026-12-01T10:00");

    const result = await createBusinessTask(
      { success: false, error: null },
      formData,
    );

    expect(result).toEqual({ success: true, error: null });
    expect(rpcTask).toHaveBeenCalledWith(
      "create_business_task_for_current_user",
      expect.objectContaining({
        p_organization_id: organizationId,
        p_title: "Prepare quarterly operations review",
        p_priority: "high",
        p_assigned_to_user_id: assigneeId,
      }),
    );
    expect(insertTask).not.toHaveBeenCalled();
  });

  it("creates School OS tasks through the School OS origin boundary", async () => {
    const result = await createSchoolTask(
      { success: false, error: null },
      createForm(),
    );

    expect(result).toEqual({ success: true, error: null });
    expect(rpcTask).toHaveBeenCalledWith(
      "create_task_for_current_user",
      expect.objectContaining({ p_organization_id: organizationId }),
    );
    expect(insertTask).not.toHaveBeenCalled();
  });

  it("updates Business tasks only through the fixed-origin update RPC", async () => {
    const formData = createForm();
    formData.set("id", taskId);
    formData.set("title", "Prepare operations review");
    formData.set("status", "in_progress");
    rpcTask.mockResolvedValueOnce({ data: taskId, error: null });

    const result = await updateBusinessTask(
      { success: false, error: null },
      formData,
    );

    expect(result).toEqual({ success: true, error: null });
    expect(rpcTask).toHaveBeenCalledWith(
      "update_business_task_for_current_user",
      expect.objectContaining({
        p_organization_id: organizationId,
        p_task_id: taskId,
        p_status: "in_progress",
      }),
    );
    expect(insertTask).not.toHaveBeenCalled();
  });

  it("allows an employee to update only the status of their assigned task", async () => {
    const formData = createForm();
    formData.set("id", taskId);
    formData.set("origin_product_code", "business_os");
    formData.set("status", "in_progress");
    hasPermission.mockResolvedValue(false);
    rpcTask
      .mockResolvedValueOnce({
        data: [{ id: taskId, status: "open", assigned_to_user_id: assigneeId }],
        error: null,
      })
      .mockResolvedValueOnce({ data: taskId, error: null });

    const result = await updateBusinessTask(
      { success: false, error: null },
      formData,
    );

    expect(result).toEqual({ success: true, error: null });
    expect(requirePermission).toHaveBeenCalledWith("core.tasks.read");
    expect(rpcTask).toHaveBeenLastCalledWith(
      "update_assigned_business_task_status_for_current_user",
      {
        p_organization_id: organizationId,
        p_task_id: taskId,
        p_status: "in_progress",
      },
    );
    expect(rpcTask).not.toHaveBeenCalledWith(
      "update_business_task_for_current_user",
      expect.anything(),
    );
  });

  it("does not allow an employee to update a task assigned to someone else", async () => {
    const formData = createForm();
    formData.set("id", taskId);
    formData.set("origin_product_code", "business_os");
    formData.set("status", "in_progress");
    hasPermission.mockResolvedValue(false);
    rpcTask.mockResolvedValueOnce({
      data: [{
        id: taskId,
        status: "open",
        assigned_to_user_id: "923e4567-e89b-42d3-a456-426614174003",
      }],
      error: null,
    });

    const result = await updateBusinessTask(
      { success: false, error: null },
      formData,
    );

    expect(result).toEqual({
      success: false,
      error: "You can update only tasks assigned to you.",
    });
    expect(rpcTask).toHaveBeenCalledTimes(1);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("links a new Business OS task to the selected customer or supplier", async () => {
    const accountId = "923e4567-e89b-42d3-a456-426614174003";
    const formData = createForm();
    formData.set("origin_product_code", "business_os");
    formData.set("business_account_id", accountId);
    rpcTask
      .mockResolvedValueOnce({ data: taskId, error: null })
      .mockResolvedValueOnce({ data: taskId, error: null });

    const result = await createBusinessTask(
      { success: false, error: null },
      formData,
    );

    expect(result).toEqual({ success: true, error: null });
    expect(rpcTask).toHaveBeenNthCalledWith(
      1,
      "create_business_task_for_current_user",
      expect.objectContaining({ p_organization_id: organizationId }),
    );
    expect(rpcTask).toHaveBeenNthCalledWith(
      2,
      "set_business_task_account_for_current_user",
      {
        p_organization_id: organizationId,
        p_task_id: taskId,
        p_account_id: accountId,
      },
    );
    expect(revalidatePath).toHaveBeenCalledWith("/business/accounts");
  });

  it("updates the account link when editing a Business OS task", async () => {
    const accountId = "923e4567-e89b-42d3-a456-426614174003";
    const formData = createForm();
    formData.set("id", taskId);
    formData.set("origin_product_code", "business_os");
    formData.set("status", "in_progress");
    formData.set("business_account_id", accountId);
    rpcTask
      .mockResolvedValueOnce({ data: taskId, error: null })
      .mockResolvedValueOnce({ data: taskId, error: null });

    const result = await updateBusinessTask(
      { success: false, error: null },
      formData,
    );

    expect(result).toEqual({ success: true, error: null });
    expect(rpcTask).toHaveBeenLastCalledWith(
      "set_business_task_account_for_current_user",
      {
        p_organization_id: organizationId,
        p_task_id: taskId,
        p_account_id: accountId,
      },
    );
  });

  it("reports a partial failure when the task is created but the account link fails", async () => {
    const accountId = "923e4567-e89b-42d3-a456-426614174003";
    const formData = createForm();
    formData.set("origin_product_code", "business_os");
    formData.set("business_account_id", accountId);
    rpcTask
      .mockResolvedValueOnce({ data: taskId, error: null })
      .mockResolvedValueOnce({
        data: null,
        error: { code: "23514", message: "account link rejected" },
      });

    const result = await createBusinessTask(
      { success: false, error: null },
      formData,
    );

    expect(result.success).toBe(false);
    expect(result.error).toContain(
      "The task was created, but the account link failed",
    );
    expect(revalidatePath).toHaveBeenCalledWith("/business/tasks");
  });
});
