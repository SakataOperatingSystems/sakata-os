# SAKATA OS Execution State

**Updated:** 2026-11-16

## Preview readiness verification (2026-12-12)

- The public HTTPS Vercel Preview is reachable and the owner session previously
  loaded the School OS command center. Authenticated navigation reached School OS
  admissions, academic periods, classes, and academic structure. This verifies
  those route responses in that session, not the entire product catalogue.
- A Preview-only SQL audit found the organization-scoped `organization_admin`
  role had the platform-only `platform.control.read` permission. Removed that
  single role-permission row in the verified `sakata-os-preview` project.
  Follow-up query returned zero organization-scoped roles with platform
  permissions; the separate platform administrator grant remained present.
  Production was not changed.
- A Preview-only synthetic academic period and academic structure were saved
  through the authenticated application. Class creation then exposed a source
  defect: its form collected free-text education/class levels while the server
  action requires organization-owned academic-structure IDs. The form now
  selects active organization-scoped education and class levels and disables
  submission until a valid structure is selected. This source fix has not yet
  been deployed to Preview.
- A real Preview admissions submission was rejected by the existing atomic
  database RPC with `The active student_admission workflow is not configured
  for this organization.` A read-only Preview query confirmed there are no
  `student_admission` workflow definitions. No admission record was created.
  The existing authenticated workflow-management UI is the supported
  configuration path; the current browser session expired before it could be
  configured and verified. Do not create an admission outside the configured
  workflow or report the student lifecycle as end-to-end operational.
- Verification after the class-form source change: all **307 tests across 44
  files** passed, `tsc --noEmit` passed, focused ESLint passed, the Next.js
  production build generated all 53 pages, and `git diff --check` passed.
  These checks do not prove Preview deployment, live RLS, or workflow execution.
- Password recovery remains unverified after the previously observed Supabase
  HTTP 429. Staff invitation, tenant-isolation integration tests, and a complete
  persisted student lifecycle remain unverified. The 16-product catalogue is
  not a claim that all 16 products are implemented.

## Education OS assessments and results (2026-12-03)

- Added `/school/assessments` and assessment detail routes for subject setup, class/period assessments, roster-based score/absence/exemption entry, moderation, correction returns, and result publication.
- Added organization-scoped `school_subjects`, `school_assessments`, and `school_assessment_results` schema source, permission/RLS policies, tenant-consistent foreign keys, mark validation, lifecycle serialization, complete-roster moderation checks, and audit events in `20261203230000_create_education_assessments.sql`.
- Access is permission-gated. Assessment reading/management/moderation/publication are assigned to organization administrators, school administrators, head teachers, and academic officers; teachers do not receive organization-wide assessment access because assigned-class authorization is not implemented.
- Scope is deliberately limited to assessment workflow. It does not implement report cards, a governed post-publication amendment path, class-scoped teacher access, or the rest of the Education OS portfolio.
- **Database/deployment status:** migration source has not been applied or verified against a database. Do not treat the routes or source-level tests as evidence that the tables, permissions, RLS, triggers, or RPC exist in any environment. Apply and exercise only against an isolated non-production database before considering release.
- **Verification status (2026-12-03):** all **305 tests across 43 files** passed; focused ESLint and `tsc --noEmit` passed; the Next.js production build passed and generated both assessment routes. These source-level checks do not prove live PostgreSQL behavior.

## Business OS task-origin MVP correction (2026-11-16)

