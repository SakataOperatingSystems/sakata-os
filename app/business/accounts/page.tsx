import Link from "next/link";
import { hasPermission } from "@/app/lib/auth/authorization";
import { getOrganizationContext } from "@/app/lib/auth/organization-context";
import { createClient } from "@/app/lib/supabase/server";
import AccountForm from "./form";
import {
  ACCOUNT_STATUS_LABELS,
  ACCOUNT_TYPE_LABELS,
  isAccountStatus,
  isAccountType,
  type AccountStatus,
  type AccountType,
} from "./validation";

type BusinessAccount = {
  id: string;
  organization_id: string;
  account_type: AccountType;
  name: string;
  contact_name: string | null;
  contact_email: string | null;
  notes: string | null;
  status: AccountStatus;
  created_at: string;
  updated_at: string;
};

type BusinessTask = {
  id: string;
  status: string;
  business_account_id: string | null;
};

type SearchParams = Promise<{
  q?: string | string[];
  type?: string | string[];
  status?: string | string[];
}>;

function firstValue(value: string | string[] | undefined): string {
  return typeof value === "string" ? value : "";
}

function formatDate(value: string): string {
  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : new Intl.DateTimeFormat("en-GB", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "UTC",
      }).format(date);
}

export default async function BusinessAccountsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const canRead = await hasPermission("business.accounts.read");
  const canManage = await hasPermission("business.accounts.manage");

  if (!canRead) {
    return (
      <main className="min-h-screen bg-slate-950 px-6 py-10 text-white">
        <div className="mx-auto max-w-3xl rounded-2xl border border-slate-800 bg-slate-900 p-8">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
            Business Accounts
          </p>
          <h1 className="mt-2 text-2xl font-semibold">
            Customer and supplier accounts are not available to your role
          </h1>
          <p className="mt-3 text-sm leading-6 text-slate-400">
            Your role does not include the Business OS account permission. Ask
            an organisation administrator to grant access if you need it.
          </p>
          <Link
            href="/business"
            className="mt-6 inline-flex rounded-xl bg-violet-300 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-violet-200"
          >
            Return to Business OS
          </Link>
        </div>
      </main>
    );
  }

  const filters = await searchParams;
  const search = firstValue(filters.q).trim().slice(0, 100);
  const requestedType = firstValue(filters.type);
  const requestedStatus = firstValue(filters.status);
  const typeFilter = isAccountType(requestedType) ? requestedType : "all";
  const statusFilter = isAccountStatus(requestedStatus)
    ? requestedStatus
    : "all";
  const filtersActive =
    search.length > 0 || typeFilter !== "all" || statusFilter !== "all";

  const { organizationId, organization } = await getOrganizationContext();
  const supabase = await createClient();

  const { data: filteredData, error: accountsError } = await supabase.rpc(
    "get_business_accounts_for_current_user",
    {
      p_organization_id: organizationId,
      p_account_type: typeFilter === "all" ? null : typeFilter,
      p_status: statusFilter === "all" ? null : statusFilter,
      p_search: search || null,
    },
  );

  if (accountsError) {
    throw new Error(
      `Failed to load customer and supplier accounts: ${accountsError.message}`,
    );
  }

  let allAccounts = (filteredData ?? []) as BusinessAccount[];

  if (filtersActive) {
    const { data: allData, error: allError } = await supabase.rpc(
      "get_business_accounts_for_current_user",
      {
        p_organization_id: organizationId,
        p_account_type: null,
        p_status: null,
        p_search: null,
      },
    );

    if (allError) {
      throw new Error(
        `Failed to load account summary: ${allError.message}`,
      );
    }

    allAccounts = (allData ?? []) as BusinessAccount[];
  }

  const accounts = (filteredData ?? []) as BusinessAccount[];

  const { data: taskData, error: tasksError } = await supabase.rpc(
    "get_business_tasks_for_current_user",
    {
      p_organization_id: organizationId,
      p_search: null,
      p_status: null,
      p_priority: null,
    },
  );

  if (tasksError) {
    throw new Error(
      `Failed to load linked operational work: ${tasksError.message}`,
    );
  }

  const tasks = (taskData ?? []) as BusinessTask[];
  const linkedTaskCount = new Map<string, number>();
  for (const task of tasks) {
    if (task.business_account_id) {
      linkedTaskCount.set(
        task.business_account_id,
        (linkedTaskCount.get(task.business_account_id) ?? 0) + 1,
      );
    }
  }

  const customerCount = allAccounts.filter(
    (account) => account.account_type === "customer",
  ).length;
  const supplierCount = allAccounts.filter(
    (account) => account.account_type === "supplier",
  ).length;
  const activeCount = allAccounts.filter(
    (account) => account.status === "active",
  ).length;

  return (
    <main className="min-h-screen bg-slate-950 px-6 py-10 text-white">
      <div className="mx-auto max-w-7xl">
        <header className="mb-8">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-violet-300">
            SAKATA BUSINESS OS · BUSINESS ACCOUNTS
          </p>
          <div className="mt-3 flex flex-col justify-between gap-5 md:flex-row md:items-end">
            <div>
              <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
                Customers &amp; suppliers
              </h1>
              <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-400">
                Organisation-scoped customer and supplier records for{" "}
                <span className="font-medium text-slate-200">
                  {organization.name}
                </span>
                . Accounts can be linked to Business OS work so their activity
                and history remain attributable.
              </p>
            </div>
            <div className="rounded-xl border border-violet-400/20 bg-violet-950/30 px-4 py-3">
              <p className="text-xs uppercase tracking-wider text-slate-500">
                Access scope
              </p>
              <p className="mt-1 font-semibold text-violet-100">
                {canManage ? "Account manager" : "Linked accounts only"}
              </p>
              <p className="text-xs text-slate-500">
                {canManage
                  ? "All accounts in this organisation"
                  : "Accounts linked to your assigned tasks"}
              </p>
            </div>
          </div>
        </header>

        <section
          aria-label="Business account summary"
          className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
        >
          {[
            { label: "Customers", value: customerCount },
            { label: "Suppliers", value: supplierCount },
            { label: "Active accounts", value: activeCount },
            { label: "Linked tasks", value: tasks.filter((task) => task.business_account_id).length },
          ].map((card) => (
            <div
              key={card.label}
              className="rounded-2xl border border-slate-800 bg-slate-900 p-5"
            >
              <p className="text-sm text-slate-400">{card.label}</p>
              <p className="mt-2 text-3xl font-bold tabular-nums text-white">
                {card.value}
              </p>
            </div>
          ))}
        </section>

        {!canManage && (
          <p className="mb-8 rounded-xl border border-slate-800 bg-slate-900 px-5 py-4 text-sm leading-6 text-slate-400">
            You can view accounts linked to tasks assigned to you. Contact
            details, notes and account management are restricted to account
            managers.
          </p>
        )}

        <div
          className={
            canManage
              ? "grid gap-8 xl:grid-cols-[minmax(0,1fr)_420px]"
              : "grid gap-8"
          }
        >
          <section aria-labelledby="account-register-heading" className="min-w-0">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 id="account-register-heading" className="text-xl font-semibold">
                  Account register
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  {accounts.length}{" "}
                  {accounts.length === 1 ? "account" : "accounts"} matching the
                  current filters
                </p>
              </div>
            </div>

            <form
              method="get"
              action="/business/accounts"
              className="mb-5 grid gap-3 sm:grid-cols-[minmax(0,1fr)_160px_150px_auto]"
            >
              <label className="sr-only" htmlFor="account-search">
                Search account names
              </label>
              <input
                id="account-search"
                type="search"
                name="q"
                maxLength={100}
                defaultValue={search}
                placeholder="Search account names"
                className="rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-sm text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
              />
              <label className="sr-only" htmlFor="account-type-filter">
                Filter by account type
              </label>
              <select
                id="account-type-filter"
                name="type"
                defaultValue={typeFilter}
                className="rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-sm text-white focus:border-violet-400 focus:outline-none"
              >
                <option value="all">All types</option>
                <option value="customer">Customers</option>
                <option value="supplier">Suppliers</option>
              </select>
              <label className="sr-only" htmlFor="account-status-filter">
                Filter by account status
              </label>
              <select
                id="account-status-filter"
                name="status"
                defaultValue={statusFilter}
                className="rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-sm text-white focus:border-violet-400 focus:outline-none"
              >
                <option value="all">All statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
              <button
                type="submit"
                className="rounded-xl bg-violet-300 px-5 py-3 text-sm font-bold text-slate-950 transition hover:bg-violet-200"
              >
                Filter
              </button>
            </form>

            {filtersActive && (
              <p className="mb-4 text-xs text-slate-500">
                Filters are active.{" "}
                <Link
                  href="/business/accounts"
                  className="font-semibold text-violet-300 hover:text-violet-200"
                >
                  Clear filters
                </Link>
              </p>
            )}

            {accounts.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-900/50 p-8 text-center">
                <p className="font-semibold text-slate-200">
                  {filtersActive
                    ? "No accounts match these filters."
                    : canManage
                      ? "No customers or suppliers have been registered yet."
                      : "No accounts are linked to your assigned work yet."}
                </p>
                <p className="mt-2 text-sm text-slate-500">
                  {filtersActive
                    ? "Adjust the search or filters to see more accounts."
                    : canManage
                      ? "Register the first account using the form beside the register."
                      : "A manager must link an account to work assigned to you before it appears here."}
                </p>
              </div>
            ) : (
              <ul className="space-y-3">
                {accounts.map((account) => {
                  const linkedCount = linkedTaskCount.get(account.id) ?? 0;

                  return (
                    <li
                      key={account.id}
                      id={`account-${account.id}`}
                      className="scroll-mt-6 rounded-2xl border border-slate-800 bg-slate-900 p-5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              href={`/business/accounts/${account.id}`}
                              className="text-lg font-semibold text-slate-100 transition hover:text-violet-200"
                            >
                              {account.name}
                            </Link>
                            <span
                              className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                                account.account_type === "customer"
                                  ? "bg-sky-500/10 text-sky-300"
                                  : "bg-amber-500/10 text-amber-300"
                              }`}
                            >
                              {ACCOUNT_TYPE_LABELS[account.account_type]}
                            </span>
                            <span
                              className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                                account.status === "active"
                                  ? "bg-emerald-500/10 text-emerald-300"
                                  : "bg-slate-800 text-slate-400"
                              }`}
                            >
                              {ACCOUNT_STATUS_LABELS[account.status]}
                            </span>
                          </div>

                          {canManage &&
                            (account.contact_name || account.contact_email) && (
                              <p className="mt-2 text-sm text-slate-400">
                                {[account.contact_name, account.contact_email]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </p>
                            )}

                          <p className="mt-2 text-xs text-slate-500">
                            {linkedCount}{" "}
                            {linkedCount === 1 ? "linked task" : "linked tasks"}{" "}
                            · Updated {formatDate(account.updated_at)}
                          </p>
                        </div>

                        <Link
                          href={`/business/accounts/${account.id}`}
                          className="rounded-xl border border-slate-700 bg-slate-950 px-4 py-2 text-sm font-semibold text-slate-200 transition hover:border-violet-400 hover:text-violet-200"
                        >
                          View account
                        </Link>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {canManage && (
            <aside id="new-account" className="scroll-mt-6">
              <AccountForm />
            </aside>
          )}
        </div>
      </div>
    </main>
  );
}
