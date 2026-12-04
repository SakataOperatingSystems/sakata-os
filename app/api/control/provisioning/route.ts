import { NextResponse } from "next/server";
import { DEPLOYABLE_PRODUCT_CODES } from "@/app/control/catalog/module-destinations";
import { createClient } from "@/app/lib/supabase/server";

type ProvisioningDirectoryOrganization = {
  organization_id: string;
  organization_name: string;
  organization_slug: string;
  organization_type: string;
  organization_status: string;
  deployments: {
    product_code: string;
    product_name: string;
    status: string;
  }[];
};

function jsonResponse(
  body: Record<string, unknown>,
  status = 200,
): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}

function isPlatformAccessError(error: { message?: string }): boolean {
  return (
    typeof error.message === "string" &&
    error.message.includes("Platform control access required")
  );
}

export async function GET() {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc(
      "get_platform_provisioning_directory",
    );

    if (error) {
      if (isPlatformAccessError(error)) {
        return jsonResponse({ error: "Platform control access required" }, 403);
      }
      console.error("Provisioning directory failed:", error.message);
      return jsonResponse(
        { error: "Unable to load the platform provisioning directory." },
        500,
      );
    }

    return jsonResponse({
      organizations: (data ?? []) as ProvisioningDirectoryOrganization[],
    });
  } catch (error) {
    console.error("Provisioning directory failed:", error);
    return jsonResponse(
      { error: "Unable to load the platform provisioning directory." },
      500,
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      organizationId?: unknown;
      productCode?: unknown;
    };

    const organizationId =
      typeof body.organizationId === "string" ? body.organizationId.trim() : "";
    const productCode =
      typeof body.productCode === "string" ? body.productCode.trim() : "";

    if (!organizationId) {
      return jsonResponse({ error: "Organization ID is required." }, 400);
    }

    if (
      !DEPLOYABLE_PRODUCT_CODES.includes(
        productCode as (typeof DEPLOYABLE_PRODUCT_CODES)[number],
      )
    ) {
      return jsonResponse(
        { error: "This product has no implemented workspace to deploy." },
        400,
      );
    }

    const supabase = await createClient();
    const { data, error } = await supabase.rpc("deploy_product_to_organization", {
      p_organization_id: organizationId,
      p_product_code: productCode,
    });

    if (error) {
      if (error.message.includes("Authentication required")) {
        return jsonResponse({ error: "Authentication required." }, 401);
      }
      if (isPlatformAccessError(error)) {
        return jsonResponse({ error: "Platform control access required" }, 403);
      }
      return jsonResponse({ error: error.message }, 400);
    }

    return jsonResponse({ result: data ?? null });
  } catch (error) {
    console.error("Product deployment failed:", error);
    return jsonResponse({ error: "Product deployment failed." }, 500);
  }
}
