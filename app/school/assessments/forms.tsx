"use client";

import { useActionState } from "react";
import {
  createAssessment,
  createSubject,
  saveAssessmentResult,
  transitionAssessment,
  type AssessmentActionState,
} from "./actions";
import type { AssessmentOutcome } from "./validation";

const INITIAL_STATE: AssessmentActionState = {
  success: false,
  error: null,
};

type SubjectOption = {
  id: string;
  code: string;
  name: string;
};

type PeriodOption = {
  id: string;
  name: string;
  academic_year: number;
};

type ClassOption = {
  id: string;
  academic_period_id: string;
  name: string;
  code: string;
  stream: string | null;
};

function ActionFeedback({ state }: { state: AssessmentActionState }) {
  if (state.error) {
    return (
      <p role="alert" className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-300">
        {state.error}
      </p>
    );
  }
  if (state.success) {
    return (
      <p role="status" className="rounded-lg bg-emerald-500/10 px-3 py-2 text-sm text-emerald-300">
        Saved. The page will refresh with the latest records.
      </p>
    );
  }
  return null;
}

export function SubjectForm() {
  const [state, formAction, pending] = useActionState(
    createSubject,
    INITIAL_STATE,
  );

  return (
    <form action={formAction} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-[1fr_2fr_auto]">
        <label className="text-sm text-slate-300">
          Subject code
          <input
            name="code"
            required
            maxLength={30}
            pattern="[A-Za-z0-9]+(-[A-Za-z0-9]+)*"
            placeholder="MATH"
            className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-white"
          />
        </label>
        <label className="text-sm text-slate-300">
          Subject name
          <input
            name="name"
            required
            maxLength={120}
            placeholder="Mathematics"
            className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-white"
          />
        </label>
        <button
          type="submit"
          disabled={pending}
          className="self-end rounded-lg bg-sky-400 px-4 py-2.5 text-sm font-semibold text-slate-950 disabled:opacity-50"
        >
          {pending ? "Saving…" : "Add subject"}
        </button>
      </div>
      <ActionFeedback state={state} />
    </form>
  );
}

