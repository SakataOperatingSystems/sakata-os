import Link from "next/link";
import {
  hasPermission,
  requirePermission,
} from "@/app/lib/auth/authorization";
import { getOrganizationContext } from "@/app/lib/auth/organization-context";
import { createClient } from "@/app/lib/supabase/server";
import { AssessmentForm, SubjectForm } from "./forms";

type AssessmentRow = {
  id: string;
  academic_period_id: string;
  class_id: string;
  subject_id: string;
  name: string;
  assessment_date: string;
  maximum_score: number | string;
  status: string;
  created_at: string;
};

export default async function AssessmentsPage() {
  await requirePermission("school.assessments.read");
  const [{ organizationId }, canManage] = await Promise.all([
    getOrganizationContext(),
    hasPermission("school.assessments.manage"),
  ]);
  const supabase = await createClient();

  const [
    { data: subjects, error: subjectsError },
    { data: periods, error: periodsError },
    { data: classes, error: classesError },
    { data: assessmentRows, error: assessmentsError },
    { count: markingCount, error: markingCountError },
    { count: moderationCount, error: moderationCountError },
    { count: publishedCount, error: publishedCountError },
  ] = await Promise.all([
    supabase
      .from("school_subjects")
      .select("id, code, name, status")
      .eq("organization_id", organizationId)
      .eq("status", "active")
      .order("name"),
    supabase
      .from("academic_periods")
      .select("id, name, academic_year, status, start_date, end_date")
      .eq("organization_id", organizationId)
      .order("academic_year", { ascending: false })
      .order("period_number", { ascending: true }),
    supabase
      .from("classes")
      .select("id, academic_period_id, name, code, stream, status")
      .eq("organization_id", organizationId)
      .order("name"),
    supabase
      .from("school_assessments")
      .select(
        "id, academic_period_id, class_id, subject_id, name, assessment_date, maximum_score, status, created_at",
      )
      .eq("organization_id", organizationId)
      .order("assessment_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("school_assessments")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", organizationId)
      .in("status", ["draft", "marking"]),
    supabase
      .from("school_assessments")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", organizationId)
      .eq("status", "moderation"),
    supabase
      .from("school_assessments")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", organizationId)
      .eq("status", "published"),
  ]);

  if (subjectsError) throw new Error(`Failed to load subjects: ${subjectsError.message}`);
  if (periodsError) throw new Error(`Failed to load academic periods: ${periodsError.message}`);
  if (classesError) throw new Error(`Failed to load classes: ${classesError.message}`);
  if (assessmentsError) throw new Error(`Failed to load assessments: ${assessmentsError.message}`);
  if (markingCountError) throw new Error(`Failed to count assessments in progress: ${markingCountError.message}`);
  if (moderationCountError) throw new Error(`Failed to count assessments awaiting moderation: ${moderationCountError.message}`);
  if (publishedCountError) throw new Error(`Failed to count published assessments: ${publishedCountError.message}`);

  const subjectMap = new Map((subjects ?? []).map((item) => [item.id, item]));
  const periodMap = new Map((periods ?? []).map((item) => [item.id, item]));
  const classMap = new Map((classes ?? []).map((item) => [item.id, item]));
  const assessments = (assessmentRows ?? []) as AssessmentRow[];
  const activePeriods = (periods ?? []).filter((period) => period.status === "active");
  const activePeriodIds = new Set(activePeriods.map((period) => period.id));
  const availableClasses = (classes ?? []).filter(
    (classItem) =>
      activePeriodIds.has(classItem.academic_period_id) &&
      classItem.status === "active",
  );
  const statusStyles: Record<string, string> = {
    draft: "bg-slate-700 text-slate-200",
    marking: "bg-sky-500/15 text-sky-300",
    moderation: "bg-amber-500/15 text-amber-300",
    moderated: "bg-violet-500/15 text-violet-300",
    published: "bg-emerald-500/15 text-emerald-300",
    cancelled: "bg-red-500/15 text-red-300",
  };

  return (
    <main className="min-h-screen bg-slate-950 px-4 py-8 text-white sm:px-6 sm:py-10">
      <div className="mx-auto max-w-7xl">
        <Link href="/school" className="text-sm text-slate-500 hover:text-slate-300">
          Back to Education OS
        </Link>
        <header className="mt-4 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-violet-300">
              Academic performance
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
              Assessments &amp; results
            </h1>
            <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-400">
              Set up subjects, assess enrolled classes, record every learner outcome,
              complete moderation, and publish verified results.
            </p>
          </div>
          <Link
            href="/school/classes"
            className="w-fit rounded-lg border border-slate-700 px-4 py-2.5 text-sm font-semibold text-slate-200 hover:border-slate-500"
          >
            Manage classes
          </Link>
        </header>

        <section aria-label="Assessment overview" className="mt-7 grid gap-3 sm:grid-cols-3">
          <Metric label="Draft or marking" value={markingCount ?? 0} />
          <Metric label="Awaiting moderation" value={moderationCount ?? 0} />
          <Metric label="Published results" value={publishedCount ?? 0} />
        </section>

        {canManage && (
          <section className="mt-8 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 sm:p-6">
              <h2 className="text-lg font-semibold">Subject register</h2>
              <p className="mt-1 text-sm text-slate-500">
                Subjects are organization-owned and can be reused across classes.
              </p>
              <div className="my-4 flex flex-wrap gap-2">
                {(subjects ?? []).map((subject) => (
                  <span
                    key={subject.id}
                    className="rounded-full border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-300"
                  >
                    {subject.name} · {subject.code}
                  </span>
                ))}
                {!subjects?.length && (
                  <span className="text-sm text-slate-500">No subjects created yet.</span>
                )}
              </div>
              <SubjectForm />
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 sm:p-6">
              <h2 className="text-lg font-semibold">Schedule assessment</h2>
              <p className="mb-4 mt-1 text-sm text-slate-500">
                The assessment is anchored to one class, academic period, and subject.
              </p>
              <AssessmentForm
                subjects={subjects ?? []}
                periods={activePeriods}
                classes={availableClasses}
              />
            </div>
          </section>
        )}

        <section className="mt-8 overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/70">
          <div className="flex flex-col justify-between gap-2 border-b border-slate-800 px-5 py-4 sm:flex-row sm:items-center sm:px-6">
            <div>
              <h2 className="font-semibold">Assessment register</h2>
              <p className="mt-1 text-xs text-slate-500">
                Showing the latest {assessments.length} records; overview totals are exact.
              </p>
            </div>
          </div>
          {!assessments.length ? (
            <p className="px-6 py-12 text-center text-sm text-slate-500">
              No assessments have been scheduled for this organization.
            </p>
          ) : (
            <ul className="divide-y divide-slate-800">
              {assessments.map((assessment) => {
                const subject = subjectMap.get(assessment.subject_id);
                const period = periodMap.get(assessment.academic_period_id);
                const classItem = classMap.get(assessment.class_id);
                return (
                  <li key={assessment.id}>
                    <Link
                      href={`/school/assessments/${assessment.id}`}
                      className="flex flex-col gap-3 px-5 py-4 transition hover:bg-slate-800/40 sm:flex-row sm:items-center sm:justify-between sm:px-6"
                    >
                      <div>
                        <p className="font-medium text-white">{assessment.name}</p>
                        <p className="mt-1 text-sm text-slate-400">
                          {subject?.name ?? "Subject unavailable"} ·{" "}
                          {classItem?.name ?? "Class unavailable"} ·{" "}
                          {period?.name ?? "Period unavailable"}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          {assessment.assessment_date} · Maximum{" "}
                          {assessment.maximum_score}
                        </p>
                      </div>
                      <span className={`w-fit rounded-full px-3 py-1 text-xs font-semibold ${statusStyles[assessment.status] ?? statusStyles.draft}`}>
                        {assessment.status.replaceAll("_", " ")}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-2 text-2xl font-semibold text-white">{value}</p>
    </div>
  );
}
