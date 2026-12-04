"use server";

import { revalidatePath } from "next/cache";
import { getOrganizationContext } from "@/app/lib/auth/organization-context";
import { requirePermission } from "@/app/lib/auth/authorization";
import { createClient } from "@/app/lib/supabase/server";
import {
  validateAssessmentInput,
  validateAssessmentResultInput,
  validateSubjectInput,
} from "./validation";

export type AssessmentActionState = {
  success: boolean;
  error: string | null;
};

const INITIAL_ASSESSMENT_ACTION_STATE: AssessmentActionState = {
  success: false,
  error: null,
};

function errorMessage(error: unknown): string {
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string"
  ) {
    return error.message;
  }
  return "The assessment operation could not be completed.";
}

function actionFailure(error: unknown): AssessmentActionState {
  return { ...INITIAL_ASSESSMENT_ACTION_STATE, error: errorMessage(error) };
}

function actionSuccess(): AssessmentActionState {
  return { success: true, error: null };
}

export async function createSubject(
  _previousState: AssessmentActionState,
  formData: FormData,
): Promise<AssessmentActionState> {
  try {
    await requirePermission("school.assessments.manage");
    const { organizationId, profile } = await getOrganizationContext();
    const { code, name } = validateSubjectInput(formData);
    const supabase = await createClient();
    const { error } = await supabase.from("school_subjects").insert({
      organization_id: organizationId,
      code,
      name,
      created_by: profile.id,
    });

    if (error) throw new Error(error.message);
    revalidatePath("/school");
    revalidatePath("/school/assessments");
    return actionSuccess();
  } catch (error) {
    return actionFailure(error);
  }
}

export async function createAssessment(
  _previousState: AssessmentActionState,
  formData: FormData,
): Promise<AssessmentActionState> {
  try {
    await requirePermission("school.assessments.manage");
    const { organizationId, profile } = await getOrganizationContext();
    const input = validateAssessmentInput(formData);
    const supabase = await createClient();
    const { error } = await supabase.from("school_assessments").insert({
      organization_id: organizationId,
      academic_period_id: input.academicPeriodId,
      class_id: input.classId,
      subject_id: input.subjectId,
      name: input.name,
      assessment_date: input.assessmentDate,
      maximum_score: input.maximumScore,
      created_by: profile.id,
      status: "draft",
    });

    if (error) throw new Error(error.message);
    revalidatePath("/school");
    revalidatePath("/school/assessments");
    return actionSuccess();
  } catch (error) {
    return actionFailure(error);
  }
}

export async function saveAssessmentResult(
  _previousState: AssessmentActionState,
  formData: FormData,
): Promise<AssessmentActionState> {
  try {
    await requirePermission("school.assessments.manage");
    const { organizationId, profile } = await getOrganizationContext();
    const input = validateAssessmentResultInput(formData);
    const supabase = await createClient();

    const { data: assessment, error: assessmentError } = await supabase
      .from("school_assessments")
      .select("id, status, maximum_score")
      .eq("id", input.assessmentId)
      .eq("organization_id", organizationId)
      .maybeSingle();

    if (assessmentError) throw new Error(assessmentError.message);
    if (!assessment) throw new Error("Assessment not found in this organization.");
    if (assessment.status !== "marking") {
      throw new Error("Marks can only be recorded while marking is open.");
    }
    if (input.score !== null && Number(input.score) > Number(assessment.maximum_score)) {
      throw new Error("Score cannot exceed the assessment maximum.");
    }

    const { data: existingResult, error: resultLookupError } = await supabase
      .from("school_assessment_results")
      .select("id")
      .eq("organization_id", organizationId)
      .eq("assessment_id", input.assessmentId)
      .eq("enrollment_id", input.enrollmentId)
      .maybeSingle();

    if (resultLookupError) throw new Error(resultLookupError.message);

    const result = {
      organization_id: organizationId,
      assessment_id: input.assessmentId,
      enrollment_id: input.enrollmentId,
      score: input.score,
      outcome: input.outcome,
      feedback: input.feedback,
      recorded_by: profile.id,
    };

    const { error } = existingResult
      ? await supabase
          .from("school_assessment_results")
          .update(result)
          .eq("id", existingResult.id)
          .eq("organization_id", organizationId)
      : await supabase.from("school_assessment_results").insert(result);

    if (error) throw new Error(error.message);
    revalidatePath(`/school/assessments/${input.assessmentId}`);
    revalidatePath("/school/assessments");
    return actionSuccess();
  } catch (error) {
    return actionFailure(error);
  }
}

export async function transitionAssessment(
  _previousState: AssessmentActionState,
  formData: FormData,
): Promise<AssessmentActionState> {
  try {
    const action = String(formData.get("action") ?? "").trim();
    const assessmentId = String(formData.get("assessment_id") ?? "").trim();
    const reason = String(formData.get("reason") ?? "").trim();

    const requiredPermission =
      action === "approve_moderation" || action === "return_for_correction"
        ? "school.assessments.moderate"
        : action === "publish"
          ? "school.assessments.publish"
          : "school.assessments.manage";

    await requirePermission(requiredPermission);
    const { organizationId } = await getOrganizationContext();
    const supabase = await createClient();
    const { error } = await supabase.rpc("transition_school_assessment", {
      p_organization_id: organizationId,
      p_assessment_id: assessmentId,
      p_action: action,
      p_reason: reason || null,
    });

    if (error) throw new Error(error.message);
    revalidatePath(`/school/assessments/${assessmentId}`);
    revalidatePath("/school/assessments");
    revalidatePath("/school");
    return actionSuccess();
  } catch (error) {
    return actionFailure(error);
  }
}