export function AssessmentForm({
  subjects,
  periods,
  classes,
}: {
  subjects: SubjectOption[];
  periods: PeriodOption[];
  classes: ClassOption[];
}) {
  const [state, formAction, pending] = useActionState(
    createAssessment,
    INITIAL_STATE,
  );

  return (
    <form action={formAction} className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <label className="text-sm text-slate-300">
          Assessment name
          <input
            name="name"
            required
            maxLength={150}
            placeholder="Term 1 mathematics assessment"
            className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-white"
          />
        </label>
        <label className="text-sm text-slate-300">
          Subject
          <select
            name="subject_id"
            required
            defaultValue=""
            className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-white"
          >
            <option value="" disabled>Select subject</option>
            {subjects.map((subject) => (
              <option key={subject.id} value={subject.id}>
                {subject.name} ({subject.code})
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm text-slate-300">
          Academic period
          <select
            name="academic_period_id"
            required
            defaultValue=""
            className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-white"
          >
            <option value="" disabled>Select period</option>
            {periods.map((period) => (
              <option key={period.id} value={period.id}>
                {period.name} · {period.academic_year}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm text-slate-300">
          Class
          <select
            name="class_id"
            required
            defaultValue=""
            className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-white"
          >
            <option value="" disabled>Select class</option>
            {classes.map((classItem) => (
              <option key={classItem.id} value={classItem.id}>
                {classItem.name} ({classItem.code})
                {classItem.stream ? ` · ${classItem.stream}` : ""}
              </option>
            ))}
          </select>
          <span className="mt-1 block text-xs text-slate-500">
            The database verifies this class belongs to the selected period.
          </span>
        </label>
        <label className="text-sm text-slate-300">
          Assessment date
          <input
            name="assessment_date"
            type="date"
            required
            className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-white"
          />
        </label>
        <label className="text-sm text-slate-300">
          Maximum score
          <input
            name="maximum_score"
            type="number"
            min="0.01"
            max="99999999.99"
            step="0.01"
            required
            placeholder="100"
            className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-white"
          />
        </label>
      </div>
      {!subjects.length && (
        <p className="text-sm text-amber-300">
          Add a subject before creating an assessment.
        </p>
      )}
      {!periods.length && (
        <p className="text-sm text-amber-300">
          Create an academic period before scheduling assessments.
        </p>
      )}
      {!classes.length && (
        <p className="text-sm text-amber-300">
          Create a class before scheduling assessments.
        </p>
      )}
      <button
        type="submit"
        disabled={pending || !subjects.length || !periods.length || !classes.length}
        className="rounded-lg bg-sky-400 px-4 py-2.5 text-sm font-semibold text-slate-950 disabled:opacity-50"
      >
        {pending ? "Creating…" : "Create assessment"}
      </button>
      <ActionFeedback state={state} />
    </form>
  );
}

export function AssessmentResultForm({
  assessmentId,
  enrollmentId,
  maximumScore,
  initialResult,
}: {
  assessmentId: string;
  enrollmentId: string;
  maximumScore: number;
  initialResult?: {
    outcome: AssessmentOutcome;
    score: number | null;
    feedback: string | null;
  };
}) {
  const [state, formAction, pending] = useActionState(
    saveAssessmentResult,
    INITIAL_STATE,
  );
  const initialOutcome = initialResult?.outcome ?? "scored";

  return (
    <form action={formAction} className="grid gap-2 sm:grid-cols-[minmax(7rem,1fr)_minmax(8rem,1fr)_minmax(9rem,1.2fr)_auto]">
      <input type="hidden" name="assessment_id" value={assessmentId} />
      <input type="hidden" name="enrollment_id" value={enrollmentId} />
      <label className="sr-only" htmlFor={`outcome-${enrollmentId}`}>Outcome</label>
      <select
        id={`outcome-${enrollmentId}`}
        name="outcome"
        defaultValue={initialOutcome}
        className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
      >
        <option value="scored">Scored</option>
        <option value="absent">Absent</option>
        <option value="exempt">Exempt</option>
      </select>
      <label className="sr-only" htmlFor={`score-${enrollmentId}`}>Score</label>
      <input
        id={`score-${enrollmentId}`}
        name="score"
        type="number"
        min="0"
        max={maximumScore}
        step="0.01"
        defaultValue={initialResult?.score ?? ""}
        placeholder={`Out of ${maximumScore}`}
        className="min-w-0 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
      />
      <label className="sr-only" htmlFor={`feedback-${enrollmentId}`}>Feedback</label>
      <input
        id={`feedback-${enrollmentId}`}
        name="feedback"
        maxLength={1000}
        defaultValue={initialResult?.feedback ?? ""}
        placeholder="Feedback (optional)"
        className="min-w-0 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
      />
      <button
        type="submit"
        disabled={pending}
        className="rounded-lg bg-slate-700 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-600 disabled:opacity-50"
      >
        {pending ? "Saving…" : "Save"}
      </button>
      <div className="sm:col-span-4">
        <ActionFeedback state={state} />
      </div>
    </form>
  );
}

export function AssessmentTransitionForm({
  assessmentId,
  action,
  label,
  requiresReason = false,
}: {
  assessmentId: string;
  action:
    | "start_marking"
    | "submit_for_moderation"
    | "approve_moderation"
    | "return_for_correction"
    | "publish"
    | "cancel";
  label: string;
  requiresReason?: boolean;
}) {
  const [state, formAction, pending] = useActionState(
    transitionAssessment,
    INITIAL_STATE,
  );

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="assessment_id" value={assessmentId} />
      <input type="hidden" name="action" value={action} />
      {requiresReason && (
        <label className="block text-sm text-slate-300">
          Reason for return
          <textarea
            name="reason"
            required
            minLength={1}
            maxLength={2000}
            rows={2}
            className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
          />
        </label>
      )}
      <button
        type="submit"
        disabled={pending}
        className="rounded-lg bg-sky-400 px-4 py-2.5 text-sm font-semibold text-slate-950 disabled:opacity-50"
      >
        {pending ? "Processing…" : label}
      </button>
      <ActionFeedback state={state} />
    </form>
  );
}
