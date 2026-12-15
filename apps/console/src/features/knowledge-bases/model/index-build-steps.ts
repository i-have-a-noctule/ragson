import { formatInt } from "@/shared/lib/format";
import type { ContextCalls } from "./chunk-context";
import type { ChunkContextMode } from "./knowledge-base-types";

export type IndexBuildStep = 1 | 2;

export const INDEX_BUILD_STEP_COUNT = 2;

export const INDEX_BUILD_STEP_TITLES: Record<IndexBuildStep, string> = {
	1: "Choose how to cut the documents",
	2: "Context, embedding and storage",
};

export type PipelineStageId = "split" | "context" | "embed" | "store";

export interface PipelineStage {
	id: PipelineStageId;
	label: string;
	step: IndexBuildStep;
}

/** The stages of an index build, in the order the build runs them, each set on one step. */
export const PIPELINE_STAGES: readonly PipelineStage[] = [
	{ id: "split", label: "Split", step: 1 },
	{ id: "context", label: "Context", step: 2 },
	{ id: "embed", label: "Embed", step: 2 },
	{ id: "store", label: "Store", step: 2 },
];

export type StageState = "done" | "current" | "upcoming";

export function stageStateOf(
	stageStep: IndexBuildStep,
	currentStep: IndexBuildStep,
): StageState {
	if (stageStep === currentStep) return "current";
	return stageStep < currentStep ? "done" : "upcoming";
}

/** The short line of the Context stage on the map: the paid calls of the choice. */
export function contextStageMeta(
	mode: ChunkContextMode,
	contextCalls: ContextCalls,
): string {
	if (mode !== "contextual") return "No extra calls";
	if (contextCalls.status === "counting") return "Counting the calls";
	const { calls } = contextCalls;
	if (calls === null) return "One model call per chunk";
	if (calls === 0) return "No model calls";
	return `Up to ${formatInt(calls)} model ${calls === 1 ? "call" : "calls"}`;
}
