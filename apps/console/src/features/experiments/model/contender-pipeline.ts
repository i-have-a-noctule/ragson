import {
	ANSWER_STAGE_ID,
	columnParameters,
	type ParameterSpec,
	type ParameterValue,
	type PipelineStage,
	type StrategyParameterCatalog,
	unstagedParameters,
	visibleParameters,
} from "@/features/strategies";
import type { ContenderSetting } from "./contender-draft";

// Query enrichment is not a stage of any catalog pipeline, so a contender draws it as its own first
// stage.
export const QUERY_STAGE: PipelineStage = {
	id: "query_enrichment",
	label: "Query",
	kind: "model",
	model_call: null,
	parameter_names: [],
};

const ENRICHMENT_TEMPERATURE = "enrichment_temperature";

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
 * the query techniques and their temperature first when the architecture supports any (else the
 * temperature has nothing to tune and is dropped), the index (with its embedding
 * model) under the first retrieval of an architecture that searches one, the language model under the answer call (or the first model
 * call when the answer runs only at the agent's turn cap), and a parameter no stage names under
 * the last column, so it is never hidden. A setting whose condition fails with these values is left
 * out (Max searches while the passages are injected).
 */
export function contenderColumns(
	catalog: StrategyParameterCatalog,
	values: Readonly<Record<string, ParameterValue>> = {},
): ContenderStageColumn[] {
	const columns = catalog.pipeline;
	const shownNames = new Set(
		visibleParameters(catalog.parameters, values).map((spec) => spec.name),
	);
	const parametersByColumn = columnParameters(catalog).map((specs) =>
		specs.filter((spec) => shownNames.has(spec.name)),
	);
	const unstagedSpecs = unstagedParameters(catalog);
	const enrichmentTemperature = unstagedSpecs.filter(
		(spec) => spec.name === ENRICHMENT_TEMPERATURE,
	);
	const unstaged = unstagedSpecs.filter(
		(spec) => spec.name !== ENRICHMENT_TEMPERATURE,
	);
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
		if (position === retrievalColumn && catalog.uses_index)
			settings.push("index");
		if (position === languageModelColumn)
			settings.push("languageModel", "answerApproach");
		return {
			stages,
			parameters: [
				...(parametersByColumn[position] ?? []),
				...(position === lastColumn ? unstaged : []),
			],
			settings,
		};
	});
	const queryColumn: ContenderStageColumn = {
		stages: [QUERY_STAGE],
		parameters: enrichmentTemperature,
		settings: ["queryEnrichment"],
	};
	return (catalog.enrichment_techniques ?? []).length > 0
		? [queryColumn, ...pipelineColumns]
		: pipelineColumns;
}
