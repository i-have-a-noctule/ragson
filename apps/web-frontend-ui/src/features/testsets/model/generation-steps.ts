import { type ProgressUpdate, progressCaption } from "@/shared/lib/progress";
import type { TestsetGeneration } from "./testset-types";

// Step names are a wire contract with rag_server/agents/testset_generation/schemas.py.
export const GENERATION_STEPS = {
	reading: "Reading the knowledge base",
	planning: "Planning the test mix",
	writing: "Writing cases",
	saving: "Saving the test set",
} as const satisfies Record<string, string>;

export const generationCaption = (
	progress: ProgressUpdate | null | undefined,
) => progressCaption(progress, GENERATION_STEPS);

export const GENERATION_SIZES = [15, 30, 60] as const;
export const DEFAULT_GENERATION_SIZE = 30;

// The server caps the target at three cases per concept, so the plan holds the real count.
export const targetCaseCount = (generation: TestsetGeneration) =>
	generation.plan
		? generation.plan.quotas.reduce((total, quota) => total + quota.count, 0)
		: generation.case_count;
