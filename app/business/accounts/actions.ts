"use server";

import { revalidatePath } from "next/cache";
import { hasPermission } from "@/app/lib/auth/authorization";
import { getOrganizationContext } from "@/app/lib/auth/organization-context";
import { createClient } from "@/app/lib/supabase/server";
import { normalizeOptionalUuid, validateAccountInput } from "./validation";

export type AccountActionState = {
  success: boolean;
  error: string | null;
};

function getErrorMessage(
  error: { code?: string; message?: string } | unknown,
): string {
  if (typeof error === "object" && error !== null && "code" in error) {
    if (error.code === "23505") {
      return "An account of this type already uses this name in the organization.";
    }

    if (error.code === "42501") {
      return "You do not have permission to change this customer or supplier.";
    }

    if (error.code === "22023") {
      const message = (error as { message?: unknown }).message;
      return typeof message === "string"
        ? message
        : "Check the account details and try again.";
    }

    if (error.code === "23514") {
      return "The account link violates the organization rules.";
    }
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

  return "Failed to save the customer or supplier.";
}

async function assertCanManageAccounts(): Promise<string | null> {
  if (!(await hasPermission("business.accounts.manage"))) {
    return "Managing customer and supplier accounts requires the account management permission.";
  }

  return null;
}

function revalidateAccountSurfaces(accountId?: string): void {
  revalidatePath("/business/accounts");
  if (accountId) {
    revalidatePath(`/business/accounts/${accountId}`);
  }
  revalidatePath("/business/accounts/[accountId]", "page");
  revalidatePath("/business");
  revalidatePath("/business/tasks");
  revalidatePath("/control/tasks");
}

export async function createAccount(
  _previousState: AccountActionState,
  formData: FormData,
): Promise<AccountActionState> {
  try {
    const permissionError = await assertCanManageAccounts();
    if (permissionError) {
      return { success: false, error: permissionError };
    }

    const input = validateAccountInput(formData, { requireStatus: false });
    const { organizationId } = await getOrganizationContext();
    const supabase = await createClient();

    const { data, error } = await supabase.rpc(
      "create_business_account_for_current_user",
      {
        p_organization_id: organizationId,
        p_account_type: input.accountType,
        p_name: input.name,
        p_contact_name: input.contactName,
        p_contact_email: input.contactEmail,
        p_notes: input.notes,
      },
    );

    if (error) {
      return { success: false, error: getErrorMessage(error) };
    }

    if (!data) {
      return {
        success: false,
        error: "The customer or supplier could not be created.",
      };
    }

    revalidateAccountSurfaces(String(data));
    return { success: true, error: null };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}

export async function updateAccount(
  _previousState: AccountActionState,
  formData: FormData,
): Promise<AccountActionState> {
  try {
    const permissionError = await assertCanManageAccounts();
    if (permissionError) {
      return { success: false, error: permissionError };
    }

    const accountId = normalizeOptionalUuid(
      formData.get("account_id"),
      "account",
    );

    if (!accountId) {
      return { success: false, error: "Account ID is required." };
    }

    const input = validateAccountInput(formData, { requireStatus: true });
    const { organizationId } = await getOrganizationContext();
    const supabase = await createClient();

    const { data, error } = await supabase.rpc(
      "update_business_account_for_current_user",
      {
        p_organization_id: organizationId,
        p_account_id: accountId,
        p_name: input.name,
        p_contact_name: input.contactName,
        p_contact_email: input.contactEmail,
        p_notes: input.notes,
        p_status: input.status,
      },
    );

    if (error) {
      return { success: false, error: getErrorMessage(error) };
    }

    if (!data) {
      return {
        success: false,
        error: "The customer or supplier could not be updated.",
      };
    }

    revalidateAccountSurfaces(accountId);
    return { success: true, error: null };
  } catch (error) {
    return { success: false, error: getErrorMessage(error) };
  }
}
