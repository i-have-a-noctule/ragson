import type {
	ParameterSpec,
	StrategyParameterCatalog,
} from "@/features/strategies";
import type { ContenderDraft, ContenderSetting } from "./contender-draft";
import {
	type ContenderStageColumn,
	contenderColumns,
} from "./contender-pipeline";
import { changedEnrichmentSettingCount } from "./query-enrichment-draft";

// Every other parameter is advanced, so a new server parameter never makes the form longer.
const BASIC_PARAMETERS: ReadonlySet<string> = new Set(["top_k"]);

export type BasicSetting = Exclude<ContenderSetting, "queryEnrichment">;
export const BASIC_SETTINGS: readonly BasicSetting[] = [
	"index",
	"languageModel",
	"answerApproach",
];
const BASIC_SETTING_NAMES: ReadonlySet<ContenderSetting> = new Set(
	BASIC_SETTINGS,
);

export interface AdvancedStageColumn extends ContenderStageColumn {
	/** Every setting of the stage is in the basic row, so the stage has none of its own to show. */
	isSetAbove: boolean;
}

export interface ContenderLayout {
	basicParameters: readonly ParameterSpec[];
	advancedParameters: readonly ParameterSpec[];
	advancedColumns: readonly AdvancedStageColumn[];
	advancedCount: number;
	changedAdvancedCount: number;
}

function advancedColumnOf(column: ContenderStageColumn): AdvancedStageColumn {
	const parameters = column.parameters.filter(
		(spec) => !BASIC_PARAMETERS.has(spec.name),
	);
	const settings = column.settings.filter(
		(setting) => !BASIC_SETTING_NAMES.has(setting),
	);
	const hasOwnSettings = parameters.length + settings.length > 0;
	const hasAnySetting = column.parameters.length + column.settings.length > 0;
	return {
		stages: column.stages,
		parameters,
		settings,
		isSetAbove: hasAnySetting && !hasOwnSettings,
	};
}

/**
 * What an open contender shows at once and what it folds into Advanced. Each control has one
 * place: the basic row, or its stage of the pipeline.
 */
export function contenderLayout(
	contender: ContenderDraft,
	catalog: StrategyParameterCatalog,
): ContenderLayout {
	const columns = contenderColumns(catalog, contender.parameters);
	const advancedColumns = columns.map(advancedColumnOf);
	const advancedParameters = advancedColumns.flatMap(
		(column) => column.parameters,
	);
	const changedParameterCount = advancedParameters.filter(
		(spec) => spec.name in contender.parameters,
	).length;
	const changedModelCount = contender.enrichmentModel === null ? 0 : 1;
	return {
		basicParameters: columns
			.flatMap((column) => column.parameters)
			.filter((spec) => BASIC_PARAMETERS.has(spec.name)),
		advancedParameters,
		advancedColumns,
		advancedCount:
			advancedParameters.length + (catalog.enrichment_techniques ?? []).length,
		changedAdvancedCount:
			changedParameterCount +
			changedEnrichmentSettingCount(contender.enrichment) +
			changedModelCount,
	};
}

export function describeAdvanced({
	advancedCount,
	changedAdvancedCount,
}: Pick<ContenderLayout, "advancedCount" | "changedAdvancedCount">): string {
	const settingWord = advancedCount === 1 ? "setting" : "settings";
	const total = `Advanced: ${advancedCount} ${settingWord}`;
	return changedAdvancedCount === 0
		? total
		: `${total}, ${changedAdvancedCount} changed`;
}