- **Root cause:** Business OS and School OS reused the organization-wide task table. The Business dashboard and register filtered only by `organization_id`, so School OS workflow and bursar tasks appeared in Business OS. The catalogue also displayed every product capability with a green checkmark, even when no corresponding module route or implementation existed.
- **Product boundary:** `tasks.origin_product_code` records known origins. Migration `20261116140000` classifies only legacy tasks linked to an actual `student_admission_request` instance, matching organization admission row, and `student_admission` workflow definition. Workflow links without that positive evidence and all other ambiguous legacy rows remain `NULL`; they are not inferred from titles or silently reassigned, and do not appear in either product's ordinary task surfaces.
- **Trusted access and writes:** Authenticated direct `SELECT`, `INSERT`, and `UPDATE` privileges on `public.tasks` are revoked by migration `20261116150000`, and authenticated direct-read/update RLS policies are deny-all. Product-specific read and update RPCs require same-organization membership, the existing organization-scoped task permission, and an active deployment of the fixed origin product (Business OS additionally requires its active task-module assignment). Product wrappers do not accept a caller-selected origin. Existing authenticated create RPCs set origin server-side. Task origin remains immutable. The admission task-closure helper, which is intended for its trusted database trigger and has no standalone authorization checks, is no longer callable by authenticated clients; the trigger remains in place. Trusted security-definer workflows and service-role operations retain their database path; the migration is not forced-RLS and does not change those grants.
- **Product views:** Business OS dashboard, Business and School task registers, the School command center, and admission task details use product-scoped RPCs instead of direct task-table reads. The shared Control task page aggregates only the fixed-origin results for products the caller is authorized to access. Unclassified legacy rows remain stored with audit history but are excluded from ordinary product views. Task updates use fixed-origin RPCs, preserving lifecycle, completion timestamp, updated-at, assignee, and audit triggers.
- **Permission scope:** `core.tasks.read` and `core.tasks.manage` remain organization-scoped. The database couples these permissions to membership and an active deployment of the task's fixed-origin product; they do not grant direct table access. A user can invoke a given product RPC only when that product's deployment and task permission checks pass.
- **Catalogue claims:** Product definitions and module assignments remain visible as registry state. Capability descriptions now say “Planned” unless the Business OS task-ownership/deadline capability is implemented in this MVP; its UI label explicitly says runtime verification is pending. Other portfolio products and their intended scope are unchanged.
- **Migration / safety:** Apply `20261116140000_add_task_product_origin.sql` and then `20261116150000_enforce_task_product_access.sql` through the normal reviewed migration process before deploying this application revision. The first is additive and retains ambiguous legacy tasks. The second revokes authenticated direct task-table access while retaining narrowly fixed-origin RPCs and the trusted database workflow path. Neither migration has been applied to a database as part of this correction.
- **Verification limits:** Source-contract and mocked application tests verify fixed-origin RPC routing, deployment/permission checks, and tenant scoping but do not prove PostgreSQL execution, RLS/grant behavior, or trigger behavior. No isolated PostgreSQL instance is available; no migration integration run, authenticated browser session, or live database verification has occurred.

## Business OS organization deployment correction (2026-11-16)

- **Root cause:** Product catalogue definitions and their 12 product-to-module links describe what Business OS can be deployed; they do not enable it for an organization. `/applications` and the Business OS route gate require a separate active `organization_products` assignment for the selected organization. The reported state (School OS visible, Business OS not enabled) is consistent with the missing or non-active Business OS organization assignment.
- **Existing deployment boundary:** `deployOrganizationProduct` already called the platform-authorized `deploy_product_to_organization` RPC, which creates the organization-product assignment, copies active module assignments, and writes a deployment audit event. The action had no caller in the Control Plane UI. The organization detail page now exposes it only to platform-control users for active organizations, and only for active products not already assigned. The server action and database RPC remain authorization boundaries.
- **Visibility checks:** Application availability is now isolated in a tested helper. It requires the assignment to belong to the selected organization, the organization-product assignment and product definition to be active, and the current member to hold the application's read permission. Business OS still requires `core.tasks.read`; deployment does not grant application permissions.
- **Database migration / provisioning:** No migration is needed for the UI wiring if `20261025020000_create_authorized_product_deployment.sql` and the existing product/module catalogue migrations have already been applied. This task did not apply any migration or alter live records. Before a live deployment, verify the RPC exists; a platform administrator can then deploy Business OS from the organization detail page. Ensure an authorized organization role has `core.tasks.read` (and `core.tasks.manage` for task creation/editing); the pending `20261116130000_seed_task_role_permissions_and_completion_integrity.sql` migration is not live-verified or applied here.
- **Live status / remaining action:** No authenticated application session or database connection was available to create or verify the production assignment. The Control Plane deployment UI is now wired to the existing audited RPC. A platform administrator must open the active organization's Control Plane detail page, deploy `business_os`, then confirm the current member has `core.tasks.read`; refresh `/applications` and verify Business OS appears. If the RPC migration is not applied in that database, apply it through the approved non-production/release migration process first. The checked-out source renders the Business OS dashboard at `/business`; the reported deployed UI showing the registry on that route may indicate a stale or different deployed revision and should be checked when verifying the live deployment.
- **Tests:** Added coverage for selected-organization isolation, active deployment and product state, application read permissions, and platform-only deployment action behavior. These are automated application tests; they do not verify live database records or RPC availability.

