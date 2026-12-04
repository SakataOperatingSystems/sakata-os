import { describe, expect, it } from "vitest";
import {
  validateAssessmentInput,
  validateAssessmentResultInput,
  validateSubjectInput,
} from "../app/school/assessments/validation";

const ORGANIZATION_UUID = "11111111-1111-4111-8111-111111111111";
const CLASS_UUID = "22222222-2222-4222-8222-222222222222";
const SUBJECT_UUID = "33333333-3333-4333-8333-333333333333";
const ENROLLMENT_UUID = "44444444-4444-4444-8444-444444444444";

function form(values: Record<string, string>): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries(values)) {
    formData.set(key, value);
  }
  return formData;
}

describe("Education OS assessment input", () => {
  it("normalizes valid subject codes and trims names", () => {
    expect(
      validateSubjectInput(
        form({ code: "  sci-1 ", name: "  Integrated Science  " }),
      ),
    ).toEqual({ code: "SCI-1", name: "Integrated Science" });
  });

  it("rejects malformed or oversized subject identifiers", () => {
    expect(() =>
      validateSubjectInput(form({ code: "SCI--1", name: "Science" })),
    ).toThrow("Subject code");
    expect(() =>
      validateSubjectInput(
        form({ code: "SCI", name: "S".repeat(121) }),
      ),
    ).toThrow("Subject name");
  });

  it("accepts a calendar-valid assessment linked to an academic scope", () => {
    expect(
      validateAssessmentInput(
        form({
          academic_period_id: ORGANIZATION_UUID,
          class_id: CLASS_UUID,
          subject_id: SUBJECT_UUID,
          name: "Term 1 examination",
          assessment_date: "2028-02-29",
          maximum_score: "100",
        }),
      ),
    ).toMatchObject({
      assessmentDate: "2028-02-29",
      maximumScore: "100",
      name: "Term 1 examination",
    });
  });

  it("rejects impossible dates, malformed identifiers, and zero maximum marks", () => {
    const values = {
      academic_period_id: ORGANIZATION_UUID,
      class_id: CLASS_UUID,
      subject_id: SUBJECT_UUID,
      name: "Term test",
      assessment_date: "2027-02-29",
      maximum_score: "100",
    };
    expect(() => validateAssessmentInput(form(values))).toThrow(
      "valid calendar date",
    );
    expect(() =>
      validateAssessmentInput(
        form({ ...values, assessment_date: "2028-02-29", class_id: "bad" }),
      ),
    ).toThrow("valid class");
    expect(() =>
      validateAssessmentInput(
        form({ ...values, assessment_date: "2028-02-29", maximum_score: "0" }),
      ),
    ).toThrow("greater than zero");
  });
});

describe("Education OS assessment outcome input", () => {
  const baseValues = {
    assessment_id: ORGANIZATION_UUID,
    enrollment_id: ENROLLMENT_UUID,
    outcome: "scored",
    score: "87.5",
    feedback: "Clear working",
  };

  it("accepts a scored result with bounded feedback", () => {
    expect(validateAssessmentResultInput(form(baseValues))).toEqual({
      assessmentId: ORGANIZATION_UUID,
      enrollmentId: ENROLLMENT_UUID,
      outcome: "scored",
      score: "87.5",
      feedback: "Clear working",
    });
  });

  it("requires a numeric mark for scored outcomes and rejects invalid values", () => {
    expect(() =>
      validateAssessmentResultInput(form({ ...baseValues, score: "" })),
    ).toThrow("Enter a score");
    expect(() =>
      validateAssessmentResultInput(form({ ...baseValues, score: "-1" })),
    ).toThrow("Score must");
    expect(() =>
      validateAssessmentResultInput(
        form({ ...baseValues, outcome: "unknown" }),
      ),
    ).toThrow("valid assessment outcome");
  });

  it("records absence and exemption without carrying an old numeric score", () => {
    expect(
      validateAssessmentResultInput(
        form({ ...baseValues, outcome: "absent", score: "87.5" }),
      ),
    ).toMatchObject({ outcome: "absent", score: null });
    expect(
      validateAssessmentResultInput(
        form({ ...baseValues, outcome: "exempt", score: "" }),
      ),
    ).toMatchObject({ outcome: "exempt", score: null });
  });

  it("rejects feedback that exceeds the operational limit", () => {
    expect(() =>
      validateAssessmentResultInput(
        form({ ...baseValues, feedback: "x".repeat(1001) }),
      ),
    ).toThrow("1000 characters");
  });
});
