export const ACCOUNT_TYPES = ["customer", "supplier"] as const;
export const ACCOUNT_STATUSES = ["active", "inactive"] as const;

export type AccountType = (typeof ACCOUNT_TYPES)[number];
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  customer: "Customer",
  supplier: "Supplier",
};

export const ACCOUNT_STATUS_LABELS: Record<AccountStatus, string> = {
  active: "Active",
  inactive: "Inactive",
};

export function isAccountType(value: string): value is AccountType {
  return ACCOUNT_TYPES.includes(value as AccountType);
}

export function isAccountStatus(value: string): value is AccountStatus {
  return ACCOUNT_STATUSES.includes(value as AccountStatus);
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const EMAIL_PATTERN =
  /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i;

export interface AccountInput {
  accountType: AccountType;
  name: string;
  contactName: string | null;
  contactEmail: string | null;
  notes: string | null;
  status: AccountStatus;
}

export function normalizeOptionalUuid(
  value: FormDataEntryValue | null,
  label: string,
): string | null {
  const candidate = String(value ?? "").trim();

  if (!candidate) {
    return null;
  }

  if (!UUID_PATTERN.test(candidate)) {
    throw new Error(`Invalid ${label.toLowerCase()} selection.`);
  }

  return candidate;
}

function optionalText(
  value: FormDataEntryValue | null,
  label: string,
  maxLength: number,
): string | null {
  const candidate = String(value ?? "").trim();

  if (!candidate) {
    return null;
  }

  if (candidate.length > maxLength) {
    throw new Error(`${label} must not exceed ${maxLength} characters.`);
  }

  return candidate;
}

export function validateAccountInput(
  formData: FormData,
  options: { requireStatus: boolean },
): AccountInput {
  const accountType = String(formData.get("account_type") ?? "");
  if (!isAccountType(accountType)) {
    throw new Error("Choose customer or supplier as the account type.");
  }

  const name = String(formData.get("name") ?? "").trim();
  if (!name) {
    throw new Error("Account name is required.");
  }
  if (name.length > 160) {
    throw new Error("Account name must not exceed 160 characters.");
  }

  const contactName = optionalText(
    formData.get("contact_name"),
    "Contact name",
    120,
  );
  const contactEmail = optionalText(
    formData.get("contact_email"),
    "Contact email",
    254,
  );

  if (contactEmail && !EMAIL_PATTERN.test(contactEmail)) {
    throw new Error("Enter a valid contact email address.");
  }

  const notes = optionalText(formData.get("notes"), "Notes", 2000);

  const requestedStatus = String(formData.get("status") ?? "");
  if (options.requireStatus && !isAccountStatus(requestedStatus)) {
    throw new Error("Choose active or inactive as the account status.");
  }

  const status: AccountStatus = options.requireStatus
    ? (requestedStatus as AccountStatus)
    : "active";

  return {
    accountType,
    name,
    contactName,
    contactEmail,
    notes,
    status,
  };
}
