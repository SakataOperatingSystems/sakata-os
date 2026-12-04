import { describe, expect, it } from "vitest";
import {
  isAccountStatus,
  isAccountType,
  normalizeOptionalUuid,
  validateAccountInput,
} from "@/app/business/accounts/validation";

function accountForm(overrides: Record<string, string> = {}): FormData {
  const formData = new FormData();
  formData.set("account_type", "supplier");
  formData.set("name", "  Fixture Supplier  ");
  formData.set("contact_name", "  Sam Supplier ");
  formData.set("contact_email", "sam@supplier.example");
  formData.set("notes", "  Facilities context. ");
  formData.set("status", "active");

  for (const [key, value] of Object.entries(overrides)) {
    if (value === "") {
      formData.delete(key);
    } else {
      formData.set(key, value);
    }
  }

  return formData;
}

describe("business account validation", () => {
  it("normalizes a valid supplier registration", () => {
    expect(validateAccountInput(accountForm(), { requireStatus: false })).toEqual({
      accountType: "supplier",
      name: "Fixture Supplier",
      contactName: "Sam Supplier",
      contactEmail: "sam@supplier.example",
      notes: "Facilities context.",
      status: "active",
    });
  });

  it("keeps customer and supplier types distinct and rejects unknown types", () => {
    expect(isAccountType("customer")).toBe(true);
    expect(isAccountType("supplier")).toBe(true);
    expect(isAccountType("partner")).toBe(false);
    expect(isAccountStatus("inactive")).toBe(true);
    expect(isAccountStatus("archived")).toBe(false);

    expect(() =>
      validateAccountInput(accountForm({ account_type: "partner" }), {
        requireStatus: false,
      }),
    ).toThrow("Choose customer or supplier");
  });

  it("requires a bounded account name", () => {
    expect(() =>
      validateAccountInput(accountForm({ name: "   " }), {
        requireStatus: false,
      }),
    ).toThrow("Account name is required");

    expect(() =>
      validateAccountInput(accountForm({ name: "x".repeat(161) }), {
        requireStatus: false,
      }),
    ).toThrow("must not exceed 160 characters");
  });

  it("treats blank optional contact fields as absent and rejects a malformed email", () => {
    expect(
      validateAccountInput(
        accountForm({ contact_name: "", contact_email: "", notes: "" }),
        { requireStatus: false },
      ),
    ).toMatchObject({
      contactName: null,
      contactEmail: null,
      notes: null,
    });

    expect(() =>
      validateAccountInput(accountForm({ contact_email: "not-an-email" }), {
        requireStatus: false,
      }),
    ).toThrow("Enter a valid contact email address");
  });

  it("requires an explicit valid status when updating an account", () => {
    expect(() =>
      validateAccountInput(accountForm({ status: "" }), {
        requireStatus: true,
      }),
    ).toThrow("Choose active or inactive");

    expect(
      validateAccountInput(accountForm({ status: "inactive" }), {
        requireStatus: true,
      }).status,
    ).toBe("inactive");
  });

  it("normalizes optional account identifiers for task links", () => {
    expect(
      normalizeOptionalUuid(
        "823e4567-e89b-42d3-a456-426614174002",
        "account",
      ),
    ).toBe("823e4567-e89b-42d3-a456-426614174002");
    expect(normalizeOptionalUuid("", "account")).toBeNull();
    expect(() => normalizeOptionalUuid("not-a-uuid", "account")).toThrow(
      "Invalid account selection",
    );
  });
});
