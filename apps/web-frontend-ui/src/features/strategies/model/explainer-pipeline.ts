import type { StageKind } from "./pipeline-stages";
import type { PipelineStage, StrategyParameterCatalog } from "./strategy-types";

const ANSWER_STAGE_ID = "answer";

const KIND_SUMMARIES: Record<StageKind, string> = {
	retrieval: "Finds candidate passages for the question.",
	fusion: "Merges the candidate lists into one ranking.",
	scoring: "Scores the candidates and reorders them.",
	model: "A model call works on the question and the passages.",
};

export interface ExplainerStage {
	kind: StageKind;
	title: string;
	callsModel: boolean;
	isAnswer: boolean;
}

export interface ExplainerColumn {
	title: string;
	body: string;
	stages: ExplainerStage[];
}

const summaryOf = (stage: PipelineStage) =>
	stage.model_call?.does ?? KIND_SUMMARIES[stage.kind];

/** The steps of a generic explainer: one per pipeline column, told from the catalog. */
export const explainerColumnsOf = (
	catalog: StrategyParameterCatalog,
): ExplainerColumn[] =>
	catalog.pipeline.map((column) => ({
		title: column.map((stage) => stage.label).join(" and "),
		body: column.map(summaryOf).join(" "),
		stages: column.map((stage) => ({
			kind: stage.kind,
			title: stage.label,
			callsModel: Boolean(stage.model_call),
			isAnswer: stage.id === ANSWER_STAGE_ID,
		})),
	}));
