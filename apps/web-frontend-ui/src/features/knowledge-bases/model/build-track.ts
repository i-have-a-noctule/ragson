import {
	CREATION_STEP_LABELS,
	CREATION_STEP_ORDER,
	type CreationStepId,
} from "./creation-steps";
import type { IndexInfo, KnowledgeBaseInfo } from "./knowledge-base-types";
import type { PipelineStageId } from "./pipeline-stages";

export type TrackStepState =
	| "done"
	| "current"
	| "upcoming"
	| "skipped"
	| "failed";

export interface TrackStep {
	id: CreationStepId;
	label: string;
	stage: PipelineStageId;
	state: TrackStepState;
}

const STAGE_OF_STEP: Record<CreationStepId, PipelineStageId> = {
	source: "sources",
	organise: "okf",
	review: "okf",
	chunking: "chunks",
	index: "vectors",
};

function stateOf(
	step: CreationStepId,
	knowledgeBase: KnowledgeBaseInfo,
	indexes: IndexInfo[],
): TrackStepState {
	const hasDefaultIndex = indexes.some((index) => index.is_default);
	const isBuilding = indexes.some((index) => index.status === "building");
	switch (step) {
		case "source":
			return knowledgeBase.last_ingestion_error ? "failed" : "done";
		case "organise":
			return knowledgeBase.origin === "imported" ? "skipped" : "done";
		case "review":
			return "done";
		case "chunking":
			return hasDefaultIndex || isBuilding ? "done" : "current";
		case "index":
			if (isBuilding) return "current";
			if (indexes.some((index) => index.status === "failed")) return "failed";
			return hasDefaultIndex ? "done" : "upcoming";
	}
}

export function buildTrack(
	knowledgeBase: KnowledgeBaseInfo,
	indexes: IndexInfo[],
): TrackStep[] {
	return CREATION_STEP_ORDER.map((id) => ({
		id,
		label: CREATION_STEP_LABELS[id],
		stage: STAGE_OF_STEP[id],
		state: stateOf(id, knowledgeBase, indexes),
	}));
}

export const firstStepOfStage = (
	steps: TrackStep[],
	stage: PipelineStageId,
): TrackStep | undefined => steps.find((step) => step.stage === stage);

export interface HeadlineCount {
	value: number;
	unit: "chunks" | "documents";
}

export const headlineCount = (
	knowledgeBase: KnowledgeBaseInfo,
): HeadlineCount =>
	knowledgeBase.chunks > 0
		? { value: knowledgeBase.chunks, unit: "chunks" }
		: { value: knowledgeBase.documents, unit: "documents" };