## Business OS MVP security verification increment (2026-11-16)

- **Business OS entry point:** `/applications` now exposes Business OS only when it is actively assigned to the selected organization and the current member has `core.tasks.read`. `/business` independently verifies the active deployment and permission; `/business/tasks` reuses the shared task register.
- **Demonstrable workflow:** The organization dashboard reports exact counts for active, overdue, urgent, and completed tasks. The task register supports task creation, assignment to active organization members, priorities, deadlines, status updates, completion timestamps, and audit events through the existing shared task foundation. Task management controls are shown only to members with `core.tasks.manage`.
- **Tenant and permission boundary:** Task queries remain explicitly organization-scoped and use the authenticated Supabase client. `20261116120000_harden_task_access_and_lifecycle.sql` replaces the member-only task-read RLS policy with a tenant-and-`core.tasks.read` policy, validates assignees against active same-organization memberships and profiles, and enforces initial `open` status and permitted lifecycle transitions in the database. The source contains no other task SELECT policy after this replacement.
- **Role assignments:** `20260918022000_assign_task_permissions.sql` assigns task read/manage only to `organization_admin` roles that existed when it ran; it does not cover later-created roles or the separate School Administrator/Bursar roles. `20261116130000_seed_task_role_permissions_and_completion_integrity.sql` idempotently adds both permissions to active organization system roles with codes `organization_admin`, `school_administrator`, and `bursar`, and seeds the same permissions when these designated system roles are later created/reactivated. Other school roles do not receive these task permissions by this migration.
- **Task integrity:** The completion timestamp trigger now preserves the original completion timestamp when a completed task is edited, stamps first completion, and clears completion time when a task is reopened/cancelled. Active membership/profile checks apply when assigning or changing an assignee, so existing tasks remain editable if a previously assigned member later becomes inactive; an inactive member cannot be newly assigned. The task form also rejects invalid calendar dates rather than accepting JavaScript's date normalization.
- **Portfolio accuracy:** Business OS, Commerce OS, and Finance OS remain represented by their distinct catalogue scopes. The Business OS application explicitly labels the task workflow as this MVP's implementation and does not present its remaining catalogue capabilities as completed modules. No approval engine was added; the existing shared workflow implementation was left intact.
- **Migration / live database status:** Both security/role migrations are source-added but have **not** been applied or verified against a live database in this increment. Permission-backed RLS behavior, installed role assignments, trigger execution under actual grants/RLS, and lifecycle enforcement therefore remain **UNVERIFIED** until applied and tested against a non-production database.
- **Catalogue status:** Business OS is now marked **In development** with evidence limited to its organization-scoped task dashboard and workflow. The `Tasks & projects` catalogue destination links only to implemented Tasks; CRM, projects, approvals, and other catalogue capabilities remain unimplemented or unverified.
- **Demonstration prerequisite:** The last recorded live catalogue check found one active organization-product assignment, for School OS; an active Business OS assignment for a demonstration organization has not been verified. Do not bypass the deployment gate or create an assignment without the authorized organization decision.
- **Automated security contracts:** Source-level tests cover permission-gated reads, tenant predicates, active/inactive assignees, lifecycle rules, workflow and automation task creation, role assignment scope, timestamp/audit trigger definitions, and the absence of additional task SELECT policies. They do **not** execute PostgreSQL RLS/triggers.
- **Verification (2026-11-16):** After the active-assignee-trigger refinement, all **219 tests across 32 files** passed, standalone TypeScript checking passed, the production build passed and generated `/business` and `/business/tasks`, and repository-wide ESLint completed with **0 errors and 13 warnings in unrelated files**. `git diff --check` passed. Anonymous smoke checks against the production build returned **307 to `/login`** for both Business routes; this does not verify authenticated access. Local PostgreSQL is unavailable: Docker Desktop's PostgreSQL engine is not running, `psql` is absent, and `supabase db lint --local --fail-on error` could not connect to `127.0.0.1:54322`. Therefore PostgreSQL migration syntax/lint, authenticated database task execution, actual RLS/trigger behavior, and installed live role assignments remain **UNVERIFIED**. Do not treat source-contract or mocked action tests as proof of PostgreSQL behavior.

