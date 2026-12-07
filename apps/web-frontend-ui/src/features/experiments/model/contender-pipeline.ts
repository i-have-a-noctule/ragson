import {
	columnParameters,
	type ParameterSpec,
	type PipelineStage,
	STRATEGY_PIPELINES,
	type StrategyName,
	type StrategyParameterCatalog,
	unstagedParameters,
} from "@/features/strategies";
import type { ContenderSetting } from "./contender-draft";

export interface ContenderStageColumn {
	stages: readonly PipelineStage[];
	parameters: readonly ParameterSpec[];
	settings: readonly ContenderSetting[];
}

const ANSWER_STAGE_ID = "answer";

const indexOfColumn = (
	columns: readonly (readonly PipelineStage[])[],
	matches: (stage: PipelineStage) => boolean,
) => columns.findIndex((column) => column.some(matches));

/**
 * The pipeline of one contender, column by column, with every setting under the stage it tunes:
 * the index and the embedding model under the first retrieval, the language model under the
 * answer call (or the first model call when the answer runs only at the agent's turn cap), and
 * a parameter the stage map does not know under the last column, so it is never hidden.
 */
export function contenderColumns(
	strategy: StrategyName,
	catalog: StrategyParameterCatalog | undefined,
): ContenderStageColumn[] {
	const columns = STRATEGY_PIPELINES[strategy];
	const parametersByColumn = catalog
		? columnParameters(catalog)
		: columns.map(() => []);
	const unstaged = catalog ? unstagedParameters(catalog) : [];
	const retrievalColumn = Math.max(
		0,
		indexOfColumn(columns, (stage) => stage.kind === "retrieval"),
	);
	const answerColumn = indexOfColumn(
		columns,
		(stage) => stage.id === ANSWER_STAGE_ID && stage.modelCall?.role === "once",
	);
	const languageModelColumn =
		answerColumn >= 0
			? answerColumn
			: Math.max(
					0,
					indexOfColumn(columns, (stage) => stage.modelCall !== undefined),
				);
	const lastColumn = columns.length - 1;
	return columns.map((stages, position) => {
		const settings: ContenderSetting[] = [];
		if (position === retrievalColumn) settings.push("index", "embeddingModel");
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
}
