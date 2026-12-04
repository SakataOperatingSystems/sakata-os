import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireControlPlaneAccess: vi.fn(),
  createClient: vi.fn(),
  rpc: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
}));
vi.mock("@/app/lib/auth/authorization", () => ({
  requireControlPlaneAccess: mocks.requireControlPlaneAccess,
}));
vi.mock("@/app/lib/supabase/server", () => ({
  createClient: mocks.createClient,
}));

import { deployOrganizationProduct } from "../app/control/organizations/actions";

describe("organization product deployment action", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireControlPlaneAccess.mockResolvedValue(undefined);
    mocks.rpc.mockResolvedValue({
      data: {
        success: true,
        already_deployed: false,
        organization_product_id: "assignment-id",
        product_code: "business_os",
        product_name: "SAKATA Business OS",
        active_module_count: 12,
      },
      error: null,
    });
    mocks.createClient.mockResolvedValue({ rpc: mocks.rpc });
  });

  it("blocks unauthorized callers before invoking the deployment RPC", async () => {
    mocks.requireControlPlaneAccess.mockRejectedValue(
      new Error("Forbidden: platform control access required"),
    );

    await expect(
      deployOrganizationProduct(
        "123e4567-e89b-42d3-a456-426614174000",
        "business_os",
      ),
    ).rejects.toThrow("platform control access required");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("uses the authorized deployment RPC and refreshes organization applications", async () => {
    const organizationId = "123e4567-e89b-42d3-a456-426614174000";

    await expect(
      deployOrganizationProduct(organizationId, " business_os "),
    ).resolves.toMatchObject({
      organization_product_id: "assignment-id",
      active_module_count: 12,
    });

    expect(mocks.rpc).toHaveBeenCalledWith(
      "deploy_product_to_organization",
      {
        p_organization_id: organizationId,
        p_product_code: "business_os",
      },
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/applications");
    expect(mocks.revalidatePath).toHaveBeenCalledWith(
      `/control/organizations/${organizationId}`,
    );
  });

  it("rejects malformed target organizations before deployment", async () => {
    await expect(
      deployOrganizationProduct("not-an-organization", "business_os"),
    ).rejects.toThrow("A valid organization ID is required.");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("surfaces deployment RPC failures", async () => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: { message: "Platform control access required" },
    });

    await expect(
      deployOrganizationProduct(
        "123e4567-e89b-42d3-a456-426614174000",
        "business_os",
      ),
    ).rejects.toThrow("Product deployment failed: Platform control access required");
  });
});