## Current implementation status

- **Brand identity:** SAKATA TECHNOLOGIES is the company; SAKATA OPERATING SYSTEMS is its multi-tenant product platform.
- **Control Plane portfolio:** A read-only live database query verified the 16 curated product identities against existing canonical code/name pairs. No aliases or duplicate product definitions were added.
- **Status distinction:** Registry lifecycle (`active`, `suspended`, `archived`) is separate from portfolio lifecycle, implementation readiness, prioritization, and organization assignment. School OS and Business OS are marked in development from repository implementation evidence; the remaining registry products are not assessed. No product is marked verified or production-ready by this portfolio view.
- **Opportunity evidence:** Candidate workflows are discovery hypotheses. Demand, problem severity/frequency, willingness to pay, estimates, capability reuse, and operational/regulatory risks are not scored because evidence is insufficient. All portfolio entries remain unranked.
- **Portfolio persistence decision:** Proposed opportunities remain code-governed portfolio hypotheses, separate from the database product registry. No portfolio-editor permission or evidence-review workflow exists; adding an editable database source now would introduce an ungoverned second source of truth. No numeric market scores or evidence claims were added.
- **Shared Documents capability:** Added `/documents` as a tenant-scoped metadata register with create, read/detail, and archive operations. The route is outside the platform-admin-only `/control` layout and is linked from the School OS navigation when the user has `core.documents.read`.
- **Document schema:** Added `organization_documents`, permission seeds, RLS, immutable organization/creator/identity fields, updated-at behavior, and immutable audit events in `20261016010000_create_organization_documents.sql`. No migration was applied during this task; the state of any database is **UNKNOWN**. No workflow link was added because the existing workflow model has no document relation and no concrete workflow requires one.
- **File storage boundary:** Repository/config inspection found no configured private document-storage provider or object authorization path. The register stores metadata only; it has no upload control, file path, public URL, or claim that a file is stored.
- **Authorization evidence:** Server actions require document management permission and derive tenant and creator from authenticated organization context; archive updates filter by both document and active organization. RLS separately requires tenant permission. Unit tests cover spoofed organization input and tenant-filtered archive operations, but **live cross-organization RLS behavior has not been tested**.
- **Document release status:** Source-implemented: **YES**. Database-verified: **NO**. Safe for tenant use: **NO — do not release before migration and real RLS verification**.
- **Catalogue authorization:** The Control Plane layout checks platform access; the catalogue page checks `organization.read`, and deployment queries constrain the current organization. An unauthenticated request to `/documents` returned HTTP 307 to `/login`. Previous authorized catalogue browser observations remain from the portfolio increment.
- **Visible School OS surfaces:** Routes and migrations provide source implementations for academic periods/structure, classes, admissions/conversion, students, enrollments, attendance, staff provisioning, fee/payment workflows, shared tasks, and an assessment-to-publication workflow. The assessment migration is source-only and has not been applied or live-verified; class-scoped teacher access and post-publication amendments are not implemented. No School Blackbox specification was found in the repository.
- **School task integration:** Added the tenant-facing `/school/tasks` route reusing the existing task register and server actions. School navigation/dashboard now link to it instead of the platform-gated `/control/tasks`. Task mutations refresh both task surfaces and the School command center.
- **School command center integrity:** Open/approved admissions, active tasks and fee accounts with positive balances use exact count queries; capped queue previews are identified as previews. Student lifecycle findings scan paginated student/enrollment records. Query and workflow lookup errors now surface explicitly. Dates, task timestamps and account currencies use organization settings (schema defaults apply when no settings row exists). These changes are source-reviewed and unit-tested where pure formatting permits; database-backed values remain **UNVERIFIED**.
- **School access/navigation:** Shell links and module cards now respect read permissions; the shell no longer requires academic-period read access for every School route, allowing a task-permitted user to reach `/school/tasks` while each page/action keeps its own permission checks. The home page no longer exposes platform-only Control Plane links to ordinary tenant users.
- **Authentication experience:** Login now has an accessible show/hide password control, sign-in/sign-up labels, a recovery request mode, and a recovery completion page. Callback destinations are restricted to `/auth/recover` or `/auth/continue`. Reset email delivery, Supabase redirect allowlisting, and a real recovery session remain **UNKNOWN** because no auth-service flow was exercised.
- **Attendance integrity:** Attendance updates now perform the same active-enrollment and organization-scoped lookup used by attendance creation. Focused mocked action tests cover active, inactive and missing/out-of-organization enrollment paths. This verifies application action behavior, not database RLS.
- **School OS evidence inventory:** [school-os-capability-inventory.md](./school-os-capability-inventory.md) records routes, persisted data, authorization boundaries, tests, caveats and next verification steps.

