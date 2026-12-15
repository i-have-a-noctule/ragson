import type {
	ParameterSpec,
	StrategyParameterCatalog,
} from "@/features/strategies";
import type { ContenderDraft, ContenderSetting } from "./contender-draft";
import {
	type ContenderStageColumn,
	contenderColumns,
} from "./contender-pipeline";

// Every other parameter is advanced, so a new server parameter never makes the pipeline taller.
const KEY_PARAMETERS: ReadonlySet<string> = new Set(["top_k"]);

export interface StageLayout {
	/** Joins the ids of the stages, so it names the column. */
	key: string;
	stages: ContenderStageColumn["stages"];
	settings: readonly ContenderSetting[];
	keyParameters: readonly ParameterSpec[];
	advancedParameters: readonly ParameterSpec[];
	changedAdvancedCount: number;
}

export interface ContenderLayout {
	stages: readonly StageLayout[];
	advancedCount: number;
}

/**
 * The pipeline of an open contender, always shown: each stage holds the settings most comparisons
 * change and folds its other parameters into its own advanced list. Each control has one place.
 */
export function contenderLayout(
	contender: Pick<ContenderDraft, "parameters">,
	catalog: StrategyParameterCatalog,
): ContenderLayout {
	const stages = contenderColumns(catalog, contender.parameters).map(
		(column): StageLayout => {
			const advancedParameters = column.parameters.filter(
				(spec) => !KEY_PARAMETERS.has(spec.name),
			);
			return {
				key: column.stages.map((stage) => stage.id).join("+"),
				stages: column.stages,
				settings: column.settings,
				keyParameters: column.parameters.filter((spec) =>
					KEY_PARAMETERS.has(spec.name),
				),
				advancedParameters,
				changedAdvancedCount: advancedParameters.filter(
					(spec) => spec.name in contender.parameters,
				).length,
			};
		},
	);
	return {
		stages,
		advancedCount: stages.reduce(
			(count, stage) => count + stage.advancedParameters.length,
			0,
		),
	};
}

/** The label of the fold of one stage: its advanced settings and how many of them changed. */
export function describeStageAdvanced({
	advancedParameters,
	changedAdvancedCount,
}: Pick<StageLayout, "advancedParameters" | "changedAdvancedCount">): string {
	const total = `${advancedParameters.length} advanced`;
	return changedAdvancedCount === 0
		? total
		: `${total}, ${changedAdvancedCount} changed`;
}
