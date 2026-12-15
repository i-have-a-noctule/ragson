import { formatInt } from "@/shared/lib/format";
import type { ContextCalls } from "./chunk-context";
import {
	describeParser,
	type IndexOptions,
	VECTOR_FORMAT_LABELS,
} from "./index-options";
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

/** The short line of the Split stage: the parser when the index has its own, then the settings. */
export const splitStageMeta = (
	options: IndexOptions,
	chunkingSettings: string,
): string =>
	options.parser
		? `Read by ${describeParser(options)} · ${chunkingSettings}`
		: chunkingSettings;

/** The short line of the Embed stage: the shorter size, then the chunks. */
export const embedStageMeta = (
	options: IndexOptions,
	chunksToEmbed: string,
): string =>
	options.embedding_dimensions
		? `Cut to ${formatInt(options.embedding_dimensions)} · ${chunksToEmbed}`
		: chunksToEmbed;

/** The short line of the Store stage: the vector format, then where the index goes. */
export const storeStageMeta = (
	options: IndexOptions,
	destination: string,
): string =>
	options.quantization === "none"
		? destination
		: `${VECTOR_FORMAT_LABELS[options.quantization]} vectors · ${destination}`;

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