## Next priority

An automated source-level regression check confirms every configured module destination
resolves to an App Router `page.tsx`. This verifies route-file presence only; it does
not verify authenticated access or live authorization/database behavior. Continue
verifying the authenticated catalogue experience when an authenticated session is
available. Do not apply unrelated pending migrations.

## Production-linked database limitation

The linked Supabase Management API supports SQL reads and writes. The direct PostgreSQL temporary CLI role still rejects password authentication with `SQLSTATE 28P01`; `SUPABASE_DB_PASSWORD` is not set. The service-key PostgREST path remains restricted, so application reads continue through the authenticated user client and RLS. No unrelated pending migration was applied.

## Isolated Preview environment (2026-12-04)

- The separate `sakata-os-preview` Supabase project contains no copied Production data. All 153 repository migrations are applied there; migration history reports 153/153 matching versions.
- Read-only Preview verification found 16/16 canonical product identities, 245 module definitions, 192 active canonical product-module links, and one dispatcher cron job. The 34 legacy School OS module links were retained as suspended rather than deleted.
- Vercel project `sakata-os-247` has the Supabase URL and publishable key configured as Preview-only config variables and the Supabase secret key as a Preview-only secret. Production environment variables and the Production database were not changed.
- A public Preview URL is not verified until the reviewed Preview branch has been pushed and its Vercel build succeeds. Do not deploy the connected `main` branch as part of this Preview setup.

## Curated catalogue implementation (2026-10-25)

