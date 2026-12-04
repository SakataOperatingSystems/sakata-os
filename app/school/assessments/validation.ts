const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DECIMAL_PATTERN = /^\d{1,8}(?:\.\d{1,2})?$/;
const SUBJECT_CODE_PATTERN = /^[A-Z0-9]+(?:-[A-Z0-9]+)*$/;

export type AssessmentOutcome = "scored" | "absent" | "exempt";

export type SubjectInput = {
  code: string;
  name: string;
};

export type AssessmentInput = {
  academicPeriodId: string;
  classId: string;
  subjectId: string;
  name: string;
  assessmentDate: string;
  maximumScore: string;
};

export type AssessmentResultInput = {
  assessmentId: string;
  enrollmentId: string;
  outcome: AssessmentOutcome;
  score: string | null;
  feedback: string | null;
};

function readFormValue(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

function validateUuid(value: string, label: string): void {
  if (!UUID_PATTERN.test(value)) {
    throw new Error(`Select a valid ${label.toLowerCase()}.`);
  }
}

function validateDate(value: string): void {
  if (!DATE_PATTERN.test(value)) {
    throw new Error("Assessment date must use YYYY-MM-DD format.");
  }

  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() + 1 !== month ||
    date.getUTCDate() !== day
  ) {
    throw new Error("Assessment date is not a valid calendar date.");
  }
}

function validateDecimal(value: string, label: string): string {
  if (!DECIMAL_PATTERN.test(value) || !Number.isFinite(Number(value))) {
    throw new Error(`${label} must be a positive number with up to two decimals.`);
  }
  return value;
}

export function validateSubjectInput(formData: FormData): SubjectInput {
  const code = readFormValue(formData, "code").toUpperCase();
  const name = readFormValue(formData, "name");

  if (!SUBJECT_CODE_PATTERN.test(code) || code.length > 30) {
    throw new Error("Subject code must use letters, numbers, and single hyphens.");
  }
  if (!name || name.length > 120) {
    throw new Error("Subject name is required and must be 120 characters or fewer.");
  }

  return { code, name };
}

export function validateAssessmentInput(formData: FormData): AssessmentInput {
  const academicPeriodId = readFormValue(formData, "academic_period_id");
  const classId = readFormValue(formData, "class_id");
  const subjectId = readFormValue(formData, "subject_id");
  const name = readFormValue(formData, "name");
  const assessmentDate = readFormValue(formData, "assessment_date");
  const maximumScore = validateDecimal(
    readFormValue(formData, "maximum_score"),
    "Maximum score",
  );

  validateUuid(academicPeriodId, "Academic period");
  validateUuid(classId, "Class");
  validateUuid(subjectId, "Subject");
  validateDate(assessmentDate);

  if (Number(maximumScore) <= 0) {
    throw new Error("Maximum score must be greater than zero.");
  }
  if (!name || name.length > 150) {
    throw new Error("Assessment name is required and must be 150 characters or fewer.");
  }

  return {
    academicPeriodId,
    classId,
    subjectId,
    name,
    assessmentDate,
    maximumScore,
  };
}

export function validateAssessmentResultInput(
  formData: FormData,
): AssessmentResultInput {
  const assessmentId = readFormValue(formData, "assessment_id");
  const enrollmentId = readFormValue(formData, "enrollment_id");
  const outcome = readFormValue(formData, "outcome");
  const rawScore = readFormValue(formData, "score");
  const feedback = readFormValue(formData, "feedback");

  validateUuid(assessmentId, "Assessment");
  validateUuid(enrollmentId, "Enrollment");

  if (outcome !== "scored" && outcome !== "absent" && outcome !== "exempt") {
    throw new Error("Select a valid assessment outcome.");
  }

  let score: string | null = null;
  if (outcome === "scored") {
    if (!rawScore) {
      throw new Error("Enter a score or record the student as absent or exempt.");
    }
    score = validateDecimal(rawScore, "Score");
  }

  if (feedback.length > 1000) {
    throw new Error("Feedback must be 1000 characters or fewer.");
  }

  return {
    assessmentId,
    enrollmentId,
    outcome,
    score,
    feedback: feedback || null,
  };
}
