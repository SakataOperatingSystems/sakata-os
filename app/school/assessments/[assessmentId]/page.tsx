import Link from "next/link";
import { notFound } from "next/navigation";
import {
  hasPermission,
  requirePermission,
} from "@/app/lib/auth/authorization";
import { getOrganizationContext } from "@/app/lib/auth/organization-context";
import { createClient } from "@/app/lib/supabase/server";
import {
  AssessmentResultForm,
  AssessmentTransitionForm,
} from "../forms";

type AssessmentParams = Promise<{ assessmentId: string }>;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default async function AssessmentDetailPage({
  params,
}: {
  params: AssessmentParams;
}) {
  await requirePermission("school.assessments.read");
  const { assessmentId } = await params;
  if (!UUID_PATTERN.test(assessmentId)) notFound();

  const [{ organizationId }, canManage, canModerate, canPublish] =
    await Promise.all([
      getOrganizationContext(),
      hasPermission("school.assessments.manage"),
      hasPermission("school.assessments.moderate"),
      hasPermission("school.assessments.publish"),
    ]);
  const supabase = await createClient();
  const { data: assessment, error: assessmentError } = await supabase
    .from("school_assessments")
    .select(
      "id, academic_period_id, class_id, subject_id, name, assessment_date, maximum_score, status",
    )
    .eq("id", assessmentId)
    .eq("organization_id", organizationId)
    .maybeSingle();

  if (assessmentError) {
    throw new Error(`Failed to load assessment: ${assessmentError.message}`);
  }
  if (!assessment) notFound();

  const [
    { data: subject, error: subjectError },
    { data: classItem, error: classError },
    { data: period, error: periodError },
    { data: enrollments, error: enrollmentsError },
    { data: results, error: resultsError },
  ] = await Promise.all([
    supabase
      .from("school_subjects")
      .select("id, code, name")
      .eq("id", assessment.subject_id)
      .eq("organization_id", organizationId)
      .maybeSingle(),
    supabase
      .from("classes")
      .select("id, name, code, stream")
      .eq("id", assessment.class_id)
      .eq("organization_id", organizationId)
      .maybeSingle(),
    supabase
      .from("academic_periods")
      .select("id, name, academic_year")
      .eq("id", assessment.academic_period_id)
      .eq("organization_id", organizationId)
      .maybeSingle(),
    supabase
      .from("student_enrollments")
      .select(
        "id, student:students!inner(id, student_id, full_name)",
      )
      .eq("organization_id", organizationId)
      .eq("class_id", assessment.class_id)
      .eq("academic_period_id", assessment.academic_period_id)
      .eq("status", "active")
      .order("created_at", { ascending: true }),
    supabase
      .from("school_assessment_results")
      .select("id, enrollment_id, score, outcome, feedback, updated_at")
      .eq("organization_id", organizationId)
      .eq("assessment_id", assessment.id),
  ]);

  if (subjectError) throw new Error(`Failed to load assessment subject: ${subjectError.message}`);
  if (classError) throw new Error(`Failed to load assessment class: ${classError.message}`);
  if (periodError) throw new Error(`Failed to load academic period: ${periodError.message}`);
  if (enrollmentsError) throw new Error(`Failed to load active class roster: ${enrollmentsError.message}`);
  if (resultsError) throw new Error(`Failed to load assessment results: ${resultsError.message}`);

  const resultByEnrollment = new Map(
    (results ?? []).map((result) => [result.enrollment_id, result]),
  );
  const recordedCount = (enrollments ?? []).filter((enrollment) =>
    resultByEnrollment.has(enrollment.id),
  ).length;
  const maximumScore = Number(assessment.maximum_score);
  const isComplete =
    (enrollments?.length ?? 0) > 0 && recordedCount === (enrollments?.length ?? 0);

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
      <div className="mx-auto max-w-6xl">
        <Link
          href="/school/assessments"
          className="text-sm text-slate-500 hover:text-slate-300"
        >
          Back to assessments
        </Link>
        <header className="mt-4 flex flex-col justify-between gap-4 border-b border-slate-800 pb-6 sm:flex-row sm:items-start">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-violet-300">
              {subject?.name ?? "Subject"} · {classItem?.name ?? "Class"}
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
              {assessment.name}
            </h1>
            <p className="mt-2 text-sm text-slate-400">
              {period?.name ?? "Academic period"} {period?.academic_year ?? ""} ·{" "}
              {assessment.assessment_date} · Maximum {maximumScore}
              {classItem?.stream ? ` · ${classItem.stream}` : ""}
            </p>
          </div>
          <span className={`w-fit rounded-full px-3 py-1.5 text-xs font-semibold ${statusStyles[assessment.status] ?? statusStyles.draft}`}>
            {assessment.status.replaceAll("_", " ")}
          </span>
        </header>

        <section className="mt-6 grid gap-3 sm:grid-cols-3">
          <Metric label="Active class roster" value={enrollments?.length ?? 0} />
          <Metric label="Outcomes recorded" value={recordedCount} />
          <Metric label="Awaiting outcome" value={(enrollments?.length ?? 0) - recordedCount} />
        </section>

        <section className="mt-6 rounded-2xl border border-slate-800 bg-slate-900/60 p-5 sm:p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-semibold">Assessment workflow</h2>
              <p className="mt-1 text-sm leading-6 text-slate-400">
                Open marking, complete the enrolled roster, submit for moderation,
                then publish the results.
              </p>
            </div>
            {assessment.status === "draft" && canManage && (
              <AssessmentTransitionForm
                assessmentId={assessment.id}
                action="start_marking"
                label="Open marking"
              />
            )}
            {assessment.status === "marking" && canManage && (
              <div className="space-y-2">
                <AssessmentTransitionForm
                  assessmentId={assessment.id}
                  action="submit_for_moderation"
                  label="Submit for moderation"
                />
                <AssessmentTransitionForm
                  assessmentId={assessment.id}
                  action="cancel"
                  label="Cancel assessment"
                />
              </div>
            )}
            {assessment.status === "moderation" && canModerate && (
              <div className="flex flex-wrap gap-3">
                <AssessmentTransitionForm
                  assessmentId={assessment.id}
                  action="approve_moderation"
                  label="Approve moderation"
                />
                <AssessmentTransitionForm
                  assessmentId={assessment.id}
                  action="return_for_correction"
                  label="Return for correction"
                  requiresReason
                />
              </div>
            )}
            {assessment.status === "moderated" && canPublish && (
              <AssessmentTransitionForm
                assessmentId={assessment.id}
                action="publish"
                label="Publish results"
              />
            )}
          </div>
          {assessment.status === "marking" && !isComplete && (
            <p className="mt-4 rounded-lg border border-amber-500/20 bg-amber-500/5 px-4 py-3 text-sm text-amber-200">
              Every active student must have a score, absence, or exemption before
              moderation can begin.
            </p>
          )}
          {assessment.status === "published" && (
            <p className="mt-4 rounded-lg border border-emerald-500/20 bg-emerald-500/5 px-4 py-3 text-sm text-emerald-200">
              Results are published. Scores are locked; corrections require a governed
              amendment workflow that is not yet available.
            </p>
          )}
        </section>

        <section className="mt-6 overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/60">
          <div className="border-b border-slate-800 px-5 py-4 sm:px-6">
            <h2 className="font-semibold">Class results</h2>
            <p className="mt-1 text-xs text-slate-500">
              Scores are visible only to members with Education OS assessment access.
            </p>
          </div>
          {!enrollments?.length ? (
            <p className="px-6 py-12 text-center text-sm text-slate-500">
              No active students are enrolled in this class and period.
            </p>
          ) : (
            <ul className="divide-y divide-slate-800">
              {enrollments.map((enrollment) => {
                const student = Array.isArray(enrollment.student)
                  ? enrollment.student[0]
                  : enrollment.student;
                const result = resultByEnrollment.get(enrollment.id);
                const percentage =
                  result?.outcome === "scored" && result.score !== null
                    ? (Number(result.score) / maximumScore) * 100
                    : null;
                return (
                  <li
                    key={enrollment.id}
                    className="grid gap-3 px-5 py-4 lg:grid-cols-[minmax(14rem,1fr)_minmax(20rem,1.6fr)] lg:items-center lg:px-6"
                  >
                    <div>
                      <p className="font-medium text-white">
                        {student?.full_name ?? "Student record unavailable"}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {student?.student_id ?? "No student number"}
                      </p>
                      {result ? (
                        <p className="mt-2 text-sm text-slate-300">
                          {result.outcome === "scored"
                            ? `${result.score} / ${maximumScore} · ${percentage?.toFixed(1)}%`
                            : result.outcome}
                        </p>
                      ) : (
                        <p className="mt-2 text-sm text-amber-300">Outcome not recorded</p>
                      )}
                      {result?.feedback && (
                        <p className="mt-1 text-sm text-slate-400">{result.feedback}</p>
                      )}
                    </div>
                    {assessment.status === "marking" && canManage ? (
                      <AssessmentResultForm
                        assessmentId={assessment.id}
                        enrollmentId={enrollment.id}
                        maximumScore={maximumScore}
                        initialResult={
                          result
                            ? {
                                outcome: result.outcome,
                                score: result.score === null ? null : Number(result.score),
                                feedback: result.feedback,
                              }
                            : undefined
                        }
                      />
                    ) : null}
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
