"use client";

import { useActionState } from "react";
import { createAccount, updateAccount } from "./actions";
import {
  ACCOUNT_STATUS_LABELS,
  ACCOUNT_TYPE_LABELS,
  type AccountStatus,
  type AccountType,
} from "./validation";

type AccountFormAccount = {
  id: string;
  account_type: AccountType;
  name: string;
  contact_name: string | null;
  contact_email: string | null;
  notes: string | null;
  status: AccountStatus;
};

const initialState = {
  success: false,
  error: null,
};

export default function AccountForm({
  account,
}: {
  account?: AccountFormAccount;
}) {
  const isEditing = Boolean(account);
  const [state, formAction, pending] = useActionState(
    isEditing ? updateAccount : createAccount,
    initialState,
  );

  return (
    <form
      action={formAction}
      className="space-y-5 rounded-2xl border border-slate-800 bg-slate-950/60 p-6"
    >
      {isEditing && (
        <>
          <input type="hidden" name="account_id" value={account?.id ?? ""} />
          <input
            type="hidden"
            name="account_type"
            value={account?.account_type ?? "customer"}
          />
        </>
      )}

      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-violet-300">
          {isEditing ? "Edit Account" : "Register Account"}
        </p>
        <h2 className="mt-2 text-xl font-semibold text-slate-100">
          {isEditing ? "Update customer or supplier" : "Register a customer or supplier"}
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          {isEditing
            ? "Account type cannot be changed after registration."
            : "Accounts are organisation-scoped and can be linked to operational work."}
        </p>
      </div>

      {state.error && (
        <div
          role="alert"
          className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3"
        >
          <p className="text-sm font-medium text-red-300">{state.error}</p>
        </div>
      )}

      {state.success && (
        <div
          role="status"
          className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3"
        >
          <p className="text-sm font-medium text-emerald-300">
            Customer or supplier saved successfully.
          </p>
        </div>
      )}

      {!isEditing ? (
        <div>
          <label
            htmlFor="account-type"
            className="block text-sm font-medium text-slate-300"
          >
            Account type
          </label>
          <select
            id="account-type"
            name="account_type"
            required
            defaultValue="customer"
            className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm text-white outline-none transition focus:border-violet-500"
          >
            <option value="customer">Customer</option>
            <option value="supplier">Supplier</option>
          </select>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-800 bg-slate-900 px-4 py-3">
          <p className="text-xs uppercase tracking-wider text-slate-500">
            Account type
          </p>
          <p className="mt-1 text-sm font-medium text-slate-200">
            {account
              ? ACCOUNT_TYPE_LABELS[account.account_type]
              : "Account"}
          </p>
        </div>
      )}

      <div>
        <label
          htmlFor="account-name"
          className="block text-sm font-medium text-slate-300"
        >
          Organisation or account name
        </label>
        <input
          id="account-name"
          name="name"
          type="text"
          required
          maxLength={160}
          defaultValue={account?.name ?? ""}
          className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm text-white outline-none transition focus:border-violet-500"
          placeholder="e.g. Lakeside Supplies Ltd"
        />
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        <div>
          <label
            htmlFor="account-contact-name"
            className="block text-sm font-medium text-slate-300"
          >
            Contact name
          </label>
          <input
            id="account-contact-name"
            name="contact_name"
            type="text"
            maxLength={120}
            defaultValue={account?.contact_name ?? ""}
            className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm text-white outline-none transition focus:border-violet-500"
            placeholder="Optional primary contact"
          />
        </div>

        <div>
          <label
            htmlFor="account-contact-email"
            className="block text-sm font-medium text-slate-300"
          >
            Contact email
          </label>
          <input
            id="account-contact-email"
            name="contact_email"
            type="email"
            maxLength={254}
            defaultValue={account?.contact_email ?? ""}
            className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm text-white outline-none transition focus:border-violet-500"
            placeholder="Optional contact email"
          />
        </div>
      </div>

      <div>
        <label
          htmlFor="account-notes"
          className="block text-sm font-medium text-slate-300"
        >
          Notes
        </label>
        <textarea
          id="account-notes"
          name="notes"
          rows={4}
          maxLength={2000}
          defaultValue={account?.notes ?? ""}
          className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm text-white outline-none transition focus:border-violet-500"
          placeholder="Operational context that managers should retain."
        />
        <p className="mt-2 text-xs text-slate-500">
          Contact details and notes are visible to account managers only.
        </p>
      </div>

      <div>
        <label
          htmlFor="account-status"
          className="block text-sm font-medium text-slate-300"
        >
          Status
        </label>
        <select
          id="account-status"
          name="status"
          defaultValue={account?.status ?? "active"}
          className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm text-white outline-none transition focus:border-violet-500"
        >
          {Object.entries(ACCOUNT_STATUS_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <p className="mt-2 text-xs text-slate-500">
          Inactive accounts remain in history but are marked unavailable for
          new work.
        </p>
      </div>

      <button
        type="submit"
        disabled={pending}
        className="inline-flex w-full items-center justify-center rounded-xl bg-violet-300 px-5 py-3 text-sm font-semibold text-slate-950 transition hover:bg-violet-200 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {pending
          ? "Saving..."
          : isEditing
            ? "Save Account"
            : "Register Account"}
      </button>
    </form>
  );
}
