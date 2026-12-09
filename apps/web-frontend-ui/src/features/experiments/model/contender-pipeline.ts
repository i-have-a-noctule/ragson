import {
	ANSWER_STAGE_ID,
	columnParameters,
	type ParameterSpec,
	type PipelineStage,
	type StrategyParameterCatalog,
	unstagedParameters,
} from "@/features/strategies";
import type { ContenderSetting } from "./contender-draft";

// Query enrichment is optional and the same for every architecture, so the catalog pipeline does
// not hold it; a contender draws it as its own first stage.
export const QUERY_STAGE: PipelineStage = {
	id: "query_enrichment",
	label: "Query",
	kind: "model",
	model_call: null,
	parameter_names: [],
};

const QUERY_COLUMN: ContenderStageColumn = {
	stages: [QUERY_STAGE],
	parameters: [],
	settings: ["queryEnrichment"],
};

export interface ContenderStageColumn {
	stages: readonly PipelineStage[];
	parameters: readonly ParameterSpec[];
	settings: readonly ContenderSetting[];
}

const indexOfColumn = (
	columns: readonly (readonly PipelineStage[])[],
	matches: (stage: PipelineStage) => boolean,
) => columns.findIndex((column) => column.some(matches));

/**
 * The pipeline of one contender, column by column, with every setting under the stage it tunes:
 * the query techniques first when the architecture supports any, the index (with its embedding
 * model) under the first retrieval, the language model under the answer call (or the first model
 * call when the answer runs only at the agent's turn cap), and a parameter no stage names under
 * the last column, so it is never hidden.
 */
export function contenderColumns(
	catalog: StrategyParameterCatalog,
): ContenderStageColumn[] {
	const columns = catalog.pipeline;
	const parametersByColumn = columnParameters(catalog);
	const unstaged = unstagedParameters(catalog);
	const retrievalColumn = Math.max(
		0,
		indexOfColumn(columns, (stage) => stage.kind === "retrieval"),
	);
	const answerColumn = indexOfColumn(
		columns,
		(stage) =>
			stage.id === ANSWER_STAGE_ID && stage.model_call?.role === "once",
	);
	const languageModelColumn =
		answerColumn >= 0
			? answerColumn
			: Math.max(
					0,
					indexOfColumn(columns, (stage) => Boolean(stage.model_call)),
				);
	const lastColumn = columns.length - 1;
	const pipelineColumns = columns.map((stages, position) => {
		const settings: ContenderSetting[] = [];
		if (position === retrievalColumn) settings.push("index");
		if (position === languageModelColumn) settings.push("languageModel");
		return {
			stages,
			parameters: [
				...(parametersByColumn[position] ?? []),
				...(position === lastColumn ? unstaged : []),
			],
			settings,
		};
	});
	return (catalog.enrichment_techniques ?? []).length > 0
		? [QUERY_COLUMN, ...pipelineColumns]
		: pipelineColumns;
}
