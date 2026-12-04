import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  createClient,
  getOrganizationContext,
  hasPermission,
  revalidatePath,
  rpc,
} = vi.hoisted(() => ({
  createClient: vi.fn(),
  getOrganizationContext: vi.fn(),
  hasPermission: vi.fn(),
  revalidatePath: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("@/app/lib/auth/authorization", () => ({ hasPermission }));
vi.mock("@/app/lib/auth/organization-context", () => ({
  getOrganizationContext,
}));
vi.mock("@/app/lib/supabase/server", () => ({ createClient }));

import { createAccount, updateAccount } from "@/app/business/accounts/actions";

const organizationId = "aa000000-0000-4000-8000-000000000001";
const accountId = "823e4567-e89b-42d3-a456-426614174002";

function createForm(): FormData {
  const formData = new FormData();
  formData.set("account_type", "supplier");
  formData.set("name", "  Lakeside Supplies  ");
  formData.set("contact_name", "  Lee Lakeside ");
  formData.set("contact_email", "lee@lakeside.example");
  formData.set("notes", "  Facilities supplier. ");
  formData.set("status", "active");
  return formData;
}

function updateForm(): FormData {
  const formData = createForm();
  formData.set("account_id", accountId);
  return formData;
}

describe("business account actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    hasPermission.mockResolvedValue(true);
    getOrganizationContext.mockResolvedValue({ organizationId });
    rpc.mockResolvedValue({ data: accountId, error: null });
    createClient.mockResolvedValue({ rpc });
    revalidatePath.mockReturnValue(undefined);
  });

  it("creates a supplier through the governed RPC and refreshes account surfaces", async () => {
    const result = await createAccount(
      { success: false, error: null },
      createForm(),
    );

    expect(result).toEqual({ success: true, error: null });
    expect(rpc).toHaveBeenCalledWith(
      "create_business_account_for_current_user",
      {
        p_organization_id: organizationId,
        p_account_type: "supplier",
        p_name: "Lakeside Supplies",
        p_contact_name: "Lee Lakeside",
        p_contact_email: "lee@lakeside.example",
        p_notes: "Facilities supplier.",
      },
    );
    expect(revalidatePath).toHaveBeenCalledWith("/business/accounts");
    expect(revalidatePath).toHaveBeenCalledWith(
      `/business/accounts/${accountId}`,
    );
    expect(revalidatePath).toHaveBeenCalledWith(
      "/business/accounts/[accountId]",
      "page",
    );
    expect(revalidatePath).toHaveBeenCalledWith("/business/tasks");
  });

  it("does not write when the account management permission is absent", async () => {
    hasPermission.mockResolvedValue(false);

    const result = await createAccount(
      { success: false, error: null },
      createForm(),
    );

    expect(result.success).toBe(false);
    expect(result.error).toContain("account management permission");
    expect(rpc).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("validates account details before calling the database", async () => {
    const formData = createForm();
    formData.set("contact_email", "invalid");

    const result = await createAccount(
      { success: false, error: null },
      formData,
    );

    expect(result).toEqual({
      success: false,
      error: "Enter a valid contact email address.",
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("maps organization-scoped duplicate names to a clear message", async () => {
    rpc.mockResolvedValue({
      data: null,
      error: { code: "23505", message: "duplicate key value" },
    });

    const result = await createAccount(
      { success: false, error: null },
      createForm(),
    );

    expect(result).toEqual({
      success: false,
      error:
        "An account of this type already uses this name in the organization.",
    });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("updates an existing account through the governed RPC", async () => {
    const result = await updateAccount(
      { success: false, error: null },
      updateForm(),
    );

    expect(result).toEqual({ success: true, error: null });
    expect(rpc).toHaveBeenCalledWith(
      "update_business_account_for_current_user",
      {
        p_organization_id: organizationId,
        p_account_id: accountId,
        p_name: "Lakeside Supplies",
        p_contact_name: "Lee Lakeside",
        p_contact_email: "lee@lakeside.example",
        p_notes: "Facilities supplier.",
        p_status: "active",
      },
    );
    expect(revalidatePath).toHaveBeenCalledWith(
      `/business/accounts/${accountId}`,
    );
  });

  it("rejects an update without an account identifier", async () => {
    const formData = createForm();

    const result = await updateAccount(
      { success: false, error: null },
      formData,
    );

    expect(result).toEqual({
      success: false,
      error: "Account ID is required.",
    });
    expect(rpc).not.toHaveBeenCalled();
  });
});