- **Inventory and identities:** The authored catalogue remains 16 unique products in order, with 12 intended modules, seven capabilities, and four workflows each. Live code/name evidence confirms these canonical records: `school_os`, `business_os`, `retail_os`, `finance_os`, `fleet_mobility_os`, `real_estate_os`, `hotel_os`, `garage_os`, `parking_access_os`, `factory_os`, `microfinance_os`, `wholesale_os`, `hospital_os`, `construction_os`, `agriculture_os`, and `workforce_os`. Existing product IDs are retained.
- **Seed:** `supabase/migrations/20261025010000_connect_curated_os_portfolio.sql` is transactional and idempotent. It creates missing canonical module definitions and product-module links, corrects only known legacy product labels, and suspends non-canonical legacy School OS links without deleting them. It preserves product/module IDs and organization enablement, rejects other identity/status conflicts, and does not create organization assignments or change RLS.
- **Runtime:** `/api/control/catalog` requires `organization.read`, reads global catalogue rows through the authenticated client, scopes organization-product reads to the authorized active organization, and returns no-store responses. The catalogue displays actual registered product/module links and organization assignment state separately from curated scope. Application functionality is explicitly “Not verified” rather than inferred from definition records.
- **Theme:** A shared one-click Light/Dark toggle is available on the public landing page, login, catalogue, applications, Control Plane, and School OS shell. Explicit choices use the existing `sakata-theme` persistence and root pre-hydration initialization.
- **Implementation evidence:** Automated tests cover the 16 identities, migration safety, API authorization/error/empty states, registry validation, module destination mapping, and theme preference behavior. Product-specific functionality remains distinct from database registration.
- **Live database evidence:** The post-run read-only verification reports 22 product definitions, 245 module definitions, 226 product-module rows (192 active, 34 suspended), 16 matching curated identities, and 12 active module assignments per curated product. Duplicate product names and orphan links: zero. One active organization-product assignment exists for `school_os`.
- **Post-migration evidence query:** `supabase/verify_curated_os_catalogue.sql` reports global counts, all curated canonical identities and link counts, identity conflicts, duplicate product names, orphan links, and organization assignment statuses without writing data.

## Verification

- Focused School OS tests: **8 passed** across 3 files (command-center formatters, task actions, attendance actions); the task action mock verifies permission denial, active organization payload and route revalidation, not database RLS.
- Full test suite after the Preview migration corrections and catalogue loading fix: **307 passed across 44 files**.
- Targeted ESLint for changed School routes, shared task actions/forms, attendance action and focused tests: **passed**.
- Production build and TypeScript validation: **passed**; the build generated all 53 static pages and included the catalogue, provisioning, Business OS, assessment, and PWA routes.
- Repository-wide ESLint: **0 errors and 14 warnings**. The two catalogue effect errors are resolved; remaining warnings are unused declarations in unrelated existing files and the excluded demo-user script.
- Scoped ESLint and `git diff --check` over task-owned source, tests and execution documents: **passed**. Git emitted only expected LF-to-CRLF working-copy warnings.
- Catalogue browser review before the latest identity remapping confirmed 16 unique cards, search/filter/list/detail/Escape interactions, and one shared theme toggle. Repeat authenticated browser verification after remapping to confirm all 16 live records and destination links.
- The document and assessment migrations are applied to isolated Preview. Their live RLS, authenticated UI flows, and tenant-isolation cases remain unverified.
- Catalogue SQL was executed successfully through the linked Supabase Management API; the migration version was recorded as applied. The direct PostgreSQL password path remains unavailable, but this did not block the authorized linked query workflow.
- Required RLS scenarios (permitted read, manager create/archive, permission denial, cross-organization read/update denial, spoofed organization, and ownership/creator immutability): **not run against a database**. Mocked action tests are not evidence of RLS behavior.

## Deferred

- Keep Fleet & Mobility OS and Short-Stay Rental Operations OS visible as proposed candidates; do not treat them as approved or assignable products without an approved architecture and registry decision.
- Do not infer implementation maturity, commercial entitlement, or production deployment from a product-definition status.
- Do not add portfolio persistence until a platform portfolio-management authority and evidence-review workflow are defined.
- Do not enable file uploads until a private storage provider, tenant-bound object policies, and authorized download path are configured and tested.

## Last verified build

Production build passed on 2026-10-17 for the current implementation, including `/auth/recover`, `/documents`, `/school/tasks`, and the attendance update guard. Database verification remains a release gate.
